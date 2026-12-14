import type { CompareField } from "./types";

export type FieldsByTier = Record<"primary" | "partial" | "unavailable", CompareField[]>;

/** Buckets fields into the three tiers the UI renders; `empty` is never drawn, so it is dropped. */
export function fieldsByTier(fields: CompareField[]): FieldsByTier {
  return {
    primary: fields.filter((f) => f.tier === "primary"),
    partial: fields.filter((f) => f.tier === "partial"),
    unavailable: fields.filter((f) => f.tier === "unavailable"),
  };
}
