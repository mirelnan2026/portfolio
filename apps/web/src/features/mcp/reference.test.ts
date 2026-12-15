import { cvToolDefinitions, cvToolNames } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import { toolReference } from "./reference";

describe("toolReference", () => {
  it("documents every tool the server registers, in its order, with the chat's descriptions", () => {
    const reference = toolReference(cvToolDefinitions);
    expect(reference.map(({ name }) => name)).toEqual(cvToolNames);
    expect(reference.map(({ description }) => description)).toEqual(
      cvToolDefinitions.map(({ description }) => description),
    );
  });

  it("lists each input with its type, whether it is required and its limits in words", () => {
    const byName = new Map(toolReference(cvToolDefinitions).map((tool) => [tool.name, tool]));
    expect(byName.get("get_profile")?.parameters).toEqual([]);
    expect(byName.get("search_cv")?.parameters).toEqual([
      { name: "query", type: "string", required: true, limits: ["1 to 200 characters"] },
    ]);
    expect(byName.get("get_experience")?.parameters).toEqual([
      {
        name: "slug",
        type: "string",
        required: true,
        limits: ["at most 64 characters", "pattern ^[a-z0-9]+(?:-[a-z0-9]+)*$"],
      },
    ]);
  });

  it("reads an optional input, a minimum alone and a schema it does not expect without guessing", () => {
    const [tool] = toolReference([
      {
        name: "example",
        description: "An example.",
        input_schema: {
          type: "object",
          properties: { note: { type: "string", minLength: 3 }, odd: "not a schema", any: {} },
          required: ["missing"],
        },
      },
    ]);
    expect(tool?.parameters).toEqual([
      { name: "note", type: "string", required: false, limits: ["at least 3 characters"] },
      { name: "any", type: "any", required: false, limits: [] },
    ]);
  });

  it("gives no inputs for a schema without properties", () => {
    const [tool] = toolReference([{ name: "bare", description: "Bare.", input_schema: {} }]);
    expect(tool?.parameters).toEqual([]);
  });
});
