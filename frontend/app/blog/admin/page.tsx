"use client";

import React, { useState, useEffect } from "react";
import { BlogPostCard } from "@/components/blog/blog-post-card";
import { formatNumber } from "@/lib/format-stats";
import { SkeletonCard } from "@/components/ui/skeletons";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { PageContainer, Header, VariantButton, SearchInput, EmptyState } from "@/lib/styles/components";
import {
  Plus,
  Filter,
  Settings,
  MoreVertical,
  Trash2,
  FileText,
  Grid3x3,
  List,
  Download,
} from "lucide-react";
import type { BlogPost } from "@/types/blog";
import {
  deleteAdminPost,
  fetchAllAdminPosts,
  fetchAdminStats,
  type BlogStats,
} from "@/lib/blog/admin-api";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { logger } from "@/lib/logger";

export default function AdminBlogPage(): React.JSX.Element {
  const router = useRouter();
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [filteredPosts, setFilteredPosts] = useState<BlogPost[]>([]);
  const [stats, setStats] = useState<BlogStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  useEffect(() => {
    const loadBlogAdminData = async (): Promise<void> => {
      try {
        setLoading(true);
        const [allPosts, statsResponse] = await Promise.all([
          fetchAllAdminPosts(),
          fetchAdminStats(),
        ]);

        setPosts(allPosts);
        setFilteredPosts(allPosts);
        setStats(statsResponse);
      } catch (error) {
        logger.error("Error fetching blog admin data: ", error);
        toast.error("Failed to load posts", {
          description:
            error instanceof Error
              ? error.message
              : "An unexpected error occurred.",
        });
      } finally {
        setLoading(false);
      }
    };

    loadBlogAdminData();
  }, []);

  useEffect(() => {
    let filtered = posts;

    // Filter by search query
    if (searchQuery) {
      filtered = filtered.filter(
        (post) =>
          post.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          post.excerpt.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    // Filter by status
    if (statusFilter !== "all") {
      filtered = filtered.filter((post) => post.status === statusFilter);
    }

    setFilteredPosts(filtered);
  }, [searchQuery, statusFilter, posts]);

  const handleEdit = (id: string): void => {
    router.push(`/blog/admin/${id}`);
  };

  const handleDelete = async (id: string): Promise<void> => {
    try {
      // Confirm deletion
      const confirmed = window.confirm(
        "Are you sure you want to delete this post? This action cannot be undone."
      );

      if (!confirmed) {
        return;
      }

      await deleteAdminPost(id);
      setPosts((current) => current.filter((post) => post.id !== id));
      setFilteredPosts((current) => current.filter((post) => post.id !== id));

      try {
        const refreshedStats = await fetchAdminStats();
        setStats(refreshedStats);
      } catch (refreshError) {
        logger.warn("Failed to refresh stats after delete", refreshError);
      }

      toast.success("Post deleted successfully", {
        description: "The post has been permanently removed.",
      });
    } catch (error) {
      logger.error("Error deleting post: ", error);
      toast.error("Failed to delete post", {
        description: error instanceof Error ? error.message : "An unexpected error occurred. Please try again.",
      });
    }
  };

  return (
    <PageContainer width="standard" className="py-8 lg:py-12">
      {/* Header */}
      <div className="mb-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 mb-6">
          <Header
            title="Blog posts"
            description="Write, edit and publish posts, and see how they are read."
            size="3xl"
          />
          <div className="flex flex-wrap gap-3">
            <VariantButton intent="secondary" icon={Settings}>
              Settings
            </VariantButton>
            <VariantButton intent="primary"
              icon={Plus}
              onClick={() => router.push("/blog/admin/new")}
            >
              New post
            </VariantButton>
          </div>
        </div>
      </div>

      {/* Stats Section */}
      <div className="mb-8">
        {loading ? (
          <div className="h-[178px] animate-pulse rounded-lg bg-muted lg:h-[89px]" />
        ) : stats ? (
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
            {[
              { label: "Published posts", value: formatNumber(stats.published), detail: `${formatNumber(stats.total_posts)} in total` },
              { label: "Total views", value: formatNumber(stats.total_views) },
              { label: "Total likes", value: formatNumber(stats.total_likes) },
              { label: "Average read time", value: `${Math.round(stats.avg_read_time)} min` },
            ].map((item) => (
              <div key={item.label} className="flex flex-col gap-1 bg-card px-5 py-4">
                <dt className="text-[13px] text-ink-soft">{item.label}</dt>
                <dd className="text-2xl font-medium tabular-nums text-foreground">{item.value}</dd>
                {item.detail && <dd className="text-[13px] text-ink-muted">{item.detail}</dd>}
              </div>
            ))}
          </dl>
        ) : null}
      </div>

      {/* Filters & Search */}
      <div className="mb-8">
        <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-center justify-between">
          {/* Search */}
          <div className="w-full lg:max-w-md">
            <SearchInput
              type="search"
              placeholder="Search posts"
              size="md"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap gap-3 items-center w-full lg:w-auto">
            {/* Status Filter */}
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[180px] h-11">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="published">Published</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="scheduled">Scheduled</SelectItem>
              </SelectContent>
            </Select>

            {/* View Toggle */}
            <div className="flex items-center gap-1 border rounded-lg p-1">
              <VariantButton intent="icon"
                icon={Grid3x3}
                onClick={() => setViewMode("grid")}
                aria-label="Grid view"
                variant={viewMode === "grid" ? "default" : "muted"}
                size="sm"
              />
              <VariantButton intent="icon"
                icon={List}
                onClick={() => setViewMode("list")}
                aria-label="List view"
                variant={viewMode === "list" ? "default" : "muted"}
                size="sm"
              />
            </div>

            {/* Bulk Actions */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <VariantButton intent="secondary" className="gap-2 h-11">
                  <MoreVertical className="size-4" />
                  Actions
                </VariantButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem>
                  <Download className="mr-2 size-4" />
                  Export Posts
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive">
                  <Trash2 className="mr-2 size-4" />
                  Delete Selected
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Results count */}
        <div className="flex items-center gap-2 mt-4">
          <Filter className="size-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">
            {filteredPosts.length} post{filteredPosts.length !== 1 ? "s" : ""}{" "}
            found
          </span>
        </div>
      </div>

      {/* Posts Grid */}
      <div>
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
            {[...Array(6)].map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : filteredPosts.length > 0 ? (
          <div
            className={cn(
              "grid gap-8",
              viewMode === "grid"
                ? "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
                : "grid-cols-1 max-w-4xl mx-auto"
            )}
          >
            {filteredPosts.map((post) => (
              <BlogPostCard
                key={post.id}
                post={post}
                showActions={true}
                headingLevel="h2"
                onEdit={handleEdit}
                onDelete={handleDelete}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={FileText}
            title="No posts found"
            description="Change the search or the status filter."
            secondaryAction={{
              label: "Clear filters",
              onClick: () => {
                setSearchQuery("");
                setStatusFilter("all");
              },
            }}
          />
        )}
      </div>
    </PageContainer>
  );
}
