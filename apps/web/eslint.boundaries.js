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
      {
        files: [`src/features/${feature}/**`],
        rules: {
          [rule]: [
            "error",
            {
              patterns: [
                { regex: `^@/features/${names}(/|$)`, message: featureMessage },
                { regex: `^(\\.\\./)+${names}(/|$)`, message: featureMessage },
              ],
            },
          ],
        },
      },
    ];
  });
  return [
    ...perFeature,
    {
      files: ["src/components/**", "src/lib/**"],
      rules: {
        [rule]: [
          "error",
          {
            patterns: [
              { regex: "^@/features(/|$)", message: sharedMessage },
              { regex: "^(\\.\\./)+features(/|$)", message: sharedMessage },
            ],
          },
        ],
      },
    },
  ];
}
