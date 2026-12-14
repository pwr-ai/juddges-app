import re
from typing import Literal

from pydantic import BaseModel, Field

# Core judgments.jurisdiction — mirrors the CHECK constraint in
# supabase/migrations/20260209000001_create_judgments_table.sql:23.
Jurisdiction = Literal["PL", "UK"]


JURISDICTIONS: tuple[Jurisdiction, ...] = ("PL", "UK")


class PaginationMetadata(BaseModel):
    """Pagination metadata for progressive loading search results."""

    offset: int = Field(description="Current offset (0-indexed)")
    limit: int = Field(description="Number of results per page")
    loaded_count: int = Field(description="Total results loaded so far")
    estimated_total: int | None = Field(
        default=None,
        description="Estimated total matching documents (filter-based, approximate)",
    )
    has_more: bool = Field(
        default=False,
        description="True if more results are available beyond current page",
    )
    next_offset: int | None = Field(
        default=None,
        description="Offset for next page, or None if no more results",
    )


def validate_id_format(value: str, field_name: str) -> str:
    """
    Validate ID format to prevent injection attacks.

    Args:
        value: The ID value to validate
        field_name: Name of the field being validated (for error messages)

    Returns:
        The validated ID

    Raises:
        ValueError: If ID format is invalid
    """
    if not value or not value.strip():
        raise ValueError(f"{field_name} cannot be empty")

    # Allow alphanumeric, hyphens, underscores, and dots (common UUID and identifier formats)
    # Restrict length to reasonable bounds
    if not re.match(r"^[a-zA-Z0-9_\-\.]+$", value):
        raise ValueError(
            f"{field_name} contains invalid characters. Only alphanumeric, hyphens, underscores, and dots are allowed"
        )

    if len(value) > 255:
        raise ValueError(f"{field_name} exceeds maximum length of 255 characters")

    return value
