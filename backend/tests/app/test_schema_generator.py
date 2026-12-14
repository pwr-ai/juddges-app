"""
Unit tests for app.api.schema_generator module.

Tests helper functions, response formatting, and the simple schema generation
endpoint with mocked dependencies.

Note: all endpoint tests that expect a non-401 result must install the JWT
override because Bearer auth is now required on /chat, /test, and /simple.
"""

import contextlib
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient
from juddges_search.info_extraction.extractor import InformationExtractor

from app.api.schema_generator import (
    _generate_simple_response_message,
    format_response_message,
    get_or_create_agent,
)
from app.core.auth_jwt import AuthenticatedUser
from app.core.auth_jwt import get_current_user as jwt_get_current_user
from app.server import app

# ---------------------------------------------------------------------------
# Auth helper — install a fake user so endpoint tests bypass Supabase
# ---------------------------------------------------------------------------

_FAKE_USER = AuthenticatedUser(
    user_data={
        "id": "test-user-id-schema",
        "email": "schema@example.com",
        "role": "authenticated",
    },
    access_token="fake-bearer-token",
)


def _install_test_user() -> None:
    async def _resolver() -> AuthenticatedUser:
        return _FAKE_USER

    app.dependency_overrides[jwt_get_current_user] = _resolver


def _clear_test_user() -> None:
    app.dependency_overrides.pop(jwt_get_current_user, None)


# ===== format_response_message tests =====


@pytest.mark.unit
class TestFormatResponseMessage:
    def test_returns_problem_definition(self):
        state = {"problem_definition": "We need to extract tax data"}
        result = format_response_message(state)
        assert result == "We need to extract tax data"

    def test_returns_merged_data_assessment(self):
        state = {
            "merged_data_assessment": {
                "summary": "Fields fit the sampled judgments",
                "confidence": "high",
                "main_issues": ["Add more fields", "Improve types"],
                "priority_areas": ["amount"],
            }
        }
        result = format_response_message(state)
        assert "Fields fit the sampled judgments" in result
        assert "Confidence: high" in result
        assert "Add more fields" in result
        assert "amount" in result

    def test_returns_merged_data_assessment_without_issues(self):
        state = {
            "merged_data_assessment": {
                "confidence": "medium",
            }
        }
        result = format_response_message(state)
        assert "Confidence: medium" in result

    def test_assessment_preferred_over_problem_definition(self):
        state = {
            "problem_definition": "Problem text",
            "merged_data_assessment": {"summary": "Grounded", "main_issues": ["x"]},
        }
        result = format_response_message(state)
        assert "Grounded" in result and "- x" in result
        assert "Problem text" not in result

    def test_returns_problem_help(self):
        state = {"problem_help": "Please provide more details"}
        result = format_response_message(state)
        assert result == "Please provide more details"

    def test_returns_schema_info(self):
        state = {
            "current_schema": {
                "properties": {"field_a": {}, "field_b": {}, "field_c": {}}
            }
        }
        result = format_response_message(state)
        assert "3 fields" in result

    def test_returns_default_message(self):
        state = {}
        result = format_response_message(state)
        assert "Schema generated successfully" in result

    def test_priority_problem_definition_over_others(self):
        """problem_definition takes priority even if other fields are present."""
        state = {
            "problem_definition": "Primary message",
            "problem_help": "Secondary message",
            "current_schema": {"properties": {"f1": {}}},
        }
        result = format_response_message(state)
        assert result == "Primary message"

    def test_merged_data_assessment_empty_issues(self):
        state = {
            "merged_data_assessment": {
                "confidence": "low",
                "main_issues": [],
            }
        }
        result = format_response_message(state)
        assert "Confidence: low" in result

    def test_merged_data_assessment_empty_dict(self):
        state = {"merged_data_assessment": {}}
        # No summary/confidence/issues -> falls through to next check
        result = format_response_message(state)
        # Should fall through since no message_parts
        assert isinstance(result, str)


