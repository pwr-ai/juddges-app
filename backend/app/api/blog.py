"""
Blog API endpoints for managing blog posts, categories, tags, likes, and bookmarks.
"""

import asyncio
import re
from datetime import UTC, datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from loguru import logger
from pydantic import BaseModel, Field
from supabase import PostgrestAPIError, StorageException

from app.core.auth_jwt import (
    AuthenticatedUser,
    get_admin_supabase_client,
    get_current_user,
    require_admin,
)

router = APIRouter(prefix="/blog", tags=["blog"])

# Column projection for blog_posts — avoids pulling any large/unused fields.
_BLOG_POST_COLS = (
    "id, slug, title, excerpt, content, featured_image, author_id, category, "
    "status, published_at, created_at, updated_at, read_time, views, likes_count, "
    "ai_summary, deleted_at"
)
# Column projection for blog_categories
_BLOG_CATEGORY_COLS = "id, name, description, created_at"


# ==============================================
# MODELS
# ==============================================


class BlogPostCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    slug: str | None = Field(None, max_length=255)
    excerpt: str = Field(..., min_length=1)
    content: str | None = None
    featured_image: str | None = Field(None, max_length=500)
    category: str = Field(..., min_length=1, max_length=100)
    tags: list[str] = []
    status: str = Field(default="draft", pattern="^(draft|published|scheduled)$")
    published_at: datetime | None = None
    ai_summary: str | None = None


class BlogPostUpdate(BaseModel):
    title: str | None = Field(None, min_length=1, max_length=255)
    slug: str | None = Field(None, max_length=255)
    excerpt: str | None = None
    content: str | None = None
    featured_image: str | None = Field(None, max_length=500)
    category: str | None = None
    tags: list[str] | None = None
    status: str | None = Field(None, pattern="^(draft|published|scheduled)$")
    published_at: datetime | None = None
    ai_summary: str | None = None


class BlogPostResponse(BaseModel):
    id: str
    slug: str
    title: str
    excerpt: str
    content: str | None
    featured_image: str | None
    author: dict
    category: str
    tags: list[str]
    status: str
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime
    read_time: int | None
    views: int
    likes_count: int
    ai_summary: str | None
    related_posts: list[dict] | None = None


class PublicBlogAuthorResponse(BaseModel):
    id: str | None
    name: str
    avatar: str | None = None
    title: str


class PublicBlogPostCardResponse(BaseModel):
    id: str
    slug: str
    title: str
    excerpt: str
    featured_image: str | None = None
    author: PublicBlogAuthorResponse
    category: str
    tags: list[str]
    status: Literal["published"]
    published_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    read_time: int | None = None
    views: int
    likes_count: int
    ai_summary: str | None = None


class PublicBlogPostResponse(PublicBlogPostCardResponse):
    content: str | None = None
    related_posts: list[PublicBlogPostCardResponse] = Field(default_factory=list)


class BlogStatsResponse(BaseModel):
    total_posts: int
    published: int
    drafts: int
    scheduled: int
    total_views: int
    total_likes: int
    avg_read_time: float


# ==============================================
# HELPER FUNCTIONS
# ==============================================


def generate_slug(title: str) -> str:
    """Generate URL-friendly slug from title."""
    slug = title.lower()
    slug = re.sub(r"[^\w\s-]", "", slug)
    slug = re.sub(r"[-\s]+", "-", slug)
    return slug.strip("-")


def calculate_read_time(content: str) -> int:
    """Calculate reading time in minutes (200 words per minute)."""
    if not content:
        return 0
    words = len(content.split())
    return max(1, round(words / 200))


async def get_post_tags(supabase, post_id: str) -> list[str]:
    """Get tags for a post."""
    try:
        response = await asyncio.to_thread(
            supabase.table("blog_tags").select("tag").eq("post_id", post_id).execute
        )
        return [row["tag"] for row in response.data]
    except (PostgrestAPIError, StorageException) as e:
        logger.exception(f"Error fetching tags: {e}")
        return []


