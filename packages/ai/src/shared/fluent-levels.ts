import type { CefrLevel } from "@mirelnan/domain";

/**
 * The CEFR levels read as "fluent", the word most job descriptions and visitors use (owner decision, 2026-12-11). Job
 * match's evidence and the chat's prompt both read it, so the two features never disagree on what C1 means.
 */
export const fluentLevels: ReadonlySet<CefrLevel> = new Set(["C1", "C2"]);
