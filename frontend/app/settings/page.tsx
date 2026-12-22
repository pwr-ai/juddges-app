"use client";

/**
 * Settings: account, preferences, embedding models, data and privacy, and
 * administrative links in one tabbed page.
 */

import { useState, useEffect } from "react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
 Bell,
 PieChart,
 ArrowRight,
 Loader2,
 AlertCircle,
 Mail,
 Webhook,
 Trash2,
 Plus,
 Pencil,
 X,
} from "lucide-react";
import { useEmailAlertStore } from "@/lib/store/emailAlertStore";
import type { EmailAlertSubscription, CreateEmailAlertInput, UpdateEmailAlertInput } from "@/types/email-alert";
import { cn } from "@/lib/utils";
import { EmbeddingModelsSection } from "./_components/embedding-models-section";
import { McpKeysSection } from "./_components/mcp-keys-section";
import { DataDeletionSection } from "./_components/data-deletion-section";
import { OnboardingSection } from "./_components/onboarding-section";

/** Channel labels and icons for the digest list and form */
const CHANNEL_CONFIG: Record<string, { label: string; icon: React.ReactNode }> = {
 email: { label: "Email", icon: <Mail className="size-4" aria-hidden /> },
 in_app: { label: "In the app", icon: <Bell className="size-4" aria-hidden /> },
 webhook: { label: "Webhook", icon: <Webhook className="size-4" aria-hidden /> },
};

/** A titled block of settings: a white card with a hairline border. */
function SettingsSection({
 title,
 description,
 action,
 children,
 className,
}: {
 title?: string;
 description?: React.ReactNode;
 action?: React.ReactNode;
 children?: React.ReactNode;
 className?: string;
}) {
 return (
 <section
 aria-label={title}
 className={cn("rounded-lg border border-border bg-card p-5 sm:p-6", className)}
 >
 {(title || action) && (
 <div className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
 <div className="min-w-0 max-w-2xl space-y-1">
 {title && <h2 className="font-sans text-base font-medium leading-6 tracking-normal text-foreground">{title}</h2>}
 {description && <p className="text-sm leading-6 text-ink-soft">{description}</p>}
 </div>
 {action}
 </div>
 )}
 {children}
 </section>
 );
}

/** One label and value or control on a settings row. */
function SettingsRow({
 label,
 description,
 children,
}: {
 label: string;
 description?: React.ReactNode;
 children: React.ReactNode;
}) {
 return (
 <div className="flex flex-col gap-3 border-t border-border py-4 first:border-t-0 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
 <div className="min-w-0 space-y-0.5">
 <p className="text-sm font-medium leading-5 text-foreground">{label}</p>
 {description && <p className="text-sm leading-5 text-ink-soft">{description}</p>}
 </div>
 <div className="shrink-0">{children}</div>
 </div>
 );
}

interface SubscriptionFormData {
 name: string;
 query: string;
 frequency: "daily" | "weekly";
 channels: string[];
 webhook_url: string;
}

const EMPTY_FORM: SubscriptionFormData = {
 name: "",
 query: "",
 frequency: "daily",
 channels: ["email"],
 webhook_url: "",
};