async def get_post_author(supabase, author_id: str) -> dict:
    """Get author information from public.profiles.

    `profiles` has no job-title column, so the author's ``title`` is always the
    ``"Researcher"`` default — the same value the no-profile fallback below and
    `public_author` use, which keeps the author shape stable for every caller.
    """
    try:
        response = await asyncio.to_thread(
            supabase.table("profiles")
            .select("id, full_name, email, avatar_url")
            .eq("id", author_id)
            .single()
            .execute
        )

        if response.data:
            return {
                "id": response.data["id"],
                "name": response.data.get("full_name") or "Anonymous",
                "email": response.data.get("email"),
                "avatar": response.data.get("avatar_url"),
                "title": "Researcher",
            }
    except (PostgrestAPIError, StorageException) as e:
        logger.warning(f"Could not fetch author profile for {author_id}: {e}")

    return {"id": author_id, "name": "Anonymous", "title": "Researcher", "avatar": None}


def public_author(author: dict[str, Any] | None, author_id: str | None = None) -> dict:
    """Return the allowlisted author shape for unauthenticated responses."""
    author = author or {}
    return {
        "id": author.get("id") or author_id,
        "name": author.get("name") or "Anonymous",
        "avatar": author.get("avatar"),
        "title": author.get("title") or "Researcher",
    }


def ensure_user_can_access_post(
    post: dict[str, Any], current_user: AuthenticatedUser
) -> None:
    """Allow access for post author or platform admin."""
    if post.get("author_id") != current_user.id and not current_user.is_admin():
        raise HTTPException(
            status_code=403, detail="Not authorized to access this post"
        )


def normalize_post_response(
    post: dict[str, Any], tags: list[str], author: dict
) -> dict[str, Any]:
    """Normalize DB shape to frontend blog type shape."""
    return {
        "id": post["id"],
        "slug": post["slug"],
        "title": post["title"],
        "excerpt": post.get("excerpt", ""),
        "content": post.get("content"),
        "featured_image": post.get("featured_image"),
        "author": author,
        "category": post.get("category", "Research"),
        "tags": tags,
        "status": post.get("status", "draft"),
        "published_at": post.get("published_at"),
        "created_at": post.get("created_at"),
        "updated_at": post.get("updated_at"),
        "read_time": post.get("read_time"),
        "views": post.get("views", 0) or 0,
        "likes": post.get("likes_count", 0) or 0,
        "ai_summary": post.get("ai_summary"),
    }


def ensure_unique_slug(
    supabase, desired_slug: str, exclude_post_id: str | None = None
) -> str:
    """Ensure slug is unique by appending numeric suffix when needed."""
    base_slug = desired_slug
    candidate = base_slug
    attempt = 1

    while True:
        query = supabase.table("blog_posts").select("id").eq("slug", candidate)
        if exclude_post_id:
            query = query.neq("id", exclude_post_id)
        response = query.is_("deleted_at", "null").limit(1).execute()

        if not response.data:
            return candidate

        attempt += 1
        candidate = f"{base_slug}-{attempt}"


# ==============================================
# PUBLIC ENDPOINTS
# ==============================================


@router.get("/posts")
async def list_posts(
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=50),
    category: str | None = None,
    tag: str | None = None,
    search: str | None = None,
    sort: str = Query(
        "published_at", pattern="^(published_at|views|likes_count|created_at)$"
    ),
    order: str = Query("desc", pattern="^(asc|desc)$"),
):
    """
    List published blog posts with pagination and filters.
    """
    try:
        supabase = get_admin_supabase_client()
        response = await asyncio.to_thread(
            supabase.rpc(
                "list_public_blog_posts",
                {
                    "p_page": page,
                    "p_limit": limit,
                    "p_category": category,
                    "p_tag": tag,
                    "p_search": search,
                    "p_sort": sort,
                    "p_order": order,
                },
            ).execute
        )
        payload = response.data or {}
        total = int(payload.get("total") or 0)
        posts = []
        for post in payload.get("data") or []:
            safe_post = dict(post)
            safe_post["author"] = public_author(post.get("author"))
            posts.append(safe_post)
        total_pages = (total + limit - 1) // limit

        return {
            "data": posts,
            "pagination": {
                "total": total,
                "page": page,
                "limit": limit,
                "total_pages": total_pages,
                "has_next": page < total_pages,
                "has_prev": page > 1,
            },
        }

    except (PostgrestAPIError, StorageException) as e:
        logger.exception(f"Error listing posts: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch blog posts")


