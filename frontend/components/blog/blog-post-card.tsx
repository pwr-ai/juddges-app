"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Badge } from "@/lib/styles/components";
import { StatusBadge, EditorialCard } from "@/components/editorial";
import { cn } from "@/lib/utils";
import {
	Calendar,
	Clock,
	Eye,
	Heart,
	Edit,
	Trash2,
} from "lucide-react";
import type { BlogPost } from "@/types/blog";

interface BlogPostCardProps {
	post: BlogPost;
	showActions?: boolean;
	onEdit?: (id: string) => void;
	onDelete?: (id: string) => void;
	/** Title heading level; use h2 when the card sits directly under the page h1. */
	headingLevel?: "h2" | "h3";
}

function formatDate(dateString: string | undefined): string {
	if (!dateString) return "No date";
	try {
		const date = new Date(dateString);
		return new Intl.DateTimeFormat("en-US", {
			year: "numeric",
			month: "short",
			day: "numeric",
		}).format(date);
	} catch {
		return "Invalid date";
	}
}

export function BlogPostCard({
	post,
	showActions = false,
	onEdit,
	onDelete,
	headingLevel: Heading = "h3",
}: BlogPostCardProps): React.JSX.Element {
	const router = useRouter();
	const postUrl = `/blog/${post.slug}`;
	const [imageError, setImageError] = useState(false);
	const [imageLoading, setImageLoading] = useState(true);

	// Check if image URL is valid (not a placeholder and no error occurred)
	const isValidImage = post.featured_image &&
		!post.featured_image.startsWith("/api/placeholder") &&
		!imageError;

	return (
		<EditorialCard
			flat
			clickable
			className={cn(
				"group relative overflow-hidden",
				"flex flex-col h-full",
				"p-0 transition-colors hover:border-input"
			)}
			onClick={() => router.push(postUrl)}
		>
			{/* Image Container - No text overlay */}
			<Link href={postUrl} className="relative block aspect-[16/9] overflow-hidden border-b border-border bg-muted">
				{isValidImage && post.featured_image ? (
					<>
						{imageLoading && (
							<div className="absolute inset-0 bg-muted" />
						)}
						<Image
							src={post.featured_image}
							alt={post.title}
							fill
							className={cn(
								"object-cover transition-opacity duration-300",
								imageLoading && "opacity-0"
							)}
							sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
							onError={() => {
								setImageError(true);
								setImageLoading(false);
							}}
							onLoad={() => setImageLoading(false)}
							unoptimized={!post.featured_image.includes("images.unsplash.com")}
						/>
					</>
				) : (
					<div className="size-full bg-muted" />
				)}

				{/* Status Badge - Floating */}
				<div className="absolute top-3 right-3">
					<StatusBadge status={post.status} />
				</div>

				{/* Admin Action Buttons - Appear on hover */}
				{showActions && (
					<div className="absolute left-3 top-3 flex gap-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
						{onEdit && (
							<button
								onClick={(e) => {
									e.preventDefault();
									e.stopPropagation();
									onEdit(post.id);
								}}
								aria-label="Edit post"
								className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-card text-ink-soft transition-[background-color,color,transform] duration-150 hover:bg-muted hover:text-foreground active:scale-[0.97] active:bg-muted"
							>
								<Edit className="size-4" aria-hidden />
							</button>
						)}
						{onDelete && (
							<button
								onClick={(e) => {
									e.preventDefault();
									e.stopPropagation();
									onDelete(post.id);
								}}
								aria-label="Delete post"
								className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-card text-ink-soft transition-[background-color,color,transform] duration-150 hover:bg-muted hover:text-destructive active:scale-[0.97] active:bg-muted"
							>
								<Trash2 className="size-4" aria-hidden />
							</button>
						)}
					</div>
				)}
			</Link>

			{/* Content Section */}
			<div className="flex flex-1 flex-col p-5">
				{/* Category & Tags */}
				<div className="flex flex-wrap gap-2 mb-3">
					<Badge
						variant="outline"
						className="rounded-sm border-transparent bg-selection px-1.5 py-0.5 text-xs font-medium text-primary"
					>
						{post.category}
					</Badge>
					{post.tags.slice(0, 2).map((tag, index) => (
						<Badge
							key={index}
							variant="outline"
							className="rounded-sm border-transparent bg-muted px-1.5 py-0.5 text-xs text-ink-soft"
						>
							{tag}
						</Badge>
					))}
					{post.tags.length > 2 && (
						<Badge
							variant="outline"
							className="rounded-sm border-transparent bg-muted px-1.5 py-0.5 text-xs tabular-nums text-ink-soft"
						>
							+{post.tags.length - 2}
						</Badge>
					)}
				</div>

				{/* Title */}
				<Link href={postUrl}>
					<Heading
						className={cn(
							"mb-2 line-clamp-2 text-base font-medium leading-6 text-foreground"
						)}
					>
						{post.title}
					</Heading>
				</Link>

				{/* Excerpt */}
				<p className="mb-4 line-clamp-2 flex-1 text-sm leading-6 text-ink-soft">
					{post.excerpt}
				</p>

				{/* AI Summary - if available */}
				{post.ai_summary && (
					<div className="mb-4 rounded-md bg-muted px-3 py-2">
						<p className="mb-1 text-xs font-medium text-foreground">
							Summary
						</p>
						<p className="line-clamp-2 text-xs leading-5 text-ink-soft">
							{post.ai_summary}
						</p>
					</div>
				)}

				{/* Meta Footer */}
				<div className="flex items-center justify-between gap-3 border-t border-border pt-3 text-[13px] tabular-nums text-ink-muted">
					<div className="flex items-center gap-4">
						<span className="flex items-center gap-1">
							<Calendar className="size-4" aria-hidden />
							{formatDate(post.published_at || post.created_at)}
						</span>
						{post.read_time && (
							<span className="flex items-center gap-1">
								<Clock className="size-4" aria-hidden />
								{post.read_time} min
							</span>
						)}
					</div>
					{post.author && (
						<span className="max-w-32 truncate text-ink-soft">
							{post.author.name}
						</span>
					)}
				</div>

				{/* Engagement Stats */}
				{(post.views !== undefined || post.likes !== undefined) && (
					<div className="mt-3 flex items-center gap-4 border-t border-border pt-3 text-[13px] tabular-nums text-ink-muted">
						{post.views !== undefined && (
							<span className="flex items-center gap-1">
								<Eye className="size-4" aria-hidden />
								{post.views.toLocaleString()}
							</span>
						)}
						{post.likes !== undefined && (
							<span className="flex items-center gap-1">
								<Heart className="size-4" aria-hidden />
								{post.likes}
							</span>
						)}
					</div>
				)}
			</div>

		</EditorialCard>
	);
}
