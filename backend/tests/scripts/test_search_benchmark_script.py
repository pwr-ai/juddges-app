"""Unit tests for scripts/search_benchmark.py (the `bench-search` latency benchmark).

CI's search-integration workflow runs this script against a live backend, so
these tests pin what it sends and how it judges a run:

1. The default request is equivalent, server-side, to the body the script sent
   before `--mode`/`--alpha` existed: a plain run still measures the server's
   defaults.
2. `--alpha`, `--mode` and `--thinking` reach the request (`--thinking` used to
   send `thinking_mode`, a field `SearchChunksRequest` silently ignored).
3. `evaluate()` thresholds are unchanged.
4. `--output` keeps every key it had and adds the latency summary.
"""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest

from app.models.search import SearchChunksRequest

pytestmark = pytest.mark.unit

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "search_benchmark.py"


def _load_module():
    spec = importlib.util.spec_from_file_location("search_benchmark", SCRIPT)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules["search_benchmark"] = module
    spec.loader.exec_module(module)
    return module


bench = _load_module()


def _server_view(body: dict[str, Any]) -> SearchChunksRequest:
    return SearchChunksRequest.model_validate(body)


class TestRequestBody:
    def test_default_body_matches_legacy_request_server_side(self) -> None:
        legacy = {"query": "zasiedzenie", "limit": 50, "thinking_mode": False}
        current = bench.build_request_body("zasiedzenie", 50)
        assert _server_view(current) == _server_view(legacy)
        assert "mode" not in current
        assert "alpha" not in current

    def test_alpha_and_mode_are_sent_when_set(self) -> None:
        body = bench.build_request_body("q", 50, mode="thinking", alpha=0.0)
        parsed = _server_view(body)
        assert parsed.mode == "thinking"
        assert parsed.alpha == 0.0

    def test_modes_match_the_request_model(self) -> None:
        field = SearchChunksRequest.model_fields["mode"]
        assert set(bench.SEARCH_MODES) == set(field.annotation.__args__)


class TestPercentile:
    def test_empty_is_zero(self) -> None:
        assert bench.percentile([], 95) == 0.0

    def test_single_value(self) -> None:
        assert bench.percentile([42.0], 99) == 42.0

    def test_linear_interpolation(self) -> None:
        values = [10.0, 20.0, 30.0, 40.0, 50.0]
        assert bench.percentile(values, 50) == 30.0
        assert bench.percentile(values, 95) == pytest.approx(48.0)
        assert bench.percentile(list(reversed(values)), 0) == 10.0
        assert bench.percentile(values, 100) == 50.0


class TestEvaluate:
    def _result(self, **kw: Any):
        base: dict[str, Any] = {
            "id": "Q1",
            "chars": 10,
            "query_type": "mixed",
            "hits": 20,
            "wall_ms_runs": [100.0, 200.0, 300.0],
        }
        base.update(kw)
        return bench.QueryResult(**base)

    def test_pass(self) -> None:
        fixture = {"min_hits": 10, "max_wall_ms": 500, "expected_query_type": "mixed"}
        assert bench.evaluate(fixture, self._result(), 3) == []

    def test_every_threshold(self) -> None:
        fixture = {
            "min_hits": 30,
            "max_wall_ms": 150,
            "expected_query_type": "conceptual",
        }
        result = self._result(vector_fallback=True)
        assert bench.evaluate(fixture, result, 3) == [
            "Q1: 20 hits < min_hits=30",
            "Q1: median 200ms > max_wall_ms=150",
            "Q1: query_type='mixed' != expected 'conceptual'",
            "Q1: vector_fallback=true (embedding unhealthy)",
        ]

    def test_forbidden_query_type(self) -> None:
        fixture = {"forbidden_query_type": "case_number"}
        result = self._result(query_type="case_number")
        assert bench.evaluate(fixture, result, 3) == [
            "Q1: query_type='case_number' is forbidden (regression)"
        ]

    def test_error_short_circuits(self) -> None:
        fixture = {"min_hits": 30}
        result = self._result(error="HTTP 500: boom", hits=0)
        assert bench.evaluate(fixture, result, 3) == ["Q1: error — HTTP 500: boom"]


class TestMain:
    def _run(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, *flags: str
    ) -> tuple[int, list[dict[str, Any]], dict[str, Any]]:
        fixtures = tmp_path / "queries.yaml"
        fixtures.write_text(
            "queries:\n"
            "  - id: Q1\n"
            "    query: zasiedzenie nieruchomości\n"
            "    expected_query_type: mixed\n"
            "    min_hits: 2\n"
        )
        out = tmp_path / "out.json"
        bodies: list[dict[str, Any]] = []

        def handler(request: httpx.Request) -> httpx.Response:
            assert request.url.path == "/documents/search"
            assert request.headers["X-API-Key"] == "k"
            bodies.append(json.loads(request.content))
            return httpx.Response(
                200,
                json={
                    "chunks": [{}, {}, {}],
                    "timing_breakdown": {"query_type": "mixed", "embedding_ms": 5},
                },
            )

        real_client = httpx.Client

        def client_factory(**kwargs: Any) -> httpx.Client:
            return real_client(transport=httpx.MockTransport(handler), **kwargs)

        monkeypatch.setattr(bench.httpx, "Client", client_factory)
        monkeypatch.setattr(
            sys,
            "argv",
            [
                "search_benchmark.py",
                "--api-url",
                "http://bench.test",
                "--api-key",
                "k",
                "--fixtures",
                str(fixtures),
                "--runs",
                "2",
                "--output",
                str(out),
                *flags,
            ],
        )
        code = bench.main()
        return code, bodies, json.loads(out.read_text())

    def test_default_run(self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
        code, bodies, payload = self._run(monkeypatch, tmp_path)
        assert code == 0
        # warmup + 2 timed runs; none carries mode/alpha
        assert [b["query"] for b in bodies] == [
            "warmup",
            "zasiedzenie nieruchomości",
            "zasiedzenie nieruchomości",
        ]
        assert all("mode" not in b and "alpha" not in b for b in bodies)
        legacy_keys = {"api_url", "runs", "thinking", "results", "violations"}
        assert legacy_keys <= payload.keys()
        assert payload["thinking"] is False
        assert payload["mode"] is None
        assert payload["alpha"] is None
        assert payload["summary"]["samples"] == 2
        assert payload["results"][0]["hits"] == 3
        assert payload["violations"] == []

    def test_variant_flags_reach_the_request(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        code, bodies, payload = self._run(
            monkeypatch, tmp_path, "--thinking", "--alpha", "0.5"
        )
        assert code == 0
        timed = bodies[1:]
        assert all(b["mode"] == "thinking" and b["alpha"] == 0.5 for b in timed)
        assert payload["thinking"] is True
        assert payload["mode"] == "thinking"
        assert payload["alpha"] == 0.5

    def test_threshold_breach_exits_one(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        monkeypatch.setattr(
            bench,
            "evaluate",
            lambda fixture, result, runs: [f"{result.id}: forced"],
        )
        code, _bodies, payload = self._run(monkeypatch, tmp_path)
        assert code == 1
        assert payload["violations"] == ["Q1: forced"]

    def test_alpha_out_of_range_is_a_usage_error(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        with pytest.raises(SystemExit) as exc:
            self._run(monkeypatch, tmp_path, "--alpha", "1.5")
        assert exc.value.code == 2