@router.get(
    "/posts/{slug}",
    response_model=PublicBlogPostResponse,
    responses={
        404: {"description": "Published post not found"},
        500: {"description": "Blog service failure"},
    },
)
async def get_post(slug: str):
    """
    Get a single published blog post by slug.
    """
    try:
        supabase = get_admin_supabase_client()
        response = await asyncio.to_thread(
            supabase.rpc(
                "get_public_blog_post",
                {"p_slug": slug, "p_related_limit": 3},
            ).execute
        )
        payload = response.data

        if payload is None:
            raise HTTPException(status_code=404, detail="Post not found")
        if not isinstance(payload, dict):
            raise HTTPException(status_code=500, detail="Invalid blog post data")

        required_fields = {
            "id",
            "slug",
            "title",
            "excerpt",
            "author",
            "status",
            "related_posts",
        }
        related_posts = payload.get("related_posts")
        if (
            not required_fields.issubset(payload)
            or payload.get("status") != "published"
            or not isinstance(payload.get("author"), dict)
            or not isinstance(related_posts, list)
            or any(
                not isinstance(related, dict)
                or related.get("status") != "published"
                or not isinstance(related.get("author"), dict)
                for related in related_posts
            )
        ):
            raise HTTPException(status_code=500, detail="Invalid blog post data")

        safe_post = dict(payload)
        safe_post["author"] = public_author(payload.get("author"))
        safe_post["related_posts"] = [
            {**related, "author": public_author(related.get("author"))}
            for related in related_posts
        ]
        return safe_post

    except HTTPException:
        raise
    except (PostgrestAPIError, StorageException) as e:
        logger.exception("Error fetching post: {}", e)
        raise HTTPException(status_code=500, detail="Failed to fetch blog post")


@router.get("/categories")
async def list_categories():
    """
    Get all blog categories.
    """
    try:
        supabase = get_admin_supabase_client()

        response = await asyncio.to_thread(
            supabase.table("blog_categories").select(_BLOG_CATEGORY_COLS).execute
        )

        # Add post count for each category
        categories = []
        for cat in response.data:
            count_response = await asyncio.to_thread(
                supabase.table("blog_posts")
                .select("id", count="exact")
                .eq("category", cat["name"])
                .eq("status", "published")
                .execute
            )

            categories.append({**cat, "post_count": count_response.count or 0})

        return {"data": categories}

    except (PostgrestAPIError, StorageException) as e:
        logger.exception(f"Error fetching categories: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch categories")


# ==============================================
# PROTECTED ENDPOINTS (REQUIRE AUTH)
# ==============================================


@router.post("/posts/{slug}/like")
async def toggle_like(
    slug: str, current_user: AuthenticatedUser = Depends(get_current_user)
):
    """
    Toggle like status for a post.
    """
    try:
        supabase = get_admin_supabase_client()

        # Get post
        post_response = await asyncio.to_thread(
            supabase.table("blog_posts").select("id").eq("slug", slug).single().execute
        )

        if not post_response.data:
            raise HTTPException(status_code=404, detail="Post not found")

        post_id = post_response.data["id"]

        # Check if already liked
        like_response = await asyncio.to_thread(
            supabase.table("blog_likes")
            .select("id")
            .eq("post_id", post_id)
            .eq("user_id", current_user.id)
            .execute
        )

        if like_response.data:
            # Unlike
            await asyncio.to_thread(
                supabase.table("blog_likes")
                .delete()
                .eq("id", like_response.data[0]["id"])
                .execute
            )
            liked = False
        else:
            # Like
            await asyncio.to_thread(
                supabase.table("blog_likes")
                .insert({"post_id": post_id, "user_id": current_user.id})
                .execute
            )
            liked = True

        # Get updated like count
        post = await asyncio.to_thread(
            supabase.table("blog_posts")
            .select("likes_count")
            .eq("id", post_id)
            .single()
            .execute
        )

        return {"success": True, "liked": liked, "likes": post.data["likes_count"]}

    except HTTPException:
        raise
    except (PostgrestAPIError, StorageException) as e:
        logger.exception(f"Error toggling like: {e}")
        raise HTTPException(status_code=500, detail="Failed to toggle like")


