/**
 * @jest-environment node
 */
import { scrubEvent } from "@/lib/sentry/scrub";

type Ev = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe("scrubEvent (#194 PII allowlist)", () => {
  it("AC-3 tags service=frontend", () => {
    expect((scrubEvent({} as Ev) as Ev).tags.service).toBe("frontend");
  });

  it("AC-3 keeps only allowlisted headers", () => {
    const out = scrubEvent({
      request: {
        headers: {
          Authorization: "Bearer s",
          cookie: "a=b",
          "x-api-key": "k",
          "User-Agent": "jest",
        },
      },
    } as Ev) as Ev;
    expect(out.request.headers).toEqual({ "User-Agent": "jest" });
  });

  it("AC-3 filters cookies, query_string and data", () => {
    const out = scrubEvent({
      request: { cookies: { a: "b" }, query_string: "q=x", data: { q: "x" } },
    } as Ev) as Ev;
    expect(out.request.cookies).toBe("[Filtered]");
    expect(out.request.query_string).toBe("[Filtered]");
    expect(out.request.data).toBe("[Filtered]");
  });

  it("AC-3 strips query string from request.url", () => {
    const out = scrubEvent({
      request: { url: "https://x.test/search?q=jan.kowalski@x.pl" },
    } as Ev) as Ev;
    expect(out.request.url).toBe("https://x.test/search");
  });

  it("AC-3 strips query strings from breadcrumb urls, redacts message emails", () => {
    const out = scrubEvent({
      breadcrumbs: [
        { message: "mail a@b.com sent", data: { url: "/api?q=secret", to: "/s?q=1", from: "/f?q=2" } },
      ],
    } as Ev) as Ev;
    const b = out.breadcrumbs[0];
    expect(b.data.url).toBe("/api");
    expect(b.data.to).toBe("/s");
    expect(b.data.from).toBe("/f");
    expect(b.message).not.toContain("a@b.com");
  });

  it("AC-3 filters user pii but keeps id", () => {
    const out = scrubEvent({
      user: { id: "u1", email: "a@b.com", ip_address: "1.2.3.4", username: "al" },
    } as Ev) as Ev;
    expect(out.user).toEqual({
      id: "u1",
      email: "[Filtered]",
      ip_address: "[Filtered]",
      username: "[Filtered]",
    });
  });

  it("AC-3 redacts emails in message and exception values", () => {
    const out = scrubEvent({
      message: "fail for a@b.com",
      exception: { values: [{ value: "bad c@d.org input" }] },
    } as Ev) as Ev;
    expect(out.message).not.toContain("a@b.com");
    expect(out.exception.values[0].value).not.toContain("c@d.org");
  });

  it("AC-3 tolerates malformed shapes", () => {
    expect(() =>
      scrubEvent({
        request: "x",
        user: null,
        breadcrumbs: "nope",
        exception: { values: [null, 3] },
        message: 5,
      } as Ev)
    ).not.toThrow();
    expect(() => scrubEvent({ breadcrumbs: [null, { data: "s" }] } as Ev)).not.toThrow();
  });
});