# ===== _generate_simple_response_message tests =====


@pytest.mark.unit
class TestGenerateSimpleResponseMessage:
    def test_new_schema_message(self):
        schema = {
            "properties": {
                "name": {"type": "string"},
                "amount": {"type": "number"},
            }
        }
        result = _generate_simple_response_message(schema, field_count=2)
        assert "2 field(s)" in result
        assert "name" in result
        assert "amount" in result

    def test_extending_schema_message(self):
        schema = {"properties": {"old": {}, "new1": {}, "new2": {}}}
        result = _generate_simple_response_message(
            schema,
            field_count=3,
            new_fields=["new1", "new2"],
            existing_field_count=1,
        )
        assert "2 new field(s)" in result
        assert "1 existing field(s)" in result

    def test_many_fields_truncated(self):
        props = {f"field_{i}": {} for i in range(8)}
        schema = {"properties": props}
        result = _generate_simple_response_message(schema, field_count=8)
        assert "and 3 more" in result

    def test_many_new_fields_truncated(self):
        schema = {"properties": {f"f{i}": {} for i in range(10)}}
        new_fields = [f"f{i}" for i in range(7)]
        result = _generate_simple_response_message(
            schema,
            field_count=10,
            new_fields=new_fields,
            existing_field_count=3,
        )
        assert "and 2 more" in result

    def test_empty_schema(self):
        schema = {"properties": {}}
        result = _generate_simple_response_message(schema, field_count=0)
        assert "0 field(s)" in result


# ===== get_or_create_agent tests =====


@pytest.mark.unit
class TestGetOrCreateAgent:
    @patch("app.api.schema_generator._generation_sessions", {})
    @patch("app.api.schema_generator.build_schema_generator")
    def test_creates_new_agent(self, mock_build):
        mock_agent = MagicMock()
        mock_build.return_value = mock_agent

        mock_request = MagicMock()
        mock_request.app.state.checkpointer = MagicMock()

        from juddges_search.models import DocumentType

        result = get_or_create_agent(
            "session-1", "user-xyz", DocumentType.JUDGMENT, mock_request
        )
        assert result is mock_agent

    @patch("app.api.schema_generator._generation_sessions")
    def test_reuses_existing_agent(self, mock_sessions):
        mock_agent = MagicMock()
        from datetime import UTC, datetime

        # Namespaced key is "user-xyz:existing-session"
        mock_sessions.__contains__ = MagicMock(return_value=True)
        mock_sessions.__getitem__ = MagicMock(
            return_value=(mock_agent, datetime.now(UTC))
        )

        mock_request = MagicMock()

        from juddges_search.models import DocumentType

        result = get_or_create_agent(
            "existing-session", "user-xyz", DocumentType.JUDGMENT, mock_request
        )
        assert result is mock_agent


# ===== Simple schema generation endpoint tests =====


