import { cvToolDefinitions, cvToolNames, runCvTool, type CvRepositories } from "@mirelnan/ai";
import type { CaseStudy, Experience, Profile, Skill, WorkflowStep } from "@mirelnan/domain";
import { Client } from "@modelcontextprotocol/client";
import { type CallToolResult, InMemoryTransport } from "@modelcontextprotocol/server";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createMcpServer, mcpServerInfo, type McpServerDeps } from "./server";

const period = (start: string, end: string | null) => ({ start, end });

const profile: Profile = {
  name: "Mirel Nan",
  headline: "Senior Frontend Engineer",
  intro: "Senior Frontend Engineer working with Angular and React.",
  summary: "Senior Frontend Engineer working with Angular and React. Spec-driven delivery.",
  location: "Bucharest, Romania",
  availability: "Open to remote roles",
  email: "owner@example.com",
  linkedinUrl: "https://www.linkedin.com/in/example",
  competencies: [],
  interests: [],
  sourceSlug: "cv",
};

// Ongoing, so a skill's tenure depends on the clock the server is given.
const current: Experience = {
  slug: "acme",
  company: "Acme",
  role: "Senior Frontend Engineer",
  employmentType: "contract",
  workMode: "remote",
  location: null,
  period: period("2024-01", null),
  phases: [],
  highlights: [
    {
      body: "Built the billing screens in React.",
      ownership: "owned",
      featured: null,
      phaseSlug: null,
      sourceSlug: "cv",
    },
  ],
  skills: [{ skillSlug: "react", phaseSlug: null, contextNote: null, sourceSlug: "cv" }],
  products: [{ productSlug: "acme-portal", phaseSlug: null }],
  sourceSlug: "cv",
};

const skills: Skill[] = [{ slug: "react", name: "React", category: "frontend", sourceSlug: "cv" }];

const caseStudy: CaseStudy = {
  slug: "billing",
  title: "Billing screens",
  context: "Billing needed its own screens.",
  approach: "Built them on the shared kit.",
  outcome: "Shipped on time.",
  whatItShows: "Care with money.",
  about: { kind: "experience", experienceSlug: "acme", phaseSlug: null },
  url: null,
  skillSlugs: ["react"],
  sourceSlug: "cv",
};

const workflow: WorkflowStep[] = [
  { slug: "specify", title: "Specify", body: "I write the spec first.", sourceSlug: "cv" },
];

function fakeRepos(): CvRepositories {
  return {
    profile: { get: () => Promise.resolve(profile) },
    experiences: {
      list: () => Promise.resolve([current]),
      getBySlug: (slug) => Promise.resolve(slug === current.slug ? current : null),
    },
    projects: { list: () => Promise.resolve([]), getBySlug: () => Promise.resolve(null) },
    skills: { list: () => Promise.resolve(skills) },
    caseStudies: {
      list: () => Promise.resolve([caseStudy]),
      getBySlug: (slug) => Promise.resolve(slug === caseStudy.slug ? caseStudy : null),
    },
    workflow: { list: () => Promise.resolve(workflow) },
    languages: { list: () => Promise.resolve([]) },
    education: { list: () => Promise.resolve([]) },
  };
}

/** Every port fails the test when touched. */
function throwingRepos(): CvRepositories {
  const boom = (): never => {
    throw new Error("A repository was read");
  };
  const port = { list: boom, getBySlug: boom, get: boom };
  return {
    profile: port,
    experiences: port,
    projects: port,
    skills: port,
    caseStudies: port,
    workflow: port,
    languages: port,
    education: port,
  };
}

const deps = (overrides: Partial<McpServerDeps> = {}): McpServerDeps => ({
  repos: fakeRepos(),
  now: () => new Date("2026-11-15T12:00:00Z"),
  reportError: () => undefined,
  recordTool: () => undefined,
  ...overrides,
});

/** A real MCP client talking to the server over the SDK's in-memory transport: the whole protocol, no HTTP. */
async function connect(serverDeps: McpServerDeps = deps()): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createMcpServer(serverDeps).connect(serverSide);
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(clientSide);
  onTestFinished(() => client.close());
  return client;
}

function textOf(result: CallToolResult): string {
  const [block, ...rest] = result.content;
  expect(rest).toEqual([]);
  if (block?.type !== "text") throw new Error("Expected one text block");
  return block.text;
}

/** One valid input per tool, each reading something the fake repositories have. */
const inputs: Record<(typeof cvToolNames)[number], Record<string, unknown>> = {
  get_profile: {},
  list_experiences: {},
  get_experience: { slug: "acme" },
  search_cv: { query: "billing" },
  list_skills: {},
  list_case_studies: {},
  get_case_study: { slug: "billing" },
  get_workflow: {},
};

