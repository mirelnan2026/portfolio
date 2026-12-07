import { readdirSync } from "node:fs";
import { basename } from "node:path";

/**
 * One-way dependencies between slices (ADR 0020): a folder per feature or capability, none importing another, and
 * shared folders importing none of them. What two slices need moves down into a shared folder. Used by `apps/web`
 * (features) and `packages/ai` (capabilities).
 *
 * Each slice gets one block refusing the other slices, by alias and by relative path, as static imports, type
 * imports and re-exports (`@typescript-eslint/no-restricted-imports`) and as dynamic `import()`, which that rule does
 * not see (`no-restricted-syntax`). A rule of its own, so it never replaces the core `no-restricted-imports` list of a
 * preset. A relative path is matched by its text: a slice's own subfolder named like another slice would be flagged,
 * so slice names are not reused as subfolder names.
 */

const rule = "@typescript-eslint/no-restricted-imports";

/**
 * The folders under `directory`, so a new slice is covered the day it is created.
 * @param {string | URL} directory
 * @param {{ except?: readonly string[] }} [options] folders that are not slices (a shared folder)
 * @returns {string[]}
 */
export function folderNames(directory, { except = [] } = {}) {
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !except.includes(entry.name))
    .map((entry) => entry.name)
    .toSorted();
}

/** @param {string} name */
const escaped = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * @typedef {object} SliceBoundaries
 * @property {string} slicesDir where the slices live, relative to the config (`src/features`, `src`)
 * @property {readonly string[]} slices the slice folders (from `folderNames`)
 * @property {string} [alias] the import alias of `slicesDir`, if there is one (`@/features`)
 * @property {readonly string[]} sharedDirs the folders that must import no slice (`src/lib`)
 * @property {{ slice: string; shared: string }} messages the fix each refusal suggests
 */

/**
 * @param {SliceBoundaries} options
 * @returns {{ files: string[]; rules: Record<string, import("eslint").Linter.RuleEntry> }[]}
 */
export function sliceBoundaries({ slicesDir, slices, alias, sharedDirs, messages }) {
  const relative = (names) => `^(\\.\\./)+${names}(/|$)`;
  const aliased = (names) => (alias === undefined ? [] : [`^${escaped(alias)}/${names}(/|$)`]);

  const perSlice = slices.flatMap((slice) => {
    const others = slices.filter((other) => other !== slice).map(escaped);
    if (others.length === 0) return [];
    const names = `(${others.join("|")})`;
    // `../chat`, and the same through the slices' own folder, however far up the path goes first:
    // `../../features/chat`, `../../../src/features/chat`, `../../src/chat`.
    const throughParent = `^(\\.\\./)+([^/]+/)*${escaped(basename(slicesDir))}/${names}(/|$)`;
    return [
      refused(
        [`${slicesDir}/${slice}/**`],
        [...aliased(names), relative(names), throughParent],
        messages.slice,
      ),
    ];
  });

  if (sharedDirs.length === 0 || slices.length === 0) return perSlice;
  // From a shared folder, a slice is reached through the slices' folder (`../features/chat`) or, when the slices sit
  // next to it, directly (`../chat`).
  const all = `(${slices.map(escaped).join("|")})`;
  const parent = basename(slicesDir);
  const fromShared = [
    ...(alias === undefined ? [] : [`^${escaped(alias)}(/|$)`]),
    sharedDirs.some((dir) => dir.startsWith(`${slicesDir}/`))
      ? relative(all)
      : relative(escaped(parent)),
  ];
  return [
    ...perSlice,
    refused(
      sharedDirs.map((dir) => `${dir}/**`),
      fromShared,
      messages.shared,
    ),
  ];
}

/**
 * One block: the paths matching `regexes` are refused in `files`.
 * @param {string[]} files
 * @param {string[]} regexes
 * @param {string} message
 */
function refused(files, regexes, message) {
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