@router.post("/posts/{slug}/bookmark")
async def toggle_bookmark(
    slug: str, current_user: AuthenticatedUser = Depends(get_current_user)
):
    """
    Toggle bookmark status for a post.
    """
    try:
        supabase = get_admin_supabase_client()

        # Get post
        post_response = await asyncio.to_thread(
            supabase.table("blog_posts").select("id").eq("slug", slug).single().execute
        )

        if not post_response.data:
            raise HTTPException(status_code=404, detail="Post not found")

        post_id = post_response.data["id"]

        # Check if already bookmarked
        bookmark_response = await asyncio.to_thread(
            supabase.table("blog_bookmarks")
            .select("id")
            .eq("post_id", post_id)
            .eq("user_id", current_user.id)
            .execute
        )

        if bookmark_response.data:
            # Remove bookmark
            await asyncio.to_thread(
                supabase.table("blog_bookmarks")
                .delete()
                .eq("id", bookmark_response.data[0]["id"])
                .execute
            )
            bookmarked = False
        else:
            # Add bookmark
            await asyncio.to_thread(
                supabase.table("blog_bookmarks")
                .insert({"post_id": post_id, "user_id": current_user.id})
                .execute
            )
            bookmarked = True

        return {"success": True, "bookmarked": bookmarked}

    except HTTPException:
        raise
    except (PostgrestAPIError, StorageException) as e:
        logger.exception(f"Error toggling bookmark: {e}")
        raise HTTPException(status_code=500, detail="Failed to toggle bookmark")