@pytest.mark.unit
class TestGenerateSchemaSimpleEndpoint:
    @patch("app.api.schema_generator.generate_schema")
    async def test_simple_generation_success(self, mock_gen):
        mock_gen.return_value = {
            "schema": {
                "type": "object",
                "properties": {
                    "party_name": {"type": "string"},
                    "amount": {"type": "number"},
                },
            },
            "generated_prompt": "Extract party names and amounts",
            "new_fields": ["party_name", "amount"],
            "existing_field_count": 0,
            "new_field_count": 2,
        }

        _install_test_user()
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as client:
                response = await client.post(
                    "/schema-generator/simple",
                    json={
                        "message": "Extract party names and amounts",
                        "schema_name": "ContractSchema",
                    },
                    headers={
                        "X-API-Key": "test-api-key-12345",
                        "Authorization": "Bearer fake-bearer-token",
                    },
                )
        finally:
            _clear_test_user()

        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["field_count"] == 2
        assert "party_name" in data["new_fields"]

    @patch("app.api.schema_generator.generate_schema")
    async def test_simple_generation_value_error(self, mock_gen):
        mock_gen.side_effect = ValueError("Invalid schema spec")

        _install_test_user()
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as client:
                response = await client.post(
                    "/schema-generator/simple",
                    json={"message": "bad input"},
                    headers={
                        "X-API-Key": "test-api-key-12345",
                        "Authorization": "Bearer fake-bearer-token",
                    },
                )
        finally:
            _clear_test_user()

        assert response.status_code == 400

    @patch("app.api.schema_generator.generate_schema")
    async def test_simple_generation_internal_error(self, mock_gen):
        mock_gen.side_effect = RuntimeError("LLM crashed")

        _install_test_user()
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as client:
                response = await client.post(
                    "/schema-generator/simple",
                    json={"message": "extract data"},
                    headers={
                        "X-API-Key": "test-api-key-12345",
                        "Authorization": "Bearer fake-bearer-token",
                    },
                )
        finally:
            _clear_test_user()

        assert response.status_code == 500

    async def test_simple_generation_empty_message_rejected(self):
        # With auth required, FastAPI resolves Depends(get_current_user) before
        # Pydantic validates the body, so an unauthenticated call returns 401.
        # Install the test user so the auth dep passes and we can verify body
        # validation returns 422.
        _install_test_user()
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as client:
                response = await client.post(
                    "/schema-generator/simple",
                    json={"message": ""},
                    headers={
                        "X-API-Key": "test-api-key-12345",
                        "Authorization": "Bearer fake-bearer-token",
                    },
                )
        finally:
            _clear_test_user()
        assert response.status_code == 422


# ===== Request validation tests =====


@pytest.mark.unit
class TestSchemaGeneratorRequestValidation:
    async def test_chat_empty_message_rejected(self):
        # Install auth so Pydantic body validation is the failure point.
        _install_test_user()
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as client:
                response = await client.post(
                    "/schema-generator/chat",
                    json={"message": ""},
                    headers={
                        "X-API-Key": "test-api-key-12345",
                        "Authorization": "Bearer fake-bearer-token",
                    },
                )
        finally:
            _clear_test_user()
        assert response.status_code == 422

    async def test_test_endpoint_requires_schema(self):
        # Install auth so Pydantic body validation is the failure point.
        _install_test_user()
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as client:
                response = await client.post(
                    "/schema-generator/test",
                    json={
                        "collection_id": "c1",
                        "document_ids": ["d1"],
                        # missing "schema" field
                    },
                    headers={
                        "X-API-Key": "test-api-key-12345",
                        "Authorization": "Bearer fake-bearer-token",
                    },
                )
        finally:
            _clear_test_user()
        assert response.status_code == 422

    async def test_simple_schema_name_too_long(self):
        # Install auth so Pydantic body validation is the failure point.
        _install_test_user()
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as client:
                response = await client.post(
                    "/schema-generator/simple",
                    json={
                        "message": "extract",
                        "schema_name": "x" * 101,
                    },
                    headers={
                        "X-API-Key": "test-api-key-12345",
                        "Authorization": "Bearer fake-bearer-token",
                    },
                )
        finally:
            _clear_test_user()
        assert response.status_code == 422


# ===== POST /schema-generator/test: real extractor (issue #538) =====

_HEADERS = {
    "X-API-Key": "test-api-key-12345",
    "Authorization": "Bearer fake-bearer-token",
}
_FIELD_MAP = {"court": {"type": "string", "description": "Court name"}}
_SENTINEL = {"court": "SN-real"}


def _doc(text: str = "Wyrok Sadu Najwyzszego ...", language: str = "pl") -> MagicMock:
    doc = MagicMock()
    doc.full_text = text
    doc.language = language
    return doc


