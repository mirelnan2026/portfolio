import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";
import { folderNames, sliceBoundaries } from "@mirelnan/eslint-config/slice-boundaries";

const rule = "@typescript-eslint/no-restricted-imports";

/**
 * The web app's real ESLint config, run on probe files that exist only in memory: the type-aware parser accepts them
 * through `allowDefaultProject`. Each probe imports one path; the test reads whether the boundary rule fired.
 */
const eslint = new ESLint({
  cwd: import.meta.dirname,
  overrideConfig: {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: [
            "src/features/*/boundary-probe.ts",
            "src/features/*/components/boundary-probe.tsx",
            "src/*/boundary-probe.ts",
            "src/components/layout/boundary-probe.tsx",
          ],
        },
      },
    },
  },
});

/** Whether importing `from` in the file at `path` breaks the dependency rule. */
function refused(path: string, from: string): Promise<boolean> {
  return refusedCode(path, `import * as probe from "${from}";\nexport const used = probe;\n`);
}

/** Whether `code` in the file at `path` breaks the dependency rule. */
async function refusedCode(path: string, code: string): Promise<boolean> {
  const [result] = await eslint.lintText(code, { filePath: path });
  const messages = result?.messages ?? [];
  // A parsing error would hide the rule: fail loudly instead of reading it as allowed.
  expect(messages.filter((message) => message.fatal === true)).toEqual([]);
  return messages.some(
    (message) => message.ruleId === rule || message.ruleId === "no-restricted-syntax",
  );
}

const inJobMatch = "src/features/job-match/boundary-probe.ts";

// The first lint builds the TypeScript program (several seconds on a busy CI runner or under turbo, beside tsc and
// ESLint); done once here, with room, so each test times only the rule.
beforeAll(async () => {
  await eslint.lintText("export {};\n", { filePath: inJobMatch });
}, 60_000);

describe("the dependency rule (ADR 0020), a feature", () => {
  it.each([
    ["by alias", "@/features/chat/messages"],
    ["by relative path", "../chat/messages"],
    ["a feature's folder itself", "@/features/portfolio"],
    ["from deeper down", "../../chat/messages"],
    ["through the features folder", "../../features/chat/messages"],
    ["through the source folder", "../../../src/features/chat/messages"],
  ])("never imports another feature %s", async (_how, from) => {
    expect(await refused(inJobMatch, from)).toBe(true);
  });

  it.each([
    [
      "a type-only import",
      'import type { ChatReply } from "@/features/chat/client";\nexport type X = ChatReply;\n',
    ],
    ["a re-export", 'export { chatErrors } from "../chat/messages";\n'],
    ["a re-export of everything", 'export * from "@/features/chat/messages";\n'],
    ["a dynamic import", 'export const load = () => import("@/features/chat/messages");\n'],
    [
      "a dynamic import by relative path",
      'export const load = () => import("../chat/messages");\n',
    ],
  ])("never reaches another feature through %s", async (_how, code) => {
    expect(await refusedCode(inJobMatch, code)).toBe(true);
  });

  it("may load its own files dynamically", async () => {
    expect(await refusedCode(inJobMatch, 'export const load = () => import("./messages");\n')).toBe(
      false,
    );
  });

  it("never imports another feature from its components either", async () => {
    expect(
      await refused("src/features/chat/components/boundary-probe.tsx", "../../portfolio/format"),
    ).toBe(true);
  });

  it("never imports another feature, whichever feature it is", async () => {
    expect(
      await refused("src/features/chat/boundary-probe.ts", "@/features/job-match/contract"),
    ).toBe(true);
    expect(await refused("src/features/portfolio/boundary-probe.ts", "../chat/messages")).toBe(
      true,
    );
  });

  it.each([
    ["its own files", "./messages"],
    ["its own files by alias", "@/features/job-match/messages"],
    ["the shared server folder", "../../server/model-pricing"],
    ["the shared lib folder", "@/lib/site"],
    ["shared components", "@/components/card"],
    ["a package", "@mirelnan/domain"],
  ])("may import %s", async (_what, from) => {
    expect(await refused(inJobMatch, from)).toBe(false);
  });
});

describe("the dependency rule (ADR 0020), a shared folder", () => {
  it.each([
    ["src/components/layout/boundary-probe.tsx", "@/features/chat/chat-open"],
    ["src/components/boundary-probe.ts", "../features/portfolio/format"],
    ["src/lib/boundary-probe.ts", "@/features/job-match/messages"],
  ])("%s never imports a feature (%s)", async (path, from) => {
    expect(await refused(path, from)).toBe(true);
  });

  it("never loads a feature dynamically either", async () => {
    expect(
      await refusedCode(
        "src/lib/boundary-probe.ts",
        'export const load = () => import("@/features/chat/messages");\n',
      ),
    ).toBe(true);
  });

  it("may import another shared folder", async () => {
    expect(await refused("src/components/boundary-probe.ts", "@/lib/site")).toBe(false);
  });
});

describe("sliceBoundaries", () => {
  const messages = { slice: "slice", shared: "shared" };
  const web = (slices: readonly string[]) =>
    sliceBoundaries({
      slicesDir: "src/features",
      slices,
      alias: "@/features",
      sharedDirs: ["src/components", "src/lib"],
      messages,
    });

  /** Whether the block for `files` refuses `path`, statically or as a dynamic import. */
  function blocks(configs: ReturnType<typeof web>, files: string, path: string) {
    const block = configs.find((config) => config.files.includes(files));
    const entry = block?.rules[rule];
    const options = (Array.isArray(entry) ? entry[1] : undefined) as
      { patterns: { regex: string }[] } | undefined;
    return (options?.patterns ?? []).some(({ regex }) => new RegExp(regex).test(path));
  }

  it("covers every feature folder, so a new feature gets the rule the day it is created", () => {
    const features = folderNames(new URL("./src/features", import.meta.url));
    expect(features).toEqual(["chat", "job-match", "mcp", "portfolio"]);
    const covered = web(features).flatMap((config) => config.files);
    for (const feature of features) expect(covered).toContain(`src/features/${feature}/**`);
  });

  it("leaves out the folders named in except", () => {
    expect(folderNames(new URL("./src", import.meta.url), { except: ["features"] })).not.toContain(
      "features",
    );
  });

  it("does not flag a feature whose name only starts like another's", () => {
    const configs = web(["chat", "chat-history"]);
    expect(blocks(configs, "src/features/chat/**", "@/features/chat-history/x")).toBe(true);
    expect(blocks(configs, "src/features/chat/**", "@/features/chat-historyx/x")).toBe(false);
  });

  it("gives a lone feature no block of its own: there is no other feature to keep out", () => {
    expect(web(["chat"]).map((config) => config.files)).toEqual([
      ["src/components/**", "src/lib/**"],
    ]);
  });

  it("keeps a shared folder next to the slices (packages/ai) from reaching any of them", () => {
    const configs = sliceBoundaries({
      slicesDir: "src",
      slices: ["chat", "job-match"],
      sharedDirs: ["src/shared"],
      messages,
    });
    expect(blocks(configs, "src/shared/**", "../job-match/schemas")).toBe(true);
    expect(blocks(configs, "src/shared/**", "./tenure-phrase")).toBe(false);
    // No alias: a capability is reached only by relative path.
    expect(blocks(configs, "src/chat/**", "../job-match/schemas")).toBe(true);
    expect(blocks(configs, "src/chat/**", "../shared/tenure-phrase")).toBe(false);
  });
});