function DigestSubscriptionsSection() {
  const {
    alerts,
    isLoading,
    error,
    fetchAlerts,
    createAlert,
    updateAlert,
    deleteAlert,
    toggleAlert,
  } = useEmailAlertStore();

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SubscriptionFormData>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setShowForm(false);
    setEditingId(null);
  };

  const handleEdit = (alert: EmailAlertSubscription) => {
    setForm({
      name: alert.name,
      query: alert.query,
      frequency: alert.frequency,
      channels: [...alert.channels],
      webhook_url: alert.webhook_url || "",
    });
    setEditingId(alert.id);
    setShowForm(true);
  };

  const handleSubmit = async () => {
    if (!form.name.trim() || !form.query.trim()) return;

    setSubmitting(true);

    if (editingId) {
      const input: UpdateEmailAlertInput = {
        name: form.name.trim(),
        query: form.query.trim(),
        frequency: form.frequency,
        channels: form.channels,
        webhook_url: form.channels.includes("webhook") ? form.webhook_url.trim() : undefined,
      };
      await updateAlert(editingId, input);
    } else {
      const input: CreateEmailAlertInput = {
        name: form.name.trim(),
        query: form.query.trim(),
        frequency: form.frequency,
        channels: form.channels,
        webhook_url: form.channels.includes("webhook") ? form.webhook_url.trim() : undefined,
      };
      await createAlert(input);
    }

    setSubmitting(false);
    resetForm();
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    await deleteAlert(id);
    setDeletingId(null);
  };

  const handleChannelToggle = (channel: string, checked: boolean) => {
    setForm((prev) => ({
      ...prev,
      channels: checked
        ? [...prev.channels, channel]
        : prev.channels.filter((c) => c !== channel),
    }));
  };

  if (isLoading) {
    return (
      <div className="flex min-h-24 items-center gap-2 text-sm text-ink-muted" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Loading subscriptions…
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

      {alerts.length > 0 && (
        <ul className="divide-y divide-border rounded-md border border-border">
          {alerts.map((alert) => (
            <li
              key={alert.id}
              className={cn("flex items-start justify-between gap-4 px-4 py-3", !alert.is_active && "text-ink-muted")}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className={cn("font-medium", alert.is_active ? "text-foreground" : "text-ink-soft")}>{alert.name}</span>
                  <span className="text-sm text-ink-muted">
                    {alert.frequency === "daily" ? "Daily" : "Weekly"}
                    {" · "}
                    {alert.channels.map((channel) => CHANNEL_CONFIG[channel]?.label).filter(Boolean).join(", ")}
                  </span>
                </div>
                <p className="truncate text-sm text-ink-soft">{alert.query}</p>
                {alert.last_sent_at && (
                  <p className="text-xs text-ink-muted">
                    Last sent {new Date(alert.last_sent_at).toLocaleDateString()}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Switch
                  checked={alert.is_active}
                  onCheckedChange={(checked) => toggleAlert(alert.id, checked)}
                  aria-label={`Send ${alert.name}`}
                  className="mr-2"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleEdit(alert)}
                  className="size-8 text-ink-muted hover:text-foreground"
                >
                  <Pencil className="size-4" aria-hidden />
                  <span className="sr-only">Edit {alert.name}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleDelete(alert.id)}
                  disabled={deletingId === alert.id}
                  className="size-8 text-ink-muted hover:text-destructive"
                >
                  {deletingId === alert.id ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Trash2 className="size-4" aria-hidden />
                  )}
                  <span className="sr-only">Delete {alert.name}</span>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {alerts.length === 0 && !showForm && (
        <div className="rounded-md border border-dashed border-border px-4 py-8 text-center">
          <p className="text-sm font-medium text-foreground">No digests yet</p>
          <p className="mt-1 text-sm text-ink-soft">
            Add a search and we send you the new judgments that match it.
          </p>
        </div>
      )}

      {showForm && (
        <div className="space-y-5 rounded-md border border-border p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-sans text-sm font-medium tracking-normal text-foreground">
              {editingId ? "Edit digest" : "New digest"}
            </h3>
            <Button variant="ghost" size="icon" onClick={resetForm} className="-mr-2 size-8 text-ink-muted">
              <X className="size-4" aria-hidden />
              <span className="sr-only">Cancel</span>
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="alert-name">Name</Label>
              <Input
                id="alert-name"
                placeholder="Tax law updates"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="alert-query">Search query</Label>
              <Input
                id="alert-query"
                placeholder="VAT deductions in construction"
                value={form.query}
                onChange={(e) => setForm((prev) => ({ ...prev, query: e.target.value }))}
              />
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">Frequency</legend>
            <div className="flex gap-6">
              {(["daily", "weekly"] as const).map((frequency) => (
                <label key={frequency} className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="frequency"
                    value={frequency}
                    checked={form.frequency === frequency}
                    onChange={() => setForm((prev) => ({ ...prev, frequency }))}
                    className="size-4 accent-primary"
                  />
                  {frequency === "daily" ? "Daily" : "Weekly"}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">Send to</legend>
            <div className="flex flex-wrap gap-x-6 gap-y-1">
              {Object.entries(CHANNEL_CONFIG).map(([key, config]) => (
                <label key={key} className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={form.channels.includes(key)}
                    onCheckedChange={(checked) =>
                      handleChannelToggle(key, checked === true)
                    }
                  />
                  {config.label}
                </label>
              ))}
            </div>
          </fieldset>

          {form.channels.includes("webhook") && (
            <div className="space-y-2">
              <Label htmlFor="alert-webhook">Webhook URL</Label>
              <Input
                id="alert-webhook"
                placeholder="https://hooks.slack.com/services/…"
                value={form.webhook_url}
                onChange={(e) => setForm((prev) => ({ ...prev, webhook_url: e.target.value }))}
                className="font-mono text-sm"
              />
              <p className="text-xs text-ink-muted">A Slack or Discord webhook</p>
            </div>
          )}

          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={handleSubmit}
              disabled={submitting || !form.name.trim() || !form.query.trim() || form.channels.length === 0}
            >
              {submitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {editingId ? "Save digest" : "Create digest"}
            </Button>
            <Button variant="outline" size="sm" onClick={resetForm}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {!showForm && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setForm(EMPTY_FORM);
            setEditingId(null);
            setShowForm(true);
          }}
        >
          <Plus className="size-4" aria-hidden />
          Add digest
        </Button>
      )}
    </div>
  );
}

const TAB_TRIGGER = "flex-none px-3 font-normal text-ink-soft data-[state=active]:text-foreground";

export default function SettingsPage() {
 const { user } = useAuth();

 return (
 <div className="w-full max-w-page-compact px-4 py-8 sm:px-6 lg:px-8">
 <header className="mb-8 space-y-2">
 <h1 className="font-display text-3xl font-normal leading-9 tracking-tight text-foreground">Settings</h1>
 <p className="text-sm leading-6 text-ink-soft">
 Your account, digests, embedding models and data requests
 </p>
 </header>

 <Tabs defaultValue="account" className="gap-6">
 <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
 <TabsList className="h-10 w-max">
 <TabsTrigger value="account" className={TAB_TRIGGER}>Account</TabsTrigger>
 <TabsTrigger value="preferences" className={TAB_TRIGGER}>Preferences</TabsTrigger>
 <TabsTrigger value="ai-models" className={TAB_TRIGGER}>Embedding models</TabsTrigger>
 <TabsTrigger value="data" className={TAB_TRIGGER}>Data and privacy</TabsTrigger>
 <TabsTrigger value="admin" className={TAB_TRIGGER}>Administration</TabsTrigger>
 </TabsList>
 </div>

 {/* Account */}
 <TabsContent value="account" className="space-y-6">
 <SettingsSection title="Profile">
 <dl className="space-y-4 text-sm">
 <div className="grid gap-1 sm:grid-cols-[8rem_1fr] sm:gap-8">
 <dt className="text-ink-soft">Email</dt>
 <dd className="min-w-0 break-words text-foreground">{user?.email || "Not available"}</dd>
 </div>
 <div className="grid gap-1 sm:grid-cols-[8rem_1fr] sm:gap-8">
 <dt className="text-ink-soft">User ID</dt>
 <dd className="min-w-0 break-all font-mono text-foreground">{user?.id || "Not available"}</dd>
 </div>
 </dl>
 <div className="mt-6 flex flex-wrap gap-2 border-t border-border pt-5">
 <Button variant="outline" size="sm">
 Edit profile
 </Button>
 <Button variant="outline" size="sm">
 Change password
 </Button>
 </div>
 </SettingsSection>

 <SettingsSection>
 <McpKeysSection />
 </SettingsSection>
 </TabsContent>

 {/* Preferences */}
 <TabsContent value="preferences" className="space-y-6">
 <SettingsSection
 title="Digests"
 description="A digest is a saved search. New judgments that match it are sent to you daily or weekly, by email, in the app or to a webhook."
 >
 <DigestSubscriptionsSection />
 </SettingsSection>

 <SettingsSection title="Display">
 <SettingsRow label="Theme" description="Follows your system setting">
 <Button variant="outline" size="sm">
 Change
 </Button>
 </SettingsRow>
 </SettingsSection>
 </TabsContent>

 {/* Embedding models */}
 <TabsContent value="ai-models" className="space-y-6">
 <SettingsSection
 title="Embedding models"
 description="The embedding model behind semantic search and similarity. It is fixed at deploy time."
 >
 <EmbeddingModelsSection />
 </SettingsSection>

 <div className="max-w-2xl space-y-2 px-1 text-sm leading-6 text-ink-soft">
 <p>
 Embedding models convert text into numerical vectors used for semantic search.
 </p>
 <p>
 The platform uses <span className="font-mono text-foreground">BAAI/bge-m3</span> (1024 dimensions), a multilingual
 model that works well on Polish legal text. The model cannot be switched here: stored judgment vectors come
 from the same model, so a different query model would make search results meaningless. Changing it means
 re-embedding the whole corpus.
 </p>
 </div>
 </TabsContent>

 {/* Data and privacy */}
 <TabsContent value="data" className="space-y-6">
 <SettingsSection title="Your data">
 <SettingsRow label="Download your data" description="Your collections and search history">
 <Button variant="outline" size="sm">
 Export
 </Button>
 </SettingsRow>
 <SettingsRow label="Privacy policy" description="Last updated January 2025">
 <Button variant="ghost" size="sm" asChild className="text-primary hover:text-primary">
 <Link href="/privacy">
 Read the policy
 <ArrowRight className="size-4" aria-hidden />
 </Link>
 </Button>
 </SettingsRow>
 </SettingsSection>

 <OnboardingSection />

 <SettingsSection>
 <DataDeletionSection />
 </SettingsSection>
 </TabsContent>

 {/* Administration */}
 <TabsContent value="admin" className="space-y-6">
 <SettingsSection title="Administrative tools">
 <Link
 href="/search/extractions?view=stats"
 className="group -mx-2 flex min-h-11 items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-muted active:bg-border/70"
 >
 <PieChart className="size-4 shrink-0 text-ink-muted" aria-hidden />
 <span className="min-w-0 flex-1">
 <span className="block text-sm font-medium text-foreground">Corpus statistics</span>
 <span className="block text-sm text-ink-soft">Chart extracted fields across the corpus</span>
 </span>
 <ArrowRight className="size-4 shrink-0 text-ink-muted transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
 </Link>
 </SettingsSection>

 <p className="max-w-2xl px-1 text-sm leading-6 text-ink-soft">
 JuDDGES is a research project of Wrocław University of Science and Technology. Some administrative
 features need extra permissions.
 </p>
 </TabsContent>
 </Tabs>
 </div>
 );
}
