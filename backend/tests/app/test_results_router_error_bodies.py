"""500 bodies of the extraction results router must not echo exception text (#730).

PostgREST error text (relation/column names, hints) is internal detail: the
log keeps it, the response carries a fixed message and the same `code`.
"""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest

from tests.app.conftest import _install_jwt_user_override

pytestmark = [pytest.mark.unit]

_USER = "00000000-0000-4000-a000-000000000001"
_BEARER = {"Authorization": "Bearer fake-jwt-token"}
_LEAK = "leaky detail PGRST relation secret_table"


def _failing_supabase() -> MagicMock:
    mock = MagicMock()
    mock.rpc.side_effect = Exception(_LEAK)
    mock.table.side_effect = Exception(_LEAK)
    return mock


@pytest.mark.parametrize(
    ("method", "path", "payload", "code"),
    [
        # AC-6: export, filter, facets and histogram 500s carry fixed messages.
        ("get", "/extractions/job-1/export?format=csv", None, "EXPORT_FAILED"),
        (
            "post",
            "/extractions/base-schema/filter",
            {"filters": {}, "limit": 10, "offset": 0},
            "FILTER_FAILED",
        ),
        (
            "get",
            "/extractions/base-schema/facets/appellant",
            None,
            "FACET_QUERY_FAILED",
        ),
        (
            "get",
            "/extractions/base-schema/histogram/num_victims",
            None,
            "HISTOGRAM_QUERY_FAILED",
        ),
    ],
)
async def test_500_body_does_not_leak_exception_text(
    client, valid_api_headers, method, path, payload, code
):
    """AC-6: 500 keeps its `code` but never contains the raised exception text."""
    _install_jwt_user_override(_USER)
    headers = {**valid_api_headers, **_BEARER}
    with patch("app.extraction_domain.results_router.supabase", _failing_supabase()):
        if method == "get":
            response = await client.get(path, headers=headers)
        else:
            response = await client.post(path, json=payload, headers=headers)
    assert response.status_code == 500, response.text
    assert response.json()["detail"]["code"] == code
    assert "leaky detail" not in response.text
    assert "PGRST" not in response.text
    assert "secret_table" not in response.text
