"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Plus, Pencil, Trash2, Loader2, BookOpen, ArrowLeft } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Headline, StatusBadge } from "@/components/editorial";
import { PublicationWithResources, PublicationStatus } from "@/types/publication";
import { getPublications, deletePublication } from "@/lib/api/publications";

const statusLabelConfig: Record<PublicationStatus, string> = {
  [PublicationStatus.PUBLISHED]: "Published",
  [PublicationStatus.ACCEPTED]: "Accepted",
  [PublicationStatus.UNDER_REVIEW]: "Under review",
  [PublicationStatus.PREPRINT]: "Preprint",
};

export default function PublicationsAdminPage() {
  const { user } = useAuth();
  const [publications, setPublications] = useState<PublicationWithResources[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  // `loading` starts true; the effect fetches once a user is available.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const load = async () => {
      try {
        const data = await getPublications();
        if (cancelled) return;
        setPublications(data);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load publications");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleDelete = async (id: string) => {
    try {
      setDeleting(id);
      await deletePublication(id);
      setPublications(publications.filter((p) => p.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete publication");
    } finally {
      setDeleting(null);
    }
  };

  const canEdit = (publication: PublicationWithResources) => {
    // User can edit if they created it OR if userId is null (system publications)
    return !publication.userId || publication.userId === user?.id;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-ink-soft" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-page px-6 py-8 lg:px-8 lg:py-12">
      <div className="mb-8 flex items-center gap-4">
        <Button asChild variant="ghost" size="icon">
          <Link href="/publications" aria-label="Back to publications">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="flex-1">
          <Headline as="h1">Publications</Headline>
          <p className="text-sm text-ink-soft">
            Add and edit research publications.
          </p>
        </div>
        <Button asChild>
          <Link href="/publications/admin/new">
            <Plus className="h-4 w-4" /> New publication
          </Link>
        </Button>
      </div>

      {error && (
        <div role="alert" className="mb-6 rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
          <button onClick={() => setError(null)} className="float-right font-medium">
            &times;
          </button>
        </div>
      )}

      <Card className="border border-border bg-card shadow-none">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-[15px] font-medium text-foreground">
            <BookOpen className="h-4 w-4 text-ink-muted" />
            All publications ({publications.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {publications.length === 0 ? (
            <div className="text-center py-12">
              <BookOpen className="mx-auto mb-3 h-4 w-4 text-ink-muted" />
              <h3 className="mb-1 text-[15px] font-medium text-foreground">No publications yet</h3>
              <p className="text-sm text-ink-soft mb-4">
                Add the first one to list it on the publications page.
              </p>
              <Button asChild>
                <Link href="/publications/admin/new">
                  <Plus className="h-4 w-4" /> Add publication
                </Link>
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="border-b border-border hover:bg-transparent">
                  <TableHead className="text-xs text-ink-soft">Title</TableHead>
                  <TableHead className="text-xs text-ink-soft">Project</TableHead>
                  <TableHead className="text-xs text-ink-soft">Year</TableHead>
                  <TableHead className="text-xs text-ink-soft">Type</TableHead>
                  <TableHead className="text-xs text-ink-soft">Status</TableHead>
                  <TableHead className="text-xs text-ink-soft">Resources</TableHead>
                  <TableHead className="text-right text-xs text-ink-soft">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {publications.map((publication) => (
                  <TableRow key={publication.id} className="border-b border-border hover:bg-muted">
                    <TableCell className="font-medium text-foreground max-w-xs truncate">
                      {publication.title}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs border-border text-ink-soft">
                        {publication.project}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-ink-soft">{publication.year}</TableCell>
                    <TableCell className="capitalize text-sm text-foreground">{publication.type}</TableCell>
                    <TableCell>
                      <StatusBadge
                        status={publication.status}
                        label={statusLabelConfig[publication.status] ?? publication.status}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        {(publication.schemas?.length || 0) > 0 && (
                          <Badge variant="secondary" className="text-xs border border-border bg-muted text-ink-soft">
                            {publication.schemas?.length} schemas
                          </Badge>
                        )}
                        {(publication.collections?.length || 0) > 0 && (
                          <Badge variant="secondary" className="text-xs border border-border bg-muted text-ink-soft">
                            {publication.collections?.length} collections
                          </Badge>
                        )}
                        {(publication.extractionJobs?.length || 0) > 0 && (
                          <Badge variant="secondary" className="text-xs border border-border bg-muted text-ink-soft">
                            {publication.extractionJobs?.length} jobs
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        {canEdit(publication) ? (
                          <>
                            <Button asChild variant="ghost" size="icon">
                              <Link href={`/publications/admin/${publication.id}`} aria-label="Edit publication">
                                <Pencil className="h-4 w-4" />
                              </Link>
                            </Button>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  disabled={deleting === publication.id}
                                  aria-label="Delete publication"
                                  className="hover:bg-muted text-ink-soft hover:text-destructive"
                                >
                                  {deleting === publication.id ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-4 w-4" />
                                  )}
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent className="border border-border bg-card">
                                <AlertDialogHeader>
                                  <AlertDialogTitle className="text-lg font-medium text-foreground">Delete publication</AlertDialogTitle>
                                  <AlertDialogDescription className="text-ink-soft text-sm">
                                    Are you sure you want to delete &quot;{publication.title}&quot;?
                                    This action cannot be undone.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel className="border border-border text-foreground hover:bg-muted">Cancel</AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() => handleDelete(publication.id)}
                                    className="bg-destructive text-white hover:bg-destructive/90"
                                  >
                                    Delete
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </>
                        ) : (
                          <span className="text-xs text-ink-soft">View only</span>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
