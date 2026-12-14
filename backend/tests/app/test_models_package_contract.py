"""Contract for the app.models domain package split (issue #59, phase 2)."""

import subprocess
import sys
from pathlib import Path

import pytest

import app.models

PUBLIC_NAMES = [
    "AggregateRequest",
    "AggregateResponse",
    "BaseSchemaDefinitionResponse",
    "BaseSchemaExtractionRequest",
    "BaseSchemaExtractionResponse",
    "BaseSchemaExtractionResult",
    "BatchDocumentsRequest",
    "BatchDocumentsResponse",
    "BatchExtractionResponse",
    "BulkExtractionJobInfo",
    "BulkExtractionRequest",
    "BulkExtractionResponse",
    "CancelJobResponse",
    "CitationEdge",
    "CitationNetworkRequest",
    "CitationNetworkResponse",
    "CitationNetworkStatistics",
    "CitationNode",
    "CreatePromptRequest",
    "DeletePromptResponse",
    "DocumentExtractionRequest",
    "DocumentExtractionResponse",
    "DocumentExtractionSubmissionResponse",
    "DocumentProcessingStatus",
    "DocumentRequest",
    "DocumentResponse",
    "DocumentRetrievalRequest",
    "DocumentRetrievalResponse",
    "DocumentsByUuidRequest",
    "DocumentsByUuidResponse",
    "ExtractedDataFilterRequest",
    "ExtractionJobDetailResponse",
    "ExtractionJobResultCounts",
    "ExtractionJobResultsPage",
    "ExtractionJobSummary",
    "FacetCount",
    "FacetCountsResponse",
    "FacetOption",
    "FacetsResponse",
    "FilterFieldConfig",
    "FilterOptionsResponse",
    "HistogramBucket",
    "JURISDICTIONS",
    "Jurisdiction",
    "ListExtractionJobsResponse",
    "NLFilterRequest",
    "NLFilterResponse",
    "NumericHistogramResponse",
    "PaginationMetadata",
    "PromptMetadata",
    "PromptResponse",
    "SearchChunksRequest",
    "SearchChunksResponse",
    "SearchDocumentsRequest",
    "SearchDocumentsResponse",
    "SimilarDocumentResult",
    "SimilarDocumentsRequest",
    "SimilarDocumentsResponse",
    "SimpleExtractionRequest",
    "UpdatePromptRequest",
    "validate_id_format",
]

SUBMODULES = [
    "common",
    "extraction",
    "base_schema",
    "prompts",
    "documents",
    "search",
    "citation",
]

# (public name, submodule that must define it)
IDENTITIES = [
    ("validate_id_format", "common"),
    ("PaginationMetadata", "common"),
    ("SimpleExtractionRequest", "extraction"),
    ("DocumentExtractionRequest", "extraction"),
    ("BaseSchemaExtractionRequest", "base_schema"),
    ("AggregateRequest", "base_schema"),
    ("CreatePromptRequest", "prompts"),
    ("DocumentsByUuidRequest", "documents"),
    ("SearchDocumentsRequest", "documents"),
    ("SearchChunksRequest", "search"),
    ("FacetsResponse", "search"),
    ("CitationNetworkRequest", "citation"),
]

MAX_LINES = 500


@pytest.mark.unit
@pytest.mark.parametrize("name", PUBLIC_NAMES)
def test_public_name_importable_from_app_models(name: str) -> None:
    """AC-1: every previously public name stays importable from app.models."""
    assert hasattr(app.models, name)


@pytest.mark.unit
@pytest.mark.parametrize("module", SUBMODULES)
def test_submodule_imports_in_fresh_interpreter(module: str) -> None:
    """AC-2: each domain submodule imports cleanly (no cycles) in a fresh process."""
    result = subprocess.run(  # noqa: S603 - fixed argv, no untrusted input
        [sys.executable, "-c", f"import app.models.{module}"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr[-500:]


@pytest.mark.unit
@pytest.mark.parametrize(("name", "module"), IDENTITIES)
def test_public_name_is_defined_in_domain_submodule(name: str, module: str) -> None:
    """AC-2: barrel re-exports the same object defined in its domain module."""
    import importlib

    sub = importlib.import_module(f"app.models.{module}")
    assert getattr(app.models, name) is getattr(sub, name)


@pytest.mark.unit
def test_models_is_a_package_with_files_within_size_limit() -> None:
    """AC-3: app/models/ exists as a package and no file exceeds 500 lines."""
    pkg_dir = Path(app.models.__file__).parent
    assert pkg_dir.name == "models", "app.models must be a package directory"
    assert Path(app.models.__file__).name == "__init__.py"
    files = sorted(pkg_dir.glob("*.py"))
    assert len(files) >= len(SUBMODULES) + 1
    too_long = {
        f.name: n for f in files if (n := len(f.read_text().splitlines())) > MAX_LINES
    }
    assert not too_long, too_long
