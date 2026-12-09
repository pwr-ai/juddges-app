from typing import Literal

from pydantic import BaseModel, Field


class CreatePromptRequest(BaseModel):
    prompt_id: str = Field(
        min_length=1,
        max_length=100,
        pattern=r"^[a-zA-Z0-9_-]+$",
        description="Unique ID for the prompt (alphanumeric, hyphens, underscores only)",
    )
    description: str = Field(
        min_length=1,
        max_length=500,
        description="Human-readable description of the prompt",
    )
    template: str = Field(
        min_length=10, description="Jinja2 template content for the prompt"
    )
    variables: list[str] = Field(
        default_factory=list, description="Expected variables in the template"
    )


class UpdatePromptRequest(BaseModel):
    description: str | None = Field(
        None, min_length=1, max_length=500, description="Updated description"
    )
    template: str | None = Field(
        None, min_length=10, description="Updated Jinja2 template content"
    )
    variables: list[str] | None = Field(
        None, description="Updated list of expected variables"
    )


class PromptMetadata(BaseModel):
    prompt_id: str
    description: str
    variables: list[str]
    created_at: str
    updated_at: str | None = None
    is_system: bool = Field(
        default=False, description="Whether this is a system prompt (cannot be deleted)"
    )


class PromptResponse(BaseModel):
    prompt_id: str
    description: str
    template: str
    variables: list[str]
    created_at: str
    updated_at: str | None = None
    is_system: bool = False


class DeletePromptResponse(BaseModel):
    prompt_id: str
    status: Literal["deleted", "archived"]
    message: str
