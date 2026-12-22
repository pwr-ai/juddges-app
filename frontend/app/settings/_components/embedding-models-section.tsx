"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";

interface EmbeddingModel {
  id: string;
  provider: string;
  model_name: string;
  dimensions: number;
  max_input_length: number;
  description: string;
  is_default: boolean;
  is_active: boolean;
}

/**
 * Read-only view of the embedding model behind semantic search.
 *
 * The model is fixed at deploy time (EMBEDDING_MODEL_ID). The stored
 * judgment and chunk vectors are vector(1024) BGE-M3, so switching the query
 * model at runtime would make similarity scores meaningless; there is no
 * activate or test control here on purpose.
 */
export function EmbeddingModelsSection() {
  const [models, setModels] = useState<EmbeddingModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // `loading` starts true; the effect fetches once on mount.
  useEffect(() => {
    const fetchModels = async () => {
      try {
        const response = await fetch("/api/embeddings?endpoint=models");
        if (!response.ok) throw new Error("Failed to fetch models");
        const data = await response.json();
        setModels(data.models || []);
        setError(null);
      } catch {
        setError(
          "Couldn't load the embedding models. The backend may be down; refresh the page to try again."
        );
      } finally {
        setLoading(false);
      }
    };
    void fetchModels();
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-24 items-center gap-2 text-sm text-ink-muted" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Loading embedding models…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-md border border-destructive/30 px-3 py-2.5 text-sm text-destructive">
          <AlertCircle className="size-4 shrink-0" aria-hidden />
          {error}
        </div>
      )}

      {models.map((model) => (
        <div
          key={model.id}
          className={`rounded-md border p-4 ${
            model.is_active ? "border-primary/40 bg-selection" : "border-border"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm text-foreground">{model.model_name}</span>
            <span className="text-sm text-ink-muted">{model.provider}</span>
            {model.is_active && (
              <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                <Check className="size-4" aria-hidden />
                Active
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-ink-soft">{model.description}</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-ink-muted">
            <span>{model.dimensions.toLocaleString("en")} dimensions</span>
            <span>Up to {model.max_input_length.toLocaleString("en")} characters</span>
          </div>
        </div>
      ))}
    </div>
  );
}
