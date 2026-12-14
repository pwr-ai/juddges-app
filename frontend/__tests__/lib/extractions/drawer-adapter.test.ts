import {
  applyCoreChange,
  applyDrawerChange,
  coreToDrawerValue,
  isSubstringField,
  resetDrawerFilters,
  toDrawerFilters,
} from "@/lib/extractions/drawer-adapter";
import { pruneEmpty } from "@/lib/extractions/use-extracted-data-filters";
import { dateToEpochSeconds, epochSecondsToDate } from "@/lib/extractions/epoch-date";

describe("drawer-adapter dates", () => {
  it("maps ISO from/to into epoch-second min/max for DateRangeControl", () => {
    const out = toDrawerFilters({ date_of_appeal_court_judgment: { from: "2025-01-01", to: "2025-12-31" } });
    expect(out.date_of_appeal_court_judgment).toEqual({
      kind: "date_range",
      range: { min: dateToEpochSeconds("2025-01-01"), max: dateToEpochSeconds("2025-12-31") },
    });
  });

  it("writes epoch seconds back as ISO from/to (never raw numbers)", () => {
    const next = applyDrawerChange({}, "date_of_appeal_court_judgment", {
      kind: "date_range",
      range: { min: dateToEpochSeconds("2024-06-01") },
    });
    expect(next.date_of_appeal_court_judgment).toEqual({ from: "2024-06-01", to: undefined });
  });

  it("round-trips epoch <-> iso", () => {
    expect(epochSecondsToDate(dateToEpochSeconds("2015-01-01"))).toBe("2015-01-01");
    expect(dateToEpochSeconds(undefined)).toBeUndefined();
    // epochSecondsToDate feeds a controlled <input type="date">, so it
    // returns "" (not undefined) for a missing value — applyDrawerChange is
    // what turns that back into `undefined` for the RPC's {from,to}, covered
    // by "writes epoch seconds back as ISO from/to" above.
    expect(epochSecondsToDate(undefined)).toBe("");
  });
});

describe("drawer-adapter core fields", () => {
  it("keeps jurisdiction and decision_date OUT of the drawer state", () => {
    const out = toDrawerFilters({
      jurisdiction: ["PL"],
      decision_date: { from: "2015-01-01" },
      offender_gender: ["gender_female"],
    });
    expect(Object.keys(out)).toEqual(["offender_gender"]);
  });

  it("exposes them through coreToDrawerValue/applyCoreChange", () => {
    expect(coreToDrawerValue("jurisdiction", ["PL", "UK"])).toEqual({ kind: "enum_multi", values: ["PL", "UK"] });
    expect(coreToDrawerValue("decision_date", { from: "2015-01-01", to: "2024-12-31" })).toEqual({
      kind: "date_range",
      range: { min: dateToEpochSeconds("2015-01-01"), max: dateToEpochSeconds("2024-12-31") },
    });
    const next = applyCoreChange({ offender_gender: ["gender_female"] }, "jurisdiction", { kind: "enum_multi", values: ["UK"] });
    expect(next).toEqual({ offender_gender: ["gender_female"], jurisdiction: ["UK"] });
    expect(applyCoreChange(next, "jurisdiction", undefined)).toEqual({ offender_gender: ["gender_female"] });
  });

  it("keeps numeric and boolean behaviour identical to the old page adapter", () => {
    expect(toDrawerFilters({ num_victims: 3 }).num_victims).toEqual({ kind: "numeric_range", range: { min: 3, max: 3 } });
    expect(applyDrawerChange({}, "did_offender_confess", { kind: "boolean_tri", value: false })).toEqual({ did_offender_confess: false });
    expect(applyDrawerChange({}, "co_def_acc_num", { kind: "numeric_range", range: { min: 2, max: 2 } })).toEqual({ co_def_acc_num: 2 });
  });
});

