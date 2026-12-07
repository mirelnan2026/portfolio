import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * The package's real ESLint config (ADR 0020), run on probe files that exist only in memory. ESLint starts from the
 * working directory, which is this package when its tests run (`pnpm test`, turbo).
 */
const eslint = new ESLint({
  overrideConfig: {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ["src/*/boundary-probe.ts"] },
      },
    },
  },
});

const rules = new Set(["@typescript-eslint/no-restricted-imports", "no-restricted-syntax"]);

/** Whether importing `from` in the file at `path` breaks the dependency rule, statically or dynamically. */
async function refused(path: string, from: string): Promise<boolean> {
  const results = await Promise.all(
    [
      `import * as probe from "${from}";\nexport const used = probe;\n`,
      `export const load = () => import("${from}");\n`,
    ].map((code) => eslint.lintText(code, { filePath: path })),
  );
  const outcomes = results.map(([result]) => {
    const messages = result?.messages ?? [];
    // A parsing error would hide the rule: fail loudly instead of reading it as allowed.
    expect(messages.filter((message) => message.fatal === true)).toEqual([]);
    return messages.some((message) => rules.has(message.ruleId ?? ""));
  });
  // The static and the dynamic import must agree, or one of the two rules is missing.
  expect(outcomes[0]).toBe(outcomes[1]);
  return outcomes[0] === true;
}

// The first lint builds the TypeScript program: done once here, with room, so each test times only the rule.
beforeAll(async () => {
  await eslint.lintText("export {};\n", { filePath: "src/chat/boundary-probe.ts" });
}, 60_000);

describe("the dependency rule (ADR 0020) in @mirelnan/ai", () => {
  it.each([
    ["src/chat/boundary-probe.ts", "../job-match/schemas"],
    ["src/job-match/boundary-probe.ts", "../cv-tools/cv-tools"],
    ["src/cv-tools/boundary-probe.ts", "../chat/conversation"],
    ["src/shared/boundary-probe.ts", "../job-match/evidence"],
    ["src/chat/boundary-probe.ts", "../../src/job-match/schemas"],
  ])("%s never imports %s", async (path, from) => {
    expect(await refused(path, from)).toBe(true);
  });

  it.each([
    ["src/job-match/boundary-probe.ts", "./schemas"],
    ["src/job-match/boundary-probe.ts", "../shared/tenure-phrase"],
    ["src/cv-tools/boundary-probe.ts", "../shared/tenure-phrase"],
    ["src/chat/boundary-probe.ts", "@mirelnan/domain"],
  ])("%s may import %s", async (path, from) => {
    expect(await refused(path, from)).toBe(false);
  });
});
