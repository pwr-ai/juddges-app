"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { BlogPostCard } from "@/components/blog/blog-post-card";
import { toast } from "sonner";
import { BookOpen, Grid3x3, List } from "lucide-react";
import type { BlogCategory, BlogPost } from "@/types/blog";
import { cn } from "@/lib/utils";
import { SearchInput, EmptyState } from "@/lib/styles/components";
import { EditorialButton, EditorialCardSkeleton } from "@/components/editorial";
import { ContentPage, PageHeader } from "@/components/landing/content-page";
import { logger } from "@/lib/logger";

interface BlogPagination {
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

interface BlogPostPayload extends BlogPost {
  likes_count?: number;
}

interface BlogPostsResponse {
  data: BlogPostPayload[];
  pagination: BlogPagination;
}

interface BlogCategoriesResponse {
  data: BlogCategory[];
}

const PAGE_SIZE = 6;

function normalizePosts(posts: BlogPostPayload[]): BlogPost[] {
  return posts.map(({ likes_count, ...post }) => ({
    ...post,
    likes: post.likes ?? likes_count,
  }));
}

async function responseError(response: Response): Promise<Error> {
  try {
    const body = (await response.json()) as { detail?: string; error?: string };
    return new Error(body.detail || body.error || `Request failed (${response.status})`);
  } catch {
    return new Error(`Request failed (${response.status})`);
  }
}

function postsUrl(page: number, category: string, search: string): string {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(PAGE_SIZE),
    sort: "published_at",
    order: "desc",
  });
  if (category !== "all") params.set("category", category);
  if (search.trim()) params.set("search", search.trim());
  return `/api/blog/posts?${params.toString()}`;
}