@contextlib.contextmanager
def _patched_test_endpoint(
    *,
    docs=None,
    extract=None,
    rate_limit=None,
):
    """Patch every external dependency of the /test endpoint.

    Yields a namespace with the mocks. create=True keeps the patches
    applicable before the implementation imports these names.
    """
    llm = MagicMock(name="llm")
    get_llm = MagicMock(return_value=llm)
    limiter = rate_limit if rate_limit is not None else MagicMock(name="limiter")
    fetch = AsyncMock(side_effect=docs if docs is not None else lambda ids: [_doc()])
    extract_mock = extract if extract is not None else AsyncMock(return_value=_SENTINEL)
    extractor_cls = MagicMock(wraps=InformationExtractor)
    with (
        patch("app.api.schema_generator.get_llm", get_llm, create=True),
        patch("app.api.schema_generator.enforce_llm_rate_limit", limiter, create=True),
        patch("app.utils.judgment_fetcher.get_documents_by_id", fetch),
        patch("app.api.schema_generator.InformationExtractor", extractor_cls),
        patch.object(
            InformationExtractor,
            "extract_information_with_structured_output",
            new=extract_mock,
        ),
    ):
        yield SimpleNamespace(
            llm=llm,
            get_llm=get_llm,
            limiter=limiter,
            fetch=fetch,
            extract=extract_mock,
            extractor_cls=extractor_cls,
        )


async def _post_test(schema, document_ids, collection_id="c1"):
    _install_test_user()
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            return await client.post(
                "/schema-generator/test",
                json={
                    "schema": schema,
                    "collection_id": collection_id,
                    "document_ids": document_ids,
                },
                headers=_HEADERS,
            )
    finally:
        _clear_test_user()


