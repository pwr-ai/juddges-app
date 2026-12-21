"use client";

import { FC, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/editorial";
import { PublicationWithResources, PublicationStatus } from "@/types/publication";
import {
	FileText,
	Code,
	ExternalLink,
	ChevronDown,
	ChevronUp,
	Calendar,
	Users,
	BookOpen,
	Pencil,
	Database,
	Briefcase,
	Link2
} from "lucide-react";
import { cn } from "@/lib/utils";

interface PublicationCardProps {
	publication: PublicationWithResources;
	currentUserId?: string;
}

const statusLabelConfig: Record<PublicationStatus, string> = {
  [PublicationStatus.PUBLISHED]: "Published",
  [PublicationStatus.ACCEPTED]: "Accepted",
  [PublicationStatus.UNDER_REVIEW]: "Under Review",
  [PublicationStatus.PREPRINT]: "Preprint",
};

export const PublicationCard: FC<PublicationCardProps> = ({ publication, currentUserId }) => {
	const [isExpanded, setIsExpanded] = useState(false);

	// Check if current user can edit (owner or system publication with null userId)
	const canEdit = currentUserId && (!publication.userId || publication.userId === currentUserId);

	const formatAuthors = (): string => {
		return publication.authors.map(a => a.name).join(", ");
	};

	const formatDate = (): string => {
		const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
		if (publication.month) {
			return `${monthNames[publication.month - 1]} ${publication.year}`;
		}
		return publication.year.toString();
	};

	return (
		<Card className="group rounded-lg border border-border bg-card transition-colors hover:border-input">
			<CardHeader className="space-y-3">
				{/* Status */}
				<div className="flex items-center gap-2 flex-wrap">
					<StatusBadge
						status={publication.status}
						label={statusLabelConfig[publication.status] ?? publication.status}
					/>
					{publication.manuscriptNumber && (
						<Badge variant="outline" className="rounded-sm border-border font-mono text-xs text-ink-soft">
							{publication.manuscriptNumber}
						</Badge>
					)}
					{canEdit && (
						<Link
							href={`/publications/admin/${publication.id}`}
							className="ml-auto inline-flex size-8 items-center justify-center rounded-md text-ink-muted transition-[background-color,color,transform] duration-150 hover:bg-muted hover:text-foreground active:scale-[0.97] active:bg-muted"
							title="Edit publication"
						>
							<Pencil className="size-4" aria-hidden />
						</Link>
					)}
				</div>

				{/* Title */}
				<h3 className="text-base font-medium leading-6 text-foreground">
					{publication.title}
				</h3>

				{/* Authors */}
				<div className="flex items-start gap-2 text-sm text-ink-soft">
					<Users className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
					<span>{formatAuthors()}</span>
				</div>

				{/* Venue and Date */}
				<div className="flex flex-col gap-2 text-sm">
					<div className="flex items-start gap-2 text-ink-soft">
						<BookOpen className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
						<span className="text-foreground">{publication.venue}</span>
					</div>
					<div className="flex items-center gap-2 text-sm tabular-nums text-ink-soft">
						<Calendar className="size-4 shrink-0 text-ink-muted" aria-hidden />
						<span>{formatDate()}</span>
						{publication.acceptanceDate && (
							<span className="text-ink-muted">
								(Accepted: {new Date(publication.acceptanceDate).toLocaleDateString()})
							</span>
						)}
					</div>
				</div>
			</CardHeader>

			<CardContent className="space-y-4">
				{/* Abstract */}
				<div>
					<p className={cn(
						"text-sm text-ink-soft leading-relaxed",
						!isExpanded && "line-clamp-3"
					)}>
						{publication.abstract}
					</p>
					<button
						onClick={() => setIsExpanded(!isExpanded)}
						className="mt-1 -ml-2 inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm text-ink-soft transition-[background-color,color,transform] duration-150 hover:bg-muted hover:text-foreground active:scale-[0.97] active:bg-muted"
					>
						{isExpanded ? <ChevronUp className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
						{isExpanded ? "Show less" : "Read more"}
					</button>
				</div>

				{/* Tags */}
				{publication.tags && publication.tags.length > 0 && (
					<div className="flex flex-wrap gap-1.5">
						{publication.tags.map((tag, index) => (
							<Badge key={index} variant="secondary" className="rounded-sm border-transparent bg-muted text-xs text-ink-soft">
								{tag}
							</Badge>
						))}
					</div>
				)}

				{/* Research Resources */}
				{((publication.schemas && publication.schemas.length > 0) ||
					(publication.collections && publication.collections.length > 0) ||
					(publication.extractionJobs || (publication as any).extraction_jobs)?.length > 0) && (
					<div className="border-t border-border pt-3">
						<div className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-ink-soft">
							<Link2 className="size-4 text-ink-muted" aria-hidden />
							Research Resources
						</div>
						<div className="flex flex-wrap gap-2">
							{/* Schemas */}
							{publication.schemas?.map((schema: any) => {
								const schemaId = schema.schemaId || schema.schema_id;
								const schemaName = schema.schemaName || schema.schema_name;
								if (!schemaId) return null;
								return (
									<Link
										key={schemaId}
										href={`/schemas/${schemaId}`}
										className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.97] active:bg-muted"
										title={schema.description || "Extraction Schema"}
									>
										<FileText className="size-4 text-ink-muted" aria-hidden />
										{schemaName || "Schema"}
									</Link>
								);
							})}
							{/* Collections */}
							{publication.collections?.map((collection: any) => {
								const collectionId = collection.collectionId || collection.collection_id;
								const collectionName = collection.collectionName || collection.collection_name;
								if (!collectionId) return null;
								return (
									<Link
										key={collectionId}
										href={`/collections/${collectionId}`}
										className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.97] active:bg-muted"
										title={collection.description || "Document Collection"}
									>
										<Database className="size-4 text-ink-muted" aria-hidden />
										{collectionName || "Collection"}
									</Link>
								);
							})}
							{/* Extraction Jobs */}
							{(publication.extractionJobs || (publication as any).extraction_jobs)?.map((job: any) => {
								const jobId = job.jobId || job.job_id;
								const jobStatus = job.jobStatus || job.job_status;
								if (!jobId) return null;
								return (
									<Link
										key={jobId}
										href={`/extractions/${jobId}`}
										className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.97] active:bg-muted"
										title={job.description || `Extraction Job (${jobStatus || "unknown"})`}
									>
										<Briefcase className="size-4 text-ink-muted" aria-hidden />
										{jobStatus ? `Job (${jobStatus})` : "Extraction Job"}
									</Link>
								);
							})}
						</div>
					</div>
				)}
			</CardContent>

			{/* Links */}
			{Object.keys(publication.links).length > 0 && (
				<CardFooter className="flex flex-wrap gap-2 pt-0">
					{publication.links.pdf && (
						<Button
							size="sm"
							className=""
							onClick={() => window.open(publication.links.pdf, '_blank', 'noopener,noreferrer')}
						>
							<FileText className="size-4" />
							PDF
						</Button>
					)}
					{publication.links.arxiv && (
						<Button
							size="sm"
							variant="outline"
							className=""
							onClick={() => window.open(publication.links.arxiv, '_blank', 'noopener,noreferrer')}
						>
							<ExternalLink className="size-4" />
							arXiv
						</Button>
					)}
					{publication.links.code && (
						<Button
							size="sm"
							variant="outline"
							className=""
							onClick={() => window.open(publication.links.code, '_blank', 'noopener,noreferrer')}
						>
							<Code className="size-4" />
							Code
						</Button>
					)}
					{publication.links.doi && (
						<Button
							size="sm"
							variant="outline"
							className=""
							onClick={() => window.open(
								publication.links.doi?.startsWith('http') ? publication.links.doi : `https://doi.org/${publication.links.doi}`,
								'_blank',
								'noopener,noreferrer'
							)}
						>
							<ExternalLink className="size-4" />
							DOI
						</Button>
					)}
					{publication.links.website && (
						<Button
							size="sm"
							variant="outline"
							className=""
							onClick={() => window.open(publication.links.website, '_blank', 'noopener,noreferrer')}
						>
							<ExternalLink className="size-4" />
							Website
						</Button>
					)}
					{publication.links.video && (
						<Button
							size="sm"
							variant="outline"
							className=""
							onClick={() => window.open(publication.links.video, '_blank', 'noopener,noreferrer')}
						>
							<ExternalLink className="size-4" />
							Video
						</Button>
					)}
				</CardFooter>
			)}
		</Card>
	);
};
