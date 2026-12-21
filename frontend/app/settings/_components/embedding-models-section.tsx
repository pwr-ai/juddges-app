"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";

interface EmbeddingModel {
  id: string;
  provider: string;
  model_name: string;
  dimensions: number;
  max_input_length: number;
  description: string;
  is_default: boolean;
  is_active: boolean;
  api_key_configured: boolean;
}

export function EmbeddingModelsSection({ isAdmin }: { isAdmin: boolean }) {
  const [models, setModels] = useState<EmbeddingModel[]>([]);
  const [activeModelId, setActiveModelId] = useState("");
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState<string | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    modelId: string;
    success: boolean;
    message: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchModels = useCallback(async () => {
    try {
      setLoading(true);
      const response = await fetch("/api/embeddings?endpoint=models");
      if (!response.ok) throw new Error("Failed to fetch models");
      const data = await response.json();
      setModels(data.models || []);
      setActiveModelId(data.active_model_id || "");
      setError(null);
    } catch {
      setError(
        "Couldn't load the embedding models. The backend may be down; refresh the page to try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchModels();
  }, [fetchModels]);

  const handleSetActive = async (modelId: string) => {
    setSwitching(modelId);
    setTestResult(null);
    try {
      const response = await fetch("/api/embeddings?action=set-active", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model_id: modelId }),
      });
      if (!response.ok) {
        const responseError = await response
          .json()
          .catch(() => ({ detail: "Failed to switch model" }));
        throw new Error(responseError.detail || "Failed to switch model");
      }
      setActiveModelId(modelId);
      setModels((previous) =>
        previous.map((model) => ({
          ...model,
          is_active: model.id === modelId,
        })),
      );
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Failed to switch model",
      );
    } finally {
      setSwitching(null);
    }
  };

  const handleTestModel = async (modelId: string) => {
    setTesting(modelId);
    setTestResult(null);
    try {
      const response = await fetch("/api/embeddings?action=test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "Przepisy dotyczące podatku VAT w kontekście transakcji wewnątrzwspólnotowych",
          model_id: modelId,
        }),
      });
      const data = await response.json();
      setTestResult({
        modelId,
        success: response.ok,
        message: response.ok
          ? `${data.dimensions}-dimension embedding generated`
          : data.detail || "Test failed",
      });
    } catch {
      setTestResult({ modelId, success: false, message: "Couldn't reach the server" });
    } finally {
      setTesting(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-24 items-center gap-2 text-sm text-ink-muted" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Loading embedding models…
      </div>
    );
  }

  const isAllowed = (model: EmbeddingModel) =>
    model.model_name === "BAAI/bge-m3";

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-md border border-destructive/30 px-3 py-2.5 text-sm text-destructive">
          <AlertCircle className="size-4 shrink-0" aria-hidden />
          {error}
        </div>
      )}

      <div className="flex items-start gap-2 rounded-md border border-border bg-muted px-3 py-2.5 text-sm text-ink-soft">
        <AlertCircle className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
        <span>
          {isAdmin ? (
            <>
              Only <span className="font-mono text-foreground">BAAI/bge-m3</span> can be activated for now.
              The other models are listed for reference until we have compared
              them on Polish legal text.
            </>
          ) : (
            <>
              Only administrators can change the platform&apos;s active embedding
              model. You can inspect and test the available models.
            </>
          )}
        </span>
      </div>

      {models.map((model) => (
        <div
          key={model.id}
          className={`rounded-md border p-4 transition-colors ${
            model.is_active
              ? "border-primary/40 bg-selection"
              : "border-border"
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm text-foreground">{model.model_name}</span>
                <span className="text-sm text-ink-muted">{model.provider}</span>
                {model.is_active && (
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                    <Check className="size-4" aria-hidden />
                    Active
                  </span>
                )}
                {!model.api_key_configured && (
                  <span className="inline-flex items-center gap-1 text-sm text-ink-soft">
                    <AlertCircle className="size-4 text-ink-muted" aria-hidden />
                    API key missing
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-ink-soft">
                {model.description}
              </p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-ink-muted">
                <span>{model.dimensions.toLocaleString("en")} dimensions</span>
                <span>Up to {model.max_input_length.toLocaleString("en")} characters</span>
              </div>
              {testResult?.modelId === model.id && (
                <div
                  role="status"
                  className={`mt-2 text-sm ${
                    testResult.success ? "text-foreground" : "text-destructive"
                  }`}
                >
                  {testResult.success ? "Test passed" : "Test failed"}: {testResult.message}
                </div>
              )}
            </div>
            <div className="flex flex-shrink-0 gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleTestModel(model.id)}
                disabled={testing === model.id || !model.api_key_configured}
              >
                {testing === model.id && (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                )}
                Test
              </Button>
              {isAdmin && !model.is_active && (
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => handleSetActive(model.id)}
                  disabled={
                    switching === model.id ||
                    !model.api_key_configured ||
                    !isAllowed(model)
                  }
                  title={
                    !isAllowed(model)
                      ? "Only BAAI/bge-m3 can be activated right now"
                      : undefined
                  }
                >
                  {switching === model.id && (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  )}
                  Activate
                </Button>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
