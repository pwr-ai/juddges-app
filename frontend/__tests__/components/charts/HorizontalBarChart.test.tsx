import { render } from "@testing-library/react";
import React from "react";

// AC-1: capture the trace handed to Plotly instead of rendering it.
const mockTraces: Record<string, unknown>[] = [];
jest.mock("next/dynamic", () => () => {
  const Stub = (props: { data: Record<string, unknown>[] }) => {
    mockTraces.push(props.data[0]);
    return null;
  };
  return Stub;
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { HorizontalBarChart } = require("@/components/charts/HorizontalBarChart");

const items = [{ name: "a", count: 60.5 }, { name: "b", count: 1200 }];

describe("HorizontalBarChart valueSuffix", () => {
  beforeEach(() => { mockTraces.length = 0; });

  // AC-1
  it("appends the suffix to the hovertemplate and outside text", () => {
    render(<HorizontalBarChart items={items} color="#000" showCounts valueSuffix="%" />);
    const t = mockTraces[0];
    expect(t.hovertemplate).toBe("%{y}: %{x:,}%<extra></extra>");
    for (const text of t.text as string[]) expect(text.endsWith("%")).toBe(true);
  });

  // AC-1
  it("leaves hovertemplate and text unchanged without the prop", () => {
    render(<HorizontalBarChart items={items} color="#000" showCounts />);
    const t = mockTraces[0];
    expect(t.hovertemplate).toBe("%{y}: %{x:,}<extra></extra>");
    expect(t.text).toEqual([1200, 60.5].map((n) => n.toLocaleString()));
  });
});
