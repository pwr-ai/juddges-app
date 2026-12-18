"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";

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
          "Couldn't load embedding models — the backend may be unavailable. Try refreshing the page."
        );
      } finally {
        setLoading(false);
      }
    };
    void fetchModels();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        <span className="ml-2 text-sm text-muted-foreground">
          Loading embedding models...
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-center gap-2 rounded-none border border-rule border-l-2 border-l-oxblood bg-parchment-deep p-3 text-sm text-ink">
          <AlertCircle className="h-4 w-4 flex-shrink-0 text-oxblood" />
          {error}
        </div>
      )}

      {models.map((model) => (
        <div
          key={model.id}
          className={`rounded-none border p-4 ${
            model.is_active ? "border-ink bg-parchment-deep" : "border-rule"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{model.model_name}</span>
            <span className="inline-flex items-center rounded-none border border-rule bg-transparent px-2 py-0.5 font-mono text-xs font-medium text-ink">
              {model.provider}
            </span>
            {model.is_active && (
              <Badge variant="default" className="text-xs">
                <Check className="mr-1 h-3 w-3" />
                Active
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {model.description}
          </p>
          <div className="mt-2 flex gap-4 text-xs text-muted-foreground">
            <span>{model.dimensions} dimensions</span>
            <span>Max input: {model.max_input_length} chars</span>
          </div>
        </div>
      ))}
    </div>
  );
}
