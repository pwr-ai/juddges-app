"""query_analysis must reuse app.models.Jurisdiction, not keep its own alias."""

import pytest
from pydantic import ValidationError

import app.models
import app.query_analysis as qa

pytestmark = pytest.mark.unit


def test_query_analysis_uses_models_jurisdiction():
    """AC-5: single source of truth for the jurisdiction literal."""
    assert qa.Jurisdiction is app.models.Jurisdiction
    assert not hasattr(qa, "AllowedJurisdiction")

    result = qa.QueryAnalysisResult(
        semantic_query="a", keyword_query="b", jurisdictions=["PL", "UK"]
    )
    assert result.jurisdictions == ["PL", "UK"]
    with pytest.raises(ValidationError):
        qa.QueryAnalysisResult(
            semantic_query="a", keyword_query="b", jurisdictions=["DE"]
        )
