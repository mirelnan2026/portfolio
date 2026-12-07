import { readdirSync } from "node:fs";

/**
 * The web app's dependency rule (ADR 0020): `app` → `features` → `components` / `server` / `lib` → packages, one way.
 * A feature never imports another feature, and the shared folders never import a feature: what two features need
 * moves down into a shared folder. Checked by `@typescript-eslint/no-restricted-imports` (type imports included),
 * a rule of its own, so it never replaces the core rule's list of forbidden drivers.
 */

const rule = "@typescript-eslint/no-restricted-imports";

const featureMessage =
  "A feature never imports another (ADR 0020): move what both need to server/, lib/ or components/, or pass it in through a slot from app/.";
const sharedMessage =
  "Shared folders never import a feature (ADR 0020): the feature imports the shared code, not the other way round.";

/**
 * The feature folders under `src/features`, so a new feature is covered the day it is created.
 * @param {string | URL} directory
 * @returns {string[]}
 */
export function featureNames(directory) {
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted();
}

/** @param {string} name */
const escaped = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * One block per feature, forbidding the others by alias (`@/features/chat/…`) and by relative path (`../chat/…`,
 * `../../chat/…`), and one block for the shared folders. A relative path is matched by its text: a feature's own
 * subfolder named like another feature would be flagged too, so feature names are not reused as subfolder names.
 * @param {readonly string[]} features
 * @returns {{ files: string[]; rules: Record<string, import("eslint").Linter.RuleEntry> }[]}
 */
export function boundaryConfigs(features) {
  const perFeature = features.flatMap((feature) => {
    const others = features.filter((other) => other !== feature).map(escaped);
    if (others.length === 0) return [];
    const names = `(${others.join("|")})`;
    return [
      restricted(
        [`src/features/${feature}/**`],
        [`^@/features/${names}(/|$)`, `^(\\.\\./)+${names}(/|$)`],
        featureMessage,
      ),
    ];
  });
  return [
    ...perFeature,
    restricted(
      ["src/components/**", "src/lib/**"],
      ["^@/features(/|$)", "^(\\.\\./)+features(/|$)"],
      sharedMessage,
    ),
  ];
}

/**
 * One block: the paths matching `regexes` are refused in `files`, as static imports and re-exports (type-only
 * included) and as dynamic `import()`, which `no-restricted-imports` does not see.
 * @param {string[]} files
 * @param {string[]} regexes
 * @param {string} message
 * @returns {{ files: string[]; rules: Record<string, import("eslint").Linter.RuleEntry> }}
 */
function restricted(files, regexes, message) {
  // An esquery regex ends at the first "/", so the slashes are written as \x2F.
  const selectors = regexes.map(
    (regex) => `ImportExpression > Literal.source[value=/${regex.replaceAll("/", "\\x2F")}/]`,
  );
  return {
    files,
    rules: {
      [rule]: ["error", { patterns: regexes.map((regex) => ({ regex, message })) }],
      "no-restricted-syntax": ["error", ...selectors.map((selector) => ({ selector, message }))],
    },
  };
}