async function fetchPosts(
  page: number,
  category: string,
  search: string,
  signal?: AbortSignal,
): Promise<BlogPostsResponse> {
  const response = await fetch(postsUrl(page, category, search), {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) throw await responseError(response);
  return (await response.json()) as BlogPostsResponse;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export default function BlogPage(): React.JSX.Element {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [pagination, setPagination] = useState<BlogPagination | null>(null);
  const [postsLoading, setPostsLoading] = useState(true);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [postsError, setPostsError] = useState<string | null>(null);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [postsRetryKey, setPostsRetryKey] = useState(0);
  const [categoriesRetryKey, setCategoriesRetryKey] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [committedSearch, setCommittedSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const filterGeneration = useRef(0);
  const loadMoreController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    const loadCategories = async (): Promise<void> => {
      try {
        setCategoriesLoading(true);
        setCategoriesError(null);
        const response = await fetch("/api/blog/categories", {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) throw await responseError(response);
        const body = (await response.json()) as BlogCategoriesResponse;
        setCategories(body.data);
      } catch (error) {
        if (isAbortError(error)) return;
        logger.error("Error fetching blog categories", error);
        setCategoriesError(error instanceof Error ? error.message : "Failed to load blog categories");
      } finally {
        if (!controller.signal.aborted) setCategoriesLoading(false);
      }
    };

    void loadCategories();
    return () => controller.abort();
  }, [categoriesRetryKey]);

  useEffect(() => {
    const pendingLoadMore = loadMoreController.current;
    pendingLoadMore?.abort();
    if (loadMoreController.current === pendingLoadMore) {
      // loadingMore is reset by loadMore's own finally once the aborted request settles.
      loadMoreController.current = null;
    }

    const debounce = setTimeout(() => {
      setCommittedSearch(searchQuery.trim());
    }, 300);
    return () => clearTimeout(debounce);
  }, [searchQuery]);

  useEffect(() => {
    const controller = new AbortController();
    filterGeneration.current += 1;
    loadMoreController.current?.abort();
    loadMoreController.current = null;

    const loadFirstPage = async (): Promise<void> => {
      try {
        setPostsLoading(true);
        setPostsError(null);
        setLoadMoreError(null);
        const body = await fetchPosts(
          1,
          selectedCategory,
          committedSearch,
          controller.signal,
        );
        setPosts(normalizePosts(body.data));
        setPagination(body.pagination);
      } catch (error) {
        if (isAbortError(error)) return;
        logger.error("Error fetching blog posts", error);
        const message = error instanceof Error ? error.message : "Failed to load blog posts";
        setPostsError(message);
        toast.error("Failed to load blog posts", { description: message });
      } finally {
        if (!controller.signal.aborted) setPostsLoading(false);
      }
    };

    void loadFirstPage();
    return () => {
      controller.abort();
      const pendingLoadMore = loadMoreController.current;
      pendingLoadMore?.abort();
      if (loadMoreController.current === pendingLoadMore) {
        loadMoreController.current = null;
      }
    };
  }, [committedSearch, postsRetryKey, selectedCategory]);

  const loadMore = useCallback(async (): Promise<void> => {
    if (!pagination?.has_next || loadingMore) return;

    const controller = new AbortController();
    const requestGeneration = filterGeneration.current;
    loadMoreController.current = controller;

    try {
      setLoadingMore(true);
      setLoadMoreError(null);
      const body = await fetchPosts(
        pagination.page + 1,
        selectedCategory,
        committedSearch,
        controller.signal,
      );
      if (
        controller.signal.aborted ||
        requestGeneration !== filterGeneration.current
      ) {
        return;
      }
      const nextPosts = normalizePosts(body.data);
      setPosts((current) => {
        const unique = new Map(current.map((post) => [post.id, post]));
        for (const post of nextPosts) unique.set(post.id, post);
        return Array.from(unique.values());
      });
      setPagination(body.pagination);
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) return;
      logger.error("Error loading more blog posts", error);
      const message = error instanceof Error ? error.message : "Failed to load more blog posts";
      setLoadMoreError(message);
      toast.error("Failed to load more blog posts", { description: message });
    } finally {
      if (loadMoreController.current === controller) {
        loadMoreController.current = null;
        setLoadingMore(false);
      } else if (controller.signal.aborted) {
        // Safe only because loadMore's `!loadingMore` guard blocks a second concurrent request.
        // Superseded by a filter change: the effects clear the controller and
        // abort, so the request resets loadingMore itself when it settles.
        setLoadingMore(false);
      }
    }
  }, [committedSearch, loadingMore, pagination, selectedCategory]);

  const loading = postsLoading;
  const error = postsError;
  const searchPending = searchQuery.trim() !== committedSearch;
  const total = pagination?.total ?? posts.length;

  return (
    <ContentPage width="wide">
      <PageHeader
        eyebrow="Wrocław University of Science and Technology"
        title="Research blog"
        description="Research findings, tutorials and project notes from the JuDDGES team."
      />

      <div className="flex flex-col gap-4">
        <SearchInput
          type="search"
          placeholder="Search posts"
          size="lg"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full"
        />

        <div className="flex flex-col gap-3">
          {categoriesLoading && (
            <span className="sr-only">Loading blog categories…</span>
          )}
          {categoriesError && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted px-4 py-2 text-sm text-ink-soft"
            >
              <span>Categories are temporarily unavailable. Showing all posts.</span>
              <EditorialButton
                variant="secondary"
                size="sm"
                onClick={() => setCategoriesRetryKey((current) => current + 1)}
              >
                Retry categories
              </EditorialButton>
            </div>
          )}
          <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
            {[{ value: "all", label: "All posts" }, ...categories.map((c) => ({ value: c.name, label: c.name }))].map(
              (option) => {
                const active = selectedCategory === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedCategory(option.value)}
                    className={cn(
                      "inline-flex h-8 items-center rounded-md border px-3 text-sm transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                      active
                        ? "border-transparent bg-selection font-medium text-primary"
                        : "border-border bg-card text-ink-soft hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {option.label}
                  </button>
                );
              },
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex min-h-9 items-center justify-between gap-4 border-b border-border pb-3">
          <span className="text-sm tabular-nums text-ink-muted">
            {total} post{total !== 1 ? "s" : ""}
          </span>
          <div className="flex items-center gap-0.5 rounded-md bg-muted p-0.5" role="group" aria-label="Layout">
            {([
              { mode: "grid", icon: Grid3x3, label: "Grid view" },
              { mode: "list", icon: List, label: "List view" },
            ] as const).map(({ mode, icon: Icon, label }) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                aria-label={label}
                aria-pressed={viewMode === mode}
                className={cn(
                  "inline-flex size-8 items-center justify-center rounded-sm transition-[color,background-color,transform] duration-150 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  viewMode === mode
                    ? "bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                    : "text-ink-muted hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] gap-4">
            <span className="sr-only">Loading blog posts…</span>
            {[...Array(6)].map((_, i) => (
              <EditorialCardSkeleton key={i} minHeight="360px" lines={4} />
            ))}
          </div>
        ) : error ? (
          <div role="alert" className="flex flex-col items-center gap-2 rounded-lg border border-border bg-card px-6 py-12 text-center">
            <h2 className="text-lg font-medium text-foreground">Unable to load blog posts</h2>
            <p className="text-sm text-ink-soft">{error}</p>
            <EditorialButton
              variant="secondary"
              className="mt-3"
              onClick={() => setPostsRetryKey((current) => current + 1)}
            >
              Try again
            </EditorialButton>
          </div>
        ) : posts.length > 0 ? (
          <div
            className={cn(
              "grid gap-4",
              viewMode === "grid"
                ? "grid-cols-[repeat(auto-fill,minmax(20rem,1fr))]"
                : "max-w-3xl grid-cols-1"
            )}
          >
            {posts.map((post) => (
              <BlogPostCard key={post.id} post={post} headingLevel="h2" />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={BookOpen}
            title="No posts found"
            titleAs="h2"
            description={
              searchQuery || selectedCategory !== "all"
                ? "Change the search or the category to see more."
                : "No posts have been published yet."
            }
            secondaryAction={
              searchQuery || selectedCategory !== "all"
                ? {
                    label: "Clear filters",
                    onClick: () => {
                      setSearchQuery("");
                      setSelectedCategory("all");
                    },
                  }
                : undefined
            }
          />
        )}

        {posts.length > 0 && !loading && !searchPending && pagination?.has_next && (
          <div className="mt-4 flex flex-col items-center gap-3">
            {loadMoreError && (
              <p role="alert" className="text-sm text-destructive">
                {loadMoreError}
              </p>
            )}
            <EditorialButton
              variant="secondary"
              loading={loadingMore}
              onClick={() => void loadMore()}
              className="min-w-44"
            >
              {loadingMore ? "Loading…" : "Load more posts"}
            </EditorialButton>
          </div>
        )}
      </div>
    </ContentPage>
  );
}
