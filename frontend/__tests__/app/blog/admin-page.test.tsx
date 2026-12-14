import { render, screen, fireEvent, waitFor } from "@testing-library/react";

import BlogAdminPage from "@/app/blog/admin/page";
import { deleteAdminPost, fetchAdminStats, fetchAllAdminPosts } from "@/lib/blog/admin-api";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock("@/lib/logger", () => {
  const log = { error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() };
  return { __esModule: true, logger: log, default: { ...log, child: () => log } };
});
jest.mock("@/lib/blog/admin-api", () => ({
  deleteAdminPost: jest.fn(),
  fetchAllAdminPosts: jest.fn(),
  fetchAdminStats: jest.fn(),
}));
jest.mock("@/components/blog/blog-post-card", () => ({
  BlogPostCard: ({
    post,
    onDelete,
  }: {
    post: { id: string; title: string };
    onDelete: (id: string) => void;
  }) => (
    <article>
      <h2>{post.title}</h2>
      <button onClick={() => onDelete(post.id)}>delete {post.id}</button>
    </article>
  ),
}));

const post = (id: string, title: string, status = "published") => ({
  id,
  slug: id,
  title,
  excerpt: `excerpt of ${title}`,
  author: { name: "A" },
  status,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  tags: [],
  category: "Research",
});

describe("BlogAdminPage derived filtering", () => {
  beforeAll(() => {
    Object.defineProperty(window, "IntersectionObserver", {
      writable: true,
      value: class {
        observe = jest.fn();
        unobserve = jest.fn();
        disconnect = jest.fn();
      },
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    (fetchAllAdminPosts as jest.Mock).mockResolvedValue([
      post("p1", "Alpha ruling"),
      post("p2", "Beta ruling"),
      post("p3", "Gamma draft", "draft"),
    ]);
    (fetchAdminStats as jest.Mock).mockResolvedValue({
      total_posts: 3,
      published: 2,
      drafts: 1,
      scheduled: 0,
      total_views: 0,
      total_likes: 0,
      avg_read_time: 4,
    });
    jest.spyOn(window, "confirm").mockReturnValue(true);
  });

  it("lists every post, then narrows by search without refetching", async () => {
    render(<BlogAdminPage />);
    expect(await screen.findByText("Alpha ruling")).toBeInTheDocument();
    expect(screen.getByText("Gamma draft")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Search posts..."), { target: { value: "beta" } });

    expect(screen.queryByText("Alpha ruling")).not.toBeInTheDocument();
    expect(screen.getByText("Beta ruling")).toBeInTheDocument();
    expect(fetchAllAdminPosts).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByPlaceholderText("Search posts..."), { target: { value: "" } });
    expect(screen.getByText("Alpha ruling")).toBeInTheDocument();
  });

  it("removes a deleted post from the filtered list and keeps the filter applied", async () => {
    (deleteAdminPost as jest.Mock).mockResolvedValue(undefined);
    render(<BlogAdminPage />);
    await screen.findByText("Alpha ruling");

    fireEvent.change(screen.getByPlaceholderText("Search posts..."), { target: { value: "ruling" } });
    fireEvent.click(screen.getByRole("button", { name: "delete p1" }));

    await waitFor(() => expect(screen.queryByText("Alpha ruling")).not.toBeInTheDocument());
    expect(deleteAdminPost).toHaveBeenCalledWith("p1");
    expect(screen.getByText("Beta ruling")).toBeInTheDocument();
    expect(screen.queryByText("Gamma draft")).not.toBeInTheDocument();
  });
});