@pytest.mark.unit
class TestSchemaTestEndpoint:
    @pytest.mark.asyncio
    async def test_ac1_returns_real_extractor_output(self):
        """AC-1: results come from InformationExtractor, not fabricated data."""
        with _patched_test_endpoint() as m:
            resp = await _post_test(_FIELD_MAP, ["d1", "d2"])
        assert resp.status_code == 200
        body = resp.json()
        assert body["statistics"]["successful"] == 2
        assert body["statistics"]["failed"] == 0
        for result in body["results"]:
            assert result["success"] is True
            assert result["extracted_data"] == _SENTINEL
        assert m.extract.await_count == 2

    @pytest.mark.asyncio
    async def test_ac1_fill_values_carry_document_text(self):
        """AC-1: the fetched judgment full_text is what gets extracted."""
        with _patched_test_endpoint(docs=lambda ids: [_doc("UNIQUE-TEXT-123")]) as m:
            resp = await _post_test(_FIELD_MAP, ["d1"])
        assert resp.status_code == 200
        fill = m.extract.await_args.args[0]
        assert fill["full_text"] == "UNIQUE-TEXT-123"

    @pytest.mark.asyncio
    async def test_ac1_extractor_constructed_with_model_prompt_schema(self):
        """AC-1: ctor uses model=/prompt_name=/schema= (old llm= kwarg was a TypeError)."""
        with _patched_test_endpoint() as m:
            resp = await _post_test(_FIELD_MAP, ["d1"])
        assert resp.status_code == 200
        assert m.extractor_cls.called
        kwargs = m.extractor_cls.call_args.kwargs
        assert kwargs["model"] is m.llm
        assert kwargs["prompt_name"] == "info_extraction"
        schema = kwargs["schema"]
        assert "strict" in schema
        assert "court" in schema["schema"]["properties"]

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        "schema",
        [
            {"court": {"type": "string", "description": "Court name"}},
            {"court": "court name"},
            {"schema": {"court": {"type": "string", "description": "Court name"}}},
        ],
        ids=["field-map", "simplified", "legacy-wrapped"],
    )
    async def test_ac2_accepts_supported_schema_shapes(self, schema):
        """AC-2: bare field map, simplified map and legacy {schema:{...}} all work."""
        with _patched_test_endpoint() as m:
            resp = await _post_test(schema, ["d1"])
        assert resp.status_code == 200
        assert resp.json()["statistics"]["successful"] == 1
        assert m.extract.await_count == 1

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        "schema",
        [{"court": 5}, {"court": {"description": "no type"}}],
        ids=["bad-field-value", "missing-type"],
    )
    async def test_ac2_invalid_schema_is_400_without_side_effects(self, schema):
        """AC-2: invalid schema -> 400 before any DB, LLM or budget use."""
        with _patched_test_endpoint() as m:
            resp = await _post_test(schema, ["d1"])
        assert resp.status_code == 400
        m.extract.assert_not_awaited()
        m.fetch.assert_not_awaited()
        m.limiter.assert_not_called()

    @pytest.mark.asyncio
    async def test_ac3_missing_document_fails_only_that_result(self):
        """AC-3: per-document isolation, not-found is reported, others succeed."""
        with _patched_test_endpoint(
            docs=lambda ids: [] if ids == ["missing"] else [_doc()]
        ):
            resp = await _post_test(_FIELD_MAP, ["ok", "missing"])
        assert resp.status_code == 200
        body = resp.json()
        assert body["statistics"]["failed"] == 1
        assert body["statistics"]["successful"] == 1
        failed = [r for r in body["results"] if not r["success"]]
        assert "not found" in failed[0]["error"].lower()

    @pytest.mark.asyncio
    async def test_ac3_extractor_error_fails_only_that_result(self):
        """AC-3: extractor exception -> success False, endpoint still 200."""
        extract = AsyncMock(side_effect=[RuntimeError("llm boom"), _SENTINEL])
        with _patched_test_endpoint(extract=extract):
            resp = await _post_test(_FIELD_MAP, ["d1", "d2"])
        assert resp.status_code == 200
        body = resp.json()
        assert body["statistics"]["failed"] == 1
        assert body["statistics"]["successful"] == 1
        assert body["results"][0]["success"] is False
        assert body["results"][1]["extracted_data"] == _SENTINEL

    @pytest.mark.asyncio
    @pytest.mark.parametrize("ids", [["a", "b", "c", "d", "e", "f"], []])
    async def test_ac4_document_cap_enforced(self, ids):
        """AC-4: more than 5 (or zero) documents -> 400, nothing fetched or charged."""
        with _patched_test_endpoint() as m:
            resp = await _post_test(_FIELD_MAP, ids)
        assert resp.status_code == 400
        m.fetch.assert_not_awaited()
        m.limiter.assert_not_called()
        m.extract.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_ac4_five_documents_allowed_and_charge_one_budget_unit(self):
        """AC-4: exactly 5 passes; one LLM budget unit per request."""
        with _patched_test_endpoint() as m:
            resp = await _post_test(_FIELD_MAP, ["a", "b", "c", "d", "e"])
        assert resp.status_code == 200
        assert m.limiter.call_count == 1

    @pytest.mark.asyncio
    async def test_ac5_rate_limit_429_propagates(self):
        """AC-5: shared LLM rate limit applies; 429 and no extraction."""
        limiter = MagicMock(
            side_effect=HTTPException(status_code=429, detail="Too many requests")
        )
        with _patched_test_endpoint(rate_limit=limiter) as m:
            resp = await _post_test(_FIELD_MAP, ["d1"])
        assert resp.status_code == 429
        m.extract.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_ac6_document_language_selects_prompt_language(self):
        """AC-6: en document -> language en, pl document -> pl."""
        with _patched_test_endpoint(
            docs=lambda ids: [_doc(language="en" if ids == ["en1"] else "pl")]
        ) as m:
            resp = await _post_test(_FIELD_MAP, ["en1", "pl1"])
        assert resp.status_code == 200
        fills = [c.args[0] for c in m.extract.await_args_list]
        assert [f["language"] for f in fills] == ["en", "pl"]
