import { render, screen } from "@testing-library/react";

import { EmbeddingModelsSection } from "@/app/settings/_components/embedding-models-section";

const modelsResponse = {
  models: [
    {
      id: "tei/bge-m3",
      provider: "tei",
      model_name: "BAAI/bge-m3",
      dimensions: 1024,
      max_input_length: 8192,
      description: "Multilingual embeddings",
      is_default: true,
      is_active: true,
      api_key_configured: true,
    },
  ],
  active_model_id: "tei/bge-m3",
};

describe("EmbeddingModelsSection is read-only", () => {
  it("shows the active model and offers no activate or test control", async () => {
    // The model is fixed at deploy time; stored vectors are vector(1024)
    // BGE-M3, so the UI must never let anyone switch or probe models.
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => modelsResponse });
    render(<EmbeddingModelsSection />);

    expect(await screen.findByText("BAAI/bge-m3")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("1,024 dimensions")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("EmbeddingModelsSection loading", () => {
  it("fetches the model list exactly once on mount", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => modelsResponse });
    render(<EmbeddingModelsSection />);
    await screen.findByText("BAAI/bge-m3");
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledWith("/api/embeddings?endpoint=models");
  });

  it("shows the unavailable message and stops loading when the fetch fails", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => ({}) });
    render(<EmbeddingModelsSection />);
    expect(await screen.findByText(/Couldn't load the embedding models/)).toBeInTheDocument();
    expect(screen.queryByText("BAAI/bge-m3")).not.toBeInTheDocument();
  });
});