@router.get("/bookmarks")
async def get_bookmarks(
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Get all bookmarked posts for the current user.
    """
    try:
        supabase = get_admin_supabase_client()

        response = await asyncio.to_thread(
            supabase.table("blog_bookmarks")
            .select("*, blog_posts(*)")
            .eq("user_id", current_user.id)
            .execute
        )

        bookmarks = []
        for bookmark in response.data:
            post = bookmark["blog_posts"]
            bookmarks.append(
                {
                    "id": post["id"],
                    "slug": post["slug"],
                    "title": post["title"],
                    "excerpt": post["excerpt"],
                    "featured_image": post["featured_image"],
                    "bookmarked_at": bookmark["created_at"],
                }
            )

        return {"data": bookmarks}

    except (PostgrestAPIError, StorageException) as e:
        logger.exception(f"Error fetching bookmarks: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch bookmarks")


# ==============================================
# ADMIN ENDPOINTS
# ==============================================


@router.post("/admin/posts")
async def create_post(
    post: BlogPostCreate,
    current_user: AuthenticatedUser = Depends(require_admin),
):
    """
    Create a new blog post (admin only).
    """
    try:
        supabase = get_admin_supabase_client()

        # Generate slug if not provided
        raw_slug = post.slug or generate_slug(post.title)
        slug = await asyncio.to_thread(ensure_unique_slug, supabase, raw_slug)

        # Calculate read time
        read_time = calculate_read_time(post.content or "")
        published_at = post.published_at
        if post.status == "published" and not published_at:
            published_at = datetime.now(UTC)

        # Insert post
        post_data = {
            "title": post.title,
            "slug": slug,
            "excerpt": post.excerpt,
            "content": post.content,
            "featured_image": post.featured_image,
            "author_id": current_user.id,
            "category": post.category,
            "status": post.status,
            "published_at": published_at,
            "read_time": read_time,
            "ai_summary": post.ai_summary,
        }

        response = await asyncio.to_thread(
            supabase.table("blog_posts").insert(post_data).execute
        )

        if not response.data:
            raise HTTPException(
                status_code=500, detail="Blog post creation returned no data"
            )

        created_post = response.data[0]

        # Insert tags
        if post.tags:
            tags_data = [
                {"post_id": created_post["id"], "tag": tag} for tag in post.tags
            ]
            await asyncio.to_thread(
                supabase.table("blog_tags").insert(tags_data).execute
            )

        tags = await get_post_tags(supabase, created_post["id"])
        author = await get_post_author(supabase, created_post["author_id"])
        normalized_post = normalize_post_response(created_post, tags, author)

        return {"success": True, "data": normalized_post}

    except (PostgrestAPIError, StorageException) as e:
        logger.exception(f"Error creating post: {e}")
        raise HTTPException(status_code=500, detail="Failed to create blog post")


@router.get("/admin/posts")
async def list_admin_posts(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    status: str | None = Query(None, pattern="^(draft|published|scheduled)$"),
    search: str | None = None,
    sort: str = Query(
        "updated_at",
        pattern="^(updated_at|created_at|published_at|views|likes_count|title)$",
    ),
    order: str = Query("desc", pattern="^(asc|desc)$"),
    current_user: AuthenticatedUser = Depends(require_admin),
):
    """
    List blog posts for admin UI.
    Non-admin users only see their own posts.
    """
    try:
        supabase = get_admin_supabase_client()
        offset = (page - 1) * limit

        list_query = (
            supabase.table("blog_posts")
            .select(_BLOG_POST_COLS)
            .is_("deleted_at", "null")
        )
        count_query = (
            supabase.table("blog_posts")
            .select("id", count="exact")
            .is_("deleted_at", "null")
        )

        if not current_user.is_admin():
            list_query = list_query.eq("author_id", current_user.id)
            count_query = count_query.eq("author_id", current_user.id)

        if status:
            list_query = list_query.eq("status", status)
            count_query = count_query.eq("status", status)

        if search:
            search_clause = f"title.ilike.%{search}%,excerpt.ilike.%{search}%"
            list_query = list_query.or_(search_clause)
            count_query = count_query.or_(search_clause)

        response = await asyncio.to_thread(
            list_query.order(sort, desc=(order == "desc"))
            .range(offset, offset + limit - 1)
            .execute
        )
        count_response = await asyncio.to_thread(count_query.execute)

        posts = []
        for post in response.data or []:
            tags = await get_post_tags(supabase, post["id"])
            author = await get_post_author(supabase, post["author_id"])
            posts.append(normalize_post_response(post, tags, author))

        total = count_response.count or 0
        total_pages = (total + limit - 1) // limit if total > 0 else 1

        return {
            "data": posts,
            "pagination": {
                "total": total,
                "page": page,
                "limit": limit,
                "total_pages": total_pages,
                "has_next": page < total_pages,
                "has_prev": page > 1,
            },
        }
    except (PostgrestAPIError, StorageException) as e:
        logger.exception(f"Error listing admin posts: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch admin blog posts")


@router.get("/admin/posts/{post_id}")
async def get_admin_post(
    post_id: str,
    current_user: AuthenticatedUser = Depends(require_admin),
):
    """Get a single post for admin edit UI."""
    try:
        supabase = get_admin_supabase_client()
        response = await asyncio.to_thread(
            supabase.table("blog_posts")
            .select(_BLOG_POST_COLS)
            .eq("id", post_id)
            .is_("deleted_at", "null")
            .single()
            .execute
        )

        post = response.data
        if not post:
            raise HTTPException(status_code=404, detail="Post not found")

        ensure_user_can_access_post(post, current_user)

        tags = await get_post_tags(supabase, post["id"])
        author = await get_post_author(supabase, post["author_id"])
        return {"success": True, "data": normalize_post_response(post, tags, author)}
    except HTTPException:
        raise
    except (PostgrestAPIError, StorageException) as e:
        logger.exception(f"Error fetching admin post {post_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch blog post")


@router.put("/admin/posts/{post_id}")
async def update_post(
    post_id: str,
    post: BlogPostUpdate,
    current_user: AuthenticatedUser = Depends(require_admin),
):
    """Update an existing blog post."""
    try:
        supabase = get_admin_supabase_client()
        existing_response = await asyncio.to_thread(
            supabase.table("blog_posts")
            .select(_BLOG_POST_COLS)
            .eq("id", post_id)
            .is_("deleted_at", "null")
            .single()
            .execute
        )
        existing_post = existing_response.data
        if not existing_post:
            raise HTTPException(status_code=404, detail="Post not found")

        ensure_user_can_access_post(existing_post, current_user)

        update_data: dict[str, Any] = {}
        if post.title is not None:
            update_data["title"] = post.title
        if post.slug is not None:
            update_data["slug"] = await asyncio.to_thread(
                ensure_unique_slug,
                supabase,
                generate_slug(post.slug),
                exclude_post_id=post_id,
            )
        if post.excerpt is not None:
            update_data["excerpt"] = post.excerpt
        if post.content is not None:
            update_data["content"] = post.content
            update_data["read_time"] = calculate_read_time(post.content)
        if post.featured_image is not None:
            update_data["featured_image"] = post.featured_image
        if post.category is not None:
            update_data["category"] = post.category
        if post.ai_summary is not None:
            update_data["ai_summary"] = post.ai_summary
        if post.status is not None:
            update_data["status"] = post.status
            if (
                post.status == "published"
                and existing_post.get("status") != "published"
                and post.published_at is None
            ):
                update_data["published_at"] = datetime.now(UTC).isoformat()
        if post.published_at is not None:
            update_data["published_at"] = post.published_at.isoformat()

        if update_data:
            update_data["updated_at"] = datetime.now(UTC).isoformat()
            await asyncio.to_thread(
                supabase.table("blog_posts")
                .update(update_data)
                .eq("id", post_id)
                .execute
            )

        if post.tags is not None:
            await asyncio.to_thread(
                supabase.table("blog_tags").delete().eq("post_id", post_id).execute
            )
            if post.tags:
                tags_data = [{"post_id": post_id, "tag": tag} for tag in post.tags]
                await asyncio.to_thread(
                    supabase.table("blog_tags").insert(tags_data).execute
                )

        updated_response = await asyncio.to_thread(
            supabase.table("blog_posts")
            .select(_BLOG_POST_COLS)
            .eq("id", post_id)
            .single()
            .execute
        )
        updated_post = updated_response.data
        tags = await get_post_tags(supabase, post_id)
        author = await get_post_author(supabase, updated_post["author_id"])

        return {
            "success": True,
            "data": normalize_post_response(updated_post, tags, author),
        }
    except HTTPException:
        raise
    except (PostgrestAPIError, StorageException) as e:
        logger.exception(f"Error updating post {post_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to update blog post")


@router.delete("/admin/posts/{post_id}")
async def delete_post(
    post_id: str,
    current_user: AuthenticatedUser = Depends(require_admin),
):
    """Soft-delete a blog post."""
    try:
        supabase = get_admin_supabase_client()
        response = await asyncio.to_thread(
            supabase.table("blog_posts")
            .select("id, author_id")
            .eq("id", post_id)
            .is_("deleted_at", "null")
            .single()
            .execute
        )
        post = response.data
        if not post:
            raise HTTPException(status_code=404, detail="Post not found")

        ensure_user_can_access_post(post, current_user)

        now = datetime.now(UTC).isoformat()
        await asyncio.to_thread(
            supabase.table("blog_posts")
            .update({"deleted_at": now, "updated_at": now})
            .eq("id", post_id)
            .execute
        )

        return {"success": True, "deleted_id": post_id}
    except HTTPException:
        raise
    except (PostgrestAPIError, StorageException) as e:
        logger.exception(f"Error deleting post {post_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to delete blog post")


@router.get("/admin/stats", response_model=BlogStatsResponse)
async def get_admin_blog_stats(
    current_user: AuthenticatedUser = Depends(require_admin),
):
    """Get blog statistics for admin UI."""
    try:
        supabase = get_admin_supabase_client()
        query = (
            supabase.table("blog_posts")
            .select("status, views, likes_count, read_time")
            .is_("deleted_at", "null")
        )

        if not current_user.is_admin():
            query = query.eq("author_id", current_user.id)

        response = await asyncio.to_thread(query.execute)
        rows = response.data or []

        total_posts = len(rows)
        published = sum(1 for row in rows if row.get("status") == "published")
        drafts = sum(1 for row in rows if row.get("status") == "draft")
        scheduled = sum(1 for row in rows if row.get("status") == "scheduled")
        total_views = sum((row.get("views", 0) or 0) for row in rows)
        total_likes = sum((row.get("likes_count", 0) or 0) for row in rows)
        read_times = [
            row.get("read_time", 0) or 0 for row in rows if row.get("read_time")
        ]
        avg_read_time = sum(read_times) / len(read_times) if len(read_times) > 0 else 0

        return BlogStatsResponse(
            total_posts=total_posts,
            published=published,
            drafts=drafts,
            scheduled=scheduled,
            total_views=total_views,
            total_likes=total_likes,
            avg_read_time=avg_read_time,
        )
    except (PostgrestAPIError, StorageException) as e:
        logger.exception(f"Error fetching blog stats: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch blog stats")
