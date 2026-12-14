import { fireEvent, render, screen } from "@testing-library/react";

import { FieldGroupDialog } from "@/components/schema-studio/FieldGroupDialog";
import type { SchemaField } from "@/hooks/schema-editor/types";

function mk(over: Partial<SchemaField>): SchemaField {
  return {
    id: "x",
    session_id: "s",
    field_path: "x",
    field_name: "x",
    field_type: "string",
    is_required: true,
    validation_rules: {},
    visual_metadata: {},
    created_by: "user",
    ...over,
  } as SchemaField;
}

const group = mk({ id: "g1", field_name: "address", field_type: "object", description: "where" });
const child = mk({ id: "c1", field_name: "street", parent_field_id: "g1" });

function dlg(props: { open: boolean; selectedField: SchemaField | null; fields: SchemaField[] }) {
  return <FieldGroupDialog {...props} onOpenChange={() => {}} sessionId="s" onSave={() => {}} />;
}

const nameInput = () => screen.getByLabelText(/Group Name/) as HTMLInputElement;

describe("FieldGroupDialog initialisation", () => {
  it("loads the group being edited when opened", () => {
    render(dlg({ open: true, selectedField: group, fields: [group, child] }));
    expect(nameInput().value).toBe("address");
  });

  it("starts empty when creating a new group", () => {
    render(dlg({ open: true, selectedField: null, fields: [] }));
    expect(nameInput().value).toBe("");
  });

  it("re-initialises on reopen, discarding edits", () => {
    const base = { selectedField: group, fields: [group, child] };
    const { rerender } = render(dlg({ open: true, ...base }));
    fireEvent.change(nameInput(), { target: { value: "edited" } });
    rerender(dlg({ open: false, ...base }));
    rerender(dlg({ open: true, ...base }));
    expect(nameInput().value).toBe("address");
  });

  it("re-initialises when selectedField changes while open", () => {
    const other = mk({ id: "g2", field_name: "party", field_type: "object" });
    const fields = [group, child, other];
    const { rerender } = render(dlg({ open: true, selectedField: group, fields }));
    rerender(dlg({ open: true, selectedField: other, fields }));
    expect(nameInput().value).toBe("party");
  });

  it("re-initialises when the fields array identity changes while open", () => {
    const { rerender } = render(dlg({ open: true, selectedField: group, fields: [group, child] }));
    fireEvent.change(nameInput(), { target: { value: "edited" } });
    rerender(dlg({ open: true, selectedField: group, fields: [group, child] }));
    expect(nameInput().value).toBe("address");
  });

  it("keeps edits across a re-render with identical props", () => {
    const props = { selectedField: group, fields: [group, child] };
    const { rerender } = render(dlg({ open: true, ...props }));
    fireEvent.change(nameInput(), { target: { value: "edited" } });
    rerender(dlg({ open: true, ...props }));
    expect(nameInput().value).toBe("edited");
  });
});
