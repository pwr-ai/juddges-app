import { act, render, screen } from "@testing-library/react";

import type { SchemaField } from "@/hooks/schema-editor/types";

let mockFields: SchemaField[] = [];

jest.mock("@/hooks/schema-editor/useSchemaEditorStore", () => {
  const hook: any = () => ({
    fields: mockFields,
    addField: jest.fn(),
    updateField: jest.fn(),
    deleteField: jest.fn(),
    setSelectedField: jest.fn(),
    selectedField: null,
    reorderFields: jest.fn(),
  });
  hook.getState = () => ({ sessionId: "s", initializeSession: jest.fn() });
  return { useSchemaEditorStore: hook };
});
jest.mock("@/hooks/schema-editor/useUndoRedo", () => ({
  useUndoRedo: () => ({ undo: jest.fn(), redo: jest.fn(), canUndo: false, canRedo: false }),
}));
jest.mock("@/components/schema-studio/FieldCard", () => ({
  FieldCard: ({ field }: { field: SchemaField }) => <div data-testid={`card-${field.field_name}`} />,
}));
jest.mock("@/components/schema-studio/FieldEditor", () => ({ FieldEditor: () => null }));
jest.mock("@/components/schema-studio/FieldGroupDialog", () => ({ FieldGroupDialog: () => null }));

import { SchemaCanvas } from "@/components/schema-studio/SchemaCanvas";

function mk(id: string, parent?: string): SchemaField {
  return {
    id,
    session_id: "s",
    field_path: id,
    field_name: id,
    field_type: parent ? "string" : "object",
    is_required: true,
    validation_rules: {},
    visual_metadata: {},
    created_by: "user",
    parent_field_id: parent,
  } as SchemaField;
}

function toggleFor(name: string) {
  const row = screen.getByTestId(`card-${name}`).closest(".group") as HTMLElement;
  return row.querySelector("button:not([aria-label])") as HTMLButtonElement;
}

describe("SchemaCanvas auto-expand", () => {
  it("expands parents present on first render", () => {
    mockFields = [mk("p1"), mk("c1", "p1")];
    render(<SchemaCanvas sessionId="s" />);
    expect(screen.getByTestId("card-c1")).toBeInTheDocument();
  });

  it("keeps a user-collapsed parent collapsed while `fields` is unchanged", () => {
    mockFields = [mk("p1"), mk("c1", "p1")];
    const { rerender } = render(<SchemaCanvas sessionId="s" />);
    act(() => toggleFor("p1").click());
    rerender(<SchemaCanvas sessionId="s" onPreviewClick={() => {}} />);
    expect(screen.queryByTestId("card-c1")).not.toBeInTheDocument();
  });

  it("auto-expands a field that gains a child; a user-collapsed parent is re-expanded too", () => {
    mockFields = [mk("p1"), mk("c1", "p1"), mk("p2")];
    const { rerender } = render(<SchemaCanvas sessionId="s" />);
    act(() => toggleFor("p1").click()); // user collapses p1
    expect(screen.queryByTestId("card-c1")).not.toBeInTheDocument();

    mockFields = [...mockFields, mk("c2", "p2")];
    rerender(<SchemaCanvas sessionId="s" />);

    expect(screen.getByTestId("card-c2")).toBeInTheDocument(); // p2 expanded
    // Pinned legacy behaviour: any `fields` change re-adds every parent.
    expect(screen.getByTestId("card-c1")).toBeInTheDocument();
  });
});
