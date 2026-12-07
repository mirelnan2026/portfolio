import type { Linter } from "eslint";

/** The folders under `directory`, sorted, without the ones in `except` (a shared folder). */
export function folderNames(
  directory: string | URL,
  options?: { except?: readonly string[] },
): string[];

export interface SliceBoundaries {
  /** Where the slices live, relative to the config (`src/features`, `src`). */
  slicesDir: string;
  /** The slice folders, from `folderNames`. */
  slices: readonly string[];
  /** The import alias of `slicesDir`, if there is one (`@/features`). */
  alias?: string;
  /** The folders that must import no slice (`src/lib`). */
  sharedDirs: readonly string[];
  /** The fix each refusal suggests. */
  messages: { slice: string; shared: string };
}

export interface BoundaryBlock {
  files: string[];
  rules: Record<string, Linter.RuleEntry>;
}

/** One block per slice refusing the others, and one refusing every slice in the shared folders. */
export function sliceBoundaries(options: SliceBoundaries): BoundaryBlock[];
