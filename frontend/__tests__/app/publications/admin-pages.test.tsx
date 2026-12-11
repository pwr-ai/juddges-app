import { act, render, screen } from "@testing-library/react";
import { Suspense } from "react";

import PublicationsAdminPage from "@/app/publications/admin/page";
import EditPublicationPage from "@/app/publications/admin/[id]/page";
import { getPublication, getPublications } from "@/lib/api/publications";

let mockAuth: { user: { id: string } | null; loading: boolean } = { user: null, loading: false };
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => mockAuth }));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
jest.mock("@/lib/api/publications", () => ({
  getPublications: jest.fn(),
  getPublication: jest.fn(),
  deletePublication: jest.fn(),
}));
jest.mock("@/components/publications/admin/publication-form", () => ({
  PublicationForm: ({ publication }: { publication: { title: string } }) => (
    <div>form for {publication.title}</div>
  ),
}));

const pub = { id: "pub-1", title: "Admin listed publication", status: "published", authors: [], year: 2026 };

describe("PublicationsAdminPage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuth = { user: null, loading: false };
  });

  it("does not fetch until a user is present, then fetches once", async () => {
    (getPublications as jest.Mock).mockResolvedValue([pub]);
    const { rerender } = render(<PublicationsAdminPage />);
    expect(getPublications).not.toHaveBeenCalled();

    mockAuth = { user: { id: "u1" }, loading: false };
    rerender(<PublicationsAdminPage />);

    expect(await screen.findByText("Admin listed publication")).toBeInTheDocument();
    expect(getPublications).toHaveBeenCalledTimes(1);
  });

  it("shows the load error and stops loading when the fetch fails", async () => {
    (getPublications as jest.Mock).mockRejectedValue(new Error("catalog down"));
    mockAuth = { user: { id: "u1" }, loading: false };
    render(<PublicationsAdminPage />);
    expect(await screen.findByText(/catalog down/)).toBeInTheDocument();
  });
});

describe("EditPublicationPage", () => {
  // A stable promise: `use(params)` suspends forever on a fresh one per render.
  const params = Promise.resolve({ id: "pub-1" });
  const renderPage = () =>
    act(async () => {
      render(
        <Suspense fallback={<div>suspended</div>}>
          <EditPublicationPage params={params} />
        </Suspense>,
      );
    });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("loads the publication once the user is known", async () => {
    (getPublication as jest.Mock).mockResolvedValue(pub);
    mockAuth = { user: { id: "u1" }, loading: false };
    await renderPage();
    expect(await screen.findByText("form for Admin listed publication")).toBeInTheDocument();
    expect(getPublication).toHaveBeenCalledWith("pub-1");
  });

  it("does not fetch without a user", async () => {
    mockAuth = { user: null, loading: false };
    await renderPage();
    expect(getPublication).not.toHaveBeenCalled();
  });

  it("shows the error when loading fails", async () => {
    (getPublication as jest.Mock).mockRejectedValue(new Error("not found"));
    mockAuth = { user: { id: "u1" }, loading: false };
    await renderPage();
    expect(await screen.findByText("not found")).toBeInTheDocument();
  });
});
