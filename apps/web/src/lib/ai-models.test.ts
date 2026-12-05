import { describe, expect, it } from "vitest";
import { AI_PROVIDERS, RETIRED_MODELS, describeModel } from "./ai-models";

describe("AI models", () => {
  it("explains the automatic choice", () => {
    expect(describeModel("gemini", "auto")).toBe("Automatic: gemini-3.8-flash, and gemini-3.5-flash-lite for quick steps");
  });

  it("says when a saved model was retired and what is used instead", () => {
    expect(describeModel("groq", "meta-llama/llama-4-scout-17b-16e-instruct")).toBe(
      "meta-llama/llama-4-scout-17b-16e-instruct, retired by the provider, so the agents use openai/gpt-oss-120b",
    );
    expect(describeModel("gemini", "gemini-3.8-flash")).toBe("gemini-3.8-flash");
  });

  it("never offers a retired model", () => {
    for (const p of Object.values(AI_PROVIDERS)) {
      for (const m of [p.main, p.light, ...p.models]) expect(RETIRED_MODELS[m]).toBeUndefined();
    }
  });
});