describe("MCP server", () => {
  it("names itself and tells the client's model to answer from the tools only", async () => {
    const client = await connect();
    expect(client.getServerVersion()).toMatchObject(mcpServerInfo);
    expect(client.getInstructions()).toContain("https://mirelnan.dev");
    expect(client.getInstructions()).toContain("not in the CV");
  });

  it("lists the chat's eight tools, with its descriptions and input schemas, all read-only", async () => {
    const { tools } = await (await connect()).listTools();
    expect(tools.map((tool) => tool.name)).toEqual(cvToolNames);
    for (const tool of tools) {
      const chat = cvToolDefinitions.find((definition) => definition.name === tool.name);
      expect(tool.description).toBe(chat?.description);
      const { $schema: _schema, ...inputSchema } = tool.inputSchema;
      expect(inputSchema).toEqual(chat?.input_schema);
      expect(tool.annotations).toEqual({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      });
    }
  });

  it("exposes nothing but the CV tools: no prompts or resources yet, nothing about products", async () => {
    const client = await connect();
    expect(client.getServerCapabilities()?.prompts).toBeUndefined();
    expect(client.getServerCapabilities()?.resources).toBeUndefined();
    const { tools } = await client.listTools();
    expect(JSON.stringify(tools)).not.toMatch(/product/i);
  });

  it.each(cvToolNames)(
    "answers %s with the JSON runCvTool returns, as for the chat",
    async (name) => {
      const repos = fakeRepos();
      const client = await connect(deps({ repos }));
      const result = await client.callTool({ name, arguments: inputs[name] });
      const expected = await runCvTool(name, inputs[name], repos, "2026-11");
      if (!expected.ok) throw new Error(`The fixture has no answer for ${name}`);
      expect(result.isError).toBeFalsy();
      expect(JSON.parse(textOf(result))).toEqual(expected.data);
    },
  );

  it("counts a skill's tenure up to the month of each call, from the injected clock", async () => {
    const now = vi.fn(() => new Date("2025-12-15T12:00:00Z"));
    const client = await connect(deps({ now }));
    const early = textOf(await client.callTool({ name: "list_skills", arguments: {} }));
    now.mockReturnValue(new Date("2027-06-15T12:00:00Z"));
    const later = textOf(await client.callTool({ name: "list_skills", arguments: {} }));
    expect(JSON.parse(early)).toEqual([
      expect.objectContaining({ slug: "react", tenure: "2 years" }),
    ]);
    expect(JSON.parse(later)).toEqual([
      expect.objectContaining({ slug: "react", tenure: "more than 3 years" }),
    ]);
  });

  it("answers an unknown slug with a not_found tool error", async () => {
    const client = await connect();
    const result = await client.callTool({
      name: "get_experience",
      arguments: { slug: "nowhere" },
    });
    expect(result.isError).toBe(true);
    expect(JSON.parse(textOf(result))).toEqual({ error: "not_found" });
  });

  it.each([
    ["a slug in the wrong shape", "get_experience", { slug: "Not A Slug" }],
    ["a missing argument", "get_case_study", {}],
    ["an argument the tool does not take", "get_profile", { extra: true }],
    ["an empty search", "search_cv", { query: "   " }],
    ["a search over 200 characters", "search_cv", { query: "a".repeat(201) }],
  ])("rejects %s as a tool error, before any read", async (_case, name, args) => {
    // The repositories throw when read: a read would come back as "unavailable" and be reported.
    const reportError = vi.fn();
    const client = await connect(deps({ repos: throwingRepos(), reportError }));
    const result = await client.callTool({ name, arguments: args });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/^Input validation error: /);
    expect(reportError).not.toHaveBeenCalled();
  });

  it("counts no call the SDK refused before the tool ran", async () => {
    const recordTool = vi.fn();
    const client = await connect(deps({ recordTool }));
    await client.callTool({ name: "get_experience", arguments: { slug: "Not A Slug" } });
    await client.callTool({ name: "list_products", arguments: {} }).catch(() => undefined);
    expect(recordTool).not.toHaveBeenCalled();
  });

  it("runs a tool that takes no input when the client sends no arguments", async () => {
    const result = await (await connect()).callTool({ name: "get_workflow" });
    expect(JSON.parse(textOf(result))).toEqual(workflow);
  });

  it("refuses a tool it does not have, products included", async () => {
    const client = await connect(deps({ repos: throwingRepos() }));
    await expect(client.callTool({ name: "list_products", arguments: {} })).rejects.toThrow(
      /not found/,
    );
  });

  it("answers a failed read with a fixed word and reports the error, never its message", async () => {
    const error = new Error("connect ECONNREFUSED 10.0.0.1:5432");
    const reportError = vi.fn();
    const repos = { ...fakeRepos(), profile: { get: () => Promise.reject(error) } };
    const client = await connect(deps({ repos, reportError }));
    const result = await client.callTool({ name: "get_profile", arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(JSON.stringify({ error: "unavailable" }));
    expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
  });
});

describe("createMcpServer, counting the tool calls", () => {
  it("counts each call by tool and how it ended, never its input", async () => {
    const recordTool = vi.fn();
    const repos = { ...fakeRepos(), profile: { get: () => Promise.reject(new Error("down")) } };
    const client = await connect(deps({ repos, recordTool }));
    await client.callTool({ name: "search_cv", arguments: { query: "angular" } });
    await client.callTool({ name: "get_experience", arguments: { slug: "nowhere" } });
    await client.callTool({ name: "get_profile", arguments: {} });
    expect(recordTool.mock.calls).toEqual([
      ["search_cv", "ok"],
      ["get_experience", "not_found"],
      ["get_profile", "unavailable"],
    ]);
  });
});
