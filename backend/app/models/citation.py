from pydantic import BaseModel, Field


class CitationNetworkRequest(BaseModel):
    """Request model for citation network visualization."""

    sample_size: int = Field(
        default=50,
        ge=1,
        le=200,
        description="Number of documents to include in the network",
    )
    min_shared_refs: int = Field(
        default=1,
        ge=1,
        le=10,
        description="Minimum number of shared legal references to create an edge",
    )
    document_types: list[str] | None = Field(
        default=None, description="Optional filter by document types"
    )


class CitationNode(BaseModel):
    """Node in the citation network representing a document."""

    id: str = Field(description="Document ID")
    title: str = Field(description="Document title")
    document_type: str = Field(description="Type of document")
    year: int | None = Field(None, description="Year of document issuance")
    x: float = Field(description="X coordinate for visualization")
    y: float = Field(description="Y coordinate for visualization")
    citation_count: int = Field(
        description="Number of legal references this document cites"
    )
    authority_score: float = Field(
        description="How often this document's references are shared by others (0-1)"
    )
    references: list[str] = Field(
        default_factory=list, description="Legal references cited"
    )
    metadata: dict = Field(default_factory=dict, description="Additional metadata")


class CitationEdge(BaseModel):
    """Edge in the citation network representing shared legal references."""

    source: str = Field(description="Source document ID")
    target: str = Field(description="Target document ID")
    shared_refs: list[str] = Field(description="Shared legal reference texts")
    weight: float = Field(
        ge=0.0, le=1.0, description="Normalized edge weight based on shared references"
    )


class CitationNetworkStatistics(BaseModel):
    """Statistics about the citation network."""

    total_nodes: int = Field(description="Total number of nodes")
    total_edges: int = Field(description="Total number of edges")
    avg_citations: float = Field(description="Average citations per document")
    max_citations: int = Field(description="Maximum citations for a single document")
    most_cited_refs: list[dict] = Field(
        description="Top referenced legal bases with counts"
    )
    avg_authority_score: float = Field(description="Average authority score")


class CitationNetworkResponse(BaseModel):
    """Response model for citation network."""

    nodes: list[CitationNode] = Field(description="List of document nodes")
    edges: list[CitationEdge] = Field(description="List of citation edges")
    statistics: CitationNetworkStatistics = Field(description="Network statistics")