describe("drawer-adapter {min,max} date variant (ruling 3)", () => {
  it("treats a DateRange-typed {min,max} value (e.g. from a hand-edited URL) as {from,to}", () => {
    // BaseSchemaFilters.decision_date is typed `string | DateRange`, but the RPC
    // also accepts {min,max}; the FE never builds it, so a value carrying
    // min/max only reaches here via a hand-edited URL blob.
    const out = toDrawerFilters({
      date_of_appeal_court_judgment: { min: "2015-01-01", max: "2024-12-31" } as unknown as { from?: string; to?: string },
    });
    expect(out.date_of_appeal_court_judgment).toEqual({
      kind: "date_range",
      range: { min: dateToEpochSeconds("2015-01-01"), max: dateToEpochSeconds("2024-12-31") },
    });

    expect(
      coreToDrawerValue("decision_date", { min: "2015-01-01", max: "2024-12-31" } as unknown as { from?: string; to?: string }),
    ).toEqual({
      kind: "date_range",
      range: { min: dateToEpochSeconds("2015-01-01"), max: dateToEpochSeconds("2024-12-31") },
    });
  });
});

describe("isSubstringField / resetDrawerFilters", () => {
  // AC-9
  it("isSubstringField is true for all four substring fields only", () => {
    for (const f of [
      "case_name",
      "neutral_citation_number",
      "appeal_court_judges_names",
      "offender_representative_name",
    ]) {
      expect(isSubstringField(f)).toBe(true);
    }
    expect(isSubstringField("offender_gender")).toBe(false);
    expect(isSubstringField("jurisdiction")).toBe(false);
  });

  // AC-9
  it("resetDrawerFilters keeps substring (incl. neutral_citation_number) and core fields, drops drawer fields", () => {
    const filters = {
      case_name: "Smith",
      neutral_citation_number: "[2024] EWCA Crim 1",
      appeal_court_judges_names: "Lord X",
      offender_representative_name: "Y",
      jurisdiction: ["PL"],
      decision_date: { from: "2015-01-01" },
      offender_gender: ["gender_female"],
      num_victims: 3,
      did_offender_confess: true,
    } as unknown as Parameters<typeof resetDrawerFilters>[0];
    expect(resetDrawerFilters(filters)).toEqual({
      case_name: "Smith",
      neutral_citation_number: "[2024] EWCA Crim 1",
      appeal_court_judges_names: "Lord X",
      offender_representative_name: "Y",
      jurisdiction: ["PL"],
      decision_date: { from: "2015-01-01" },
    });
  });
});

describe("drawer-adapter gaps and both-undefined ranges", () => {
  // AC-10
  it("drops a scalar invalid ISO date", () => {
    const out = toDrawerFilters({
      date_of_appeal_court_judgment: "not-a-date",
    } as unknown as Parameters<typeof toDrawerFilters>[0]);
    expect(out).not.toHaveProperty("date_of_appeal_court_judgment");
  });

  // AC-10
  it("an invalid ISO range yields undefined bounds", () => {
    const out = toDrawerFilters({ date_of_appeal_court_judgment: { from: "bad", to: "2025-01-01" } });
    const v = out.date_of_appeal_court_judgment;
    expect(v?.kind).toBe("date_range");
    if (v?.kind === "date_range") {
      expect(v.range.min).toBeUndefined();
      expect(v.range.max).toBeDefined();
    }
  });

  // AC-10
  it("skips neutral_citation_number", () => {
    expect(toDrawerFilters({ neutral_citation_number: "[2024] EWCA Crim 1" })).not.toHaveProperty(
      "neutral_citation_number",
    );
  });

  // AC-11
  it("a both-undefined date range is removed by pruneEmpty", () => {
    const next = applyDrawerChange({}, "date_of_appeal_court_judgment", { kind: "date_range", range: {} });
    expect(pruneEmpty(next)).toEqual({});
  });

  // AC-11
  it("a both-undefined drawer date range yields no drawer key", () => {
    const out = toDrawerFilters({
      date_of_appeal_court_judgment: { from: undefined, to: undefined },
    });
    expect(out).not.toHaveProperty("date_of_appeal_court_judgment");
  });

  // AC-11
  it("keeps a numeric range with min 0", () => {
    const next = applyDrawerChange({}, "co_def_acc_num", { kind: "numeric_range", range: { min: 0 } });
    expect(pruneEmpty(next)).toEqual({ co_def_acc_num: { min: 0, max: undefined } });
  });
});
