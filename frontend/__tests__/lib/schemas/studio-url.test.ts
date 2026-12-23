import {
  legacySchemaChatHref,
  schemaIdFromStudioPath,
  schemaStudioHref,
  studioSearchParams,
  toStudioHref,
} from "@/lib/schemas/studio-url";

const ID = "0b5a6f3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const OTHER = "11111111-2222-4333-8444-555555555555";

describe("schemaStudioHref", () => {
  it("points a schema at its studio panel", () => {
    expect(schemaStudioHref(ID)).toBe(`/schemas/${ID}?view=studio`);
    expect(schemaStudioHref(ID, { duplicate: "true" })).toBe(
      `/schemas/${ID}?view=studio&duplicate=true`
    );
  });

  it("points no schema at the blank studio", () => {
    expect(schemaStudioHref(null)).toBe("/schemas/new");
    expect(schemaStudioHref(null, { mode: "assistant" })).toBe("/schemas/new?mode=assistant");
  });
});

describe("schemaIdFromStudioPath", () => {
  it.each([
    [`/schemas/${ID}`, ID],
    ["/schemas/new", null],
    ["/schemas/base", null],
    ["/schemas", null],
    ["/schema-chat", null],
    ["/schemas/not-a-uuid", null],
    [null, null],
  ])("%s -> %s", (pathname, expected) => {
    expect(schemaIdFromStudioPath(pathname)).toBe(expected);
  });
});

describe("studioSearchParams", () => {
  it("hands the path's schema to the hooks as schemaId", () => {
    const params = studioSearchParams(
      `/schemas/${ID}`,
      new URLSearchParams("view=studio&duplicate=true")
    );
    expect(params.get("schemaId")).toBe(ID);
    expect(params.get("duplicate")).toBe("true");
  });

  it("leaves an explicit schemaId alone and adds none on /schemas/new", () => {
    expect(
      studioSearchParams(`/schemas/${ID}`, new URLSearchParams(`schemaId=${OTHER}`)).get("schemaId")
    ).toBe(OTHER);
    expect(studioSearchParams("/schemas/new", new URLSearchParams()).has("schemaId")).toBe(false);
  });
});

describe("toStudioHref (hrefs built by the studio hooks)", () => {
  it("keeps a loaded schema on its studio panel", () => {
    expect(toStudioHref(`/schemas/${ID}?view=studio&schemaId=${ID}`)).toBe(
      `/schemas/${ID}?view=studio`
    );
  });

  it("moves to the panel of a schema loaded from the picker", () => {
    expect(toStudioHref(`/schemas/new?schemaId=${OTHER}`)).toBe(`/schemas/${OTHER}?view=studio`);
    expect(toStudioHref(`/schemas/${ID}?view=studio&schemaId=${OTHER}`)).toBe(
      `/schemas/${OTHER}?view=studio`
    );
  });

  it("sends a duplicate or a new schema to the blank studio, keeping mode", () => {
    expect(toStudioHref(`/schemas/${ID}?view=studio`)).toBe("/schemas/new");
    expect(toStudioHref(`/schemas/${ID}?view=studio&mode=assistant`)).toBe(
      "/schemas/new?mode=assistant"
    );
  });
});

describe("legacySchemaChatHref (/schema-chat redirect)", () => {
  it.each<[Record<string, string | string[] | undefined>, string]>([
    [{}, "/schemas/new"],
    [{ mode: "assistant" }, "/schemas/new?mode=assistant"],
    [{ schemaId: ID }, `/schemas/${ID}?view=studio`],
    [{ schema: ID }, `/schemas/${ID}?view=studio`],
    [{ schemaId: ID, duplicate: "true" }, `/schemas/${ID}?view=studio&duplicate=true`],
    [{ schemaId: ID, mode: "assistant" }, `/schemas/${ID}?view=studio&mode=assistant`],
    [{ schemaId: "not-a-uuid", duplicate: "true" }, "/schemas/new"],
    [{ schemaId: undefined }, "/schemas/new"],
  ])("%j -> %s", (params, expected) => {
    expect(legacySchemaChatHref(params)).toBe(expected);
  });
});
