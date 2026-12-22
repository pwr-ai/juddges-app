import {
  MAX_CONTINUE_IDS,
  parseJudgmentsParam,
  reasoningLinesHref,
} from "@/lib/precedents/continue-actions";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("parseJudgmentsParam (AC-3)", () => {
  it("returns [] for null and blank values", () => {
    expect(parseJudgmentsParam(null)).toEqual([]);
    expect(parseJudgmentsParam("")).toEqual([]);
    expect(parseJudgmentsParam(" , ,")).toEqual([]);
  });

  it("trims, dedupes preserving order", () => {
    expect(parseJudgmentsParam(` ${B} ,${A},${B},`)).toEqual([B, A]);
  });

  it("drops non-UUID entries", () => {
    expect(parseJudgmentsParam(`p-dismissed,${A},nope`)).toEqual([A]);
  });

  it("caps at 100 ids", () => {
    expect(MAX_CONTINUE_IDS).toBe(100);
    const ids = Array.from(
      { length: 130 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    expect(parseJudgmentsParam(ids.join(","))).toEqual(ids.slice(0, 100));
  });
});

describe("reasoningLinesHref (AC-3)", () => {
  it("builds /reasoning-lines?judgments=<encoded comma list>", () => {
    expect(reasoningLinesHref([A, B])).toBe(
      `/reasoning-lines?judgments=${encodeURIComponent(`${A},${B}`)}`,
    );
  });

  it("round-trips through parseJudgmentsParam", () => {
    const href = reasoningLinesHref([A, B]);
    const value = new URL(href, "http://x").searchParams.get("judgments");
    expect(parseJudgmentsParam(value)).toEqual([A, B]);
  });
});
