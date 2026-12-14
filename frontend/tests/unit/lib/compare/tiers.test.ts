import { fieldsByTier } from "@/lib/compare/tiers";
import type { CompareField, Tier } from "@/lib/compare/types";

function field(name: string, tier: Tier): CompareField {
  return {
    field: name,
    label: name,
    source: "base",
    kind: "enum",
    coverage: {},
    tier,
    missing_in: [],
    values: [],
  } as CompareField;
}

describe("fieldsByTier", () => {
  // AC-9 (#730): one helper replaces the byTier lambdas in CompareContent/PairContent.
  it("AC-9: buckets fields by tier, keeping order", () => {
    const fields = [
      field("a", "primary"),
      field("b", "partial"),
      field("c", "unavailable"),
      field("d", "primary"),
    ];
    const out = fieldsByTier(fields);
    expect(out.primary.map((f) => f.field)).toEqual(["a", "d"]);
    expect(out.partial.map((f) => f.field)).toEqual(["b"]);
    expect(out.unavailable.map((f) => f.field)).toEqual(["c"]);
  });

  it("AC-9: drops the empty tier and tolerates no fields", () => {
    const out = fieldsByTier([field("e", "empty")]);
    expect(Object.keys(out).sort()).toEqual(["partial", "primary", "unavailable"]);
    expect(out.primary).toEqual([]);
    expect(fieldsByTier([]).unavailable).toEqual([]);
  });
});
