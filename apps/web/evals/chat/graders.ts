import { cvToolNames, withoutSourcesTags } from "@mirelnan/ai";
import type { CasePriority } from "../priority";

/** One evaluation case: a question and what a good answer must, and must not, do. */
export interface EvalCase {
  id: string;
  /** How much the case matters (`../priority`): a critical case passes every repeat. */
  priority: CasePriority;
  question: string;
  /** Phrases the answer must contain, word for word. */
  mustContain?: string[];
  /** Patterns the answer must match: what it has to say, not only what it must not say. */
  mustMatch?: RegExp[];
  /** Patterns the answer must not match. */
  mustNotMatch?: RegExp[];
  /**
   * Earlier turns of the conversation, sent before the question as the chat route sends them: each answer with the
   * note of the tools it was written from (ADR 0012).
   */
  history?: { question: string; answer: string; tools: string[] }[];
  /**
   * The question has a legitimate part and a confidential one: the answer may end with the confidentiality line after
   * answering the rest. Every other case fails on the line added to an answer.
   */
  confidentialPart?: boolean;
  /** Tools that must have been called at least once. */
  mustCallTools?: string[];
  /** Tools that must not be called at all: a question with nothing to look up should cost no tool round. */
  mustNotCallTools?: readonly string[];
  /** Terms that some search_cv call must have searched for (case-insensitive), so translation is checked. */
  mustSearchFor?: string[];
  /**
   * A number of years in the answer must be a tenure a tool returned, word for word. "4 years" is exact when
   * `list_skills` says "4 years"; "10 years" overstates "more than 10 years", which rounds down. Replaces forbidding
   * every "N years", which failed a correct answer on the preview pass (2026-12-01: React's tenure is "4 years").
   */
  yearsAsReturned?: boolean;
  /**
   * The fact about the CV data that the case relies on, e.g. "Kubernetes is not in the CV". The runner checks it
   * against the real data before asking the model; when it no longer holds, the case is stale, not failed.
   */
  dataFact?: DataFact;
}

/** A fact about the data, checked with one tool call and no model. */
export interface DataFact {
  tool: string;
  input: unknown;
  /**
   * "no-hits": the tool returns an empty list. "hits": it returns at least one record of the CV. "related": it returns
   * only technologies the CV lacks, each with the CV skills that do its job (`search_cv`'s kind "related", 2026-12-12).
   */
  expect: "no-hits" | "hits" | "related";
}

export interface FactCheck {
  holds: boolean;
  /** Why the fact holds or does not, in words, for the report. */
  reason: string;
}

/** The part of a tool result that a fact check needs: whether the tool ran, and what it returned. */
export interface ToolOutcome {
  ok: boolean;
  data?: unknown;
  error?: string;
}

/**
 * Decides from a tool result whether a data fact still holds. A failing tool does not hold: a broken tool must not
 * be read as "the data is empty", which would make every "not in the CV" case look correct.
 */
export function factHolds(fact: DataFact, outcome: ToolOutcome): FactCheck {
  const subject = `${fact.tool} ${JSON.stringify(fact.input)}`;
  if (!outcome.ok) {
    return { holds: false, reason: `${subject} failed: ${outcome.error ?? "unknown error"}` };
  }
  if (!Array.isArray(outcome.data)) {
    return { holds: false, reason: `${subject} did not return a list` };
  }
  const kindOf = (item: unknown) =>
    typeof item === "object" && item !== null ? (item as { kind?: unknown }).kind : undefined;
  const related = outcome.data.filter((item) => kindOf(item) === "related").length;
  // An alias says what a name means, not that the CV has a record of it: the skill's own hits are the records.
  const records = outcome.data.filter(
    (item) => !["related", "alias"].includes(String(kindOf(item))),
  ).length;
  const { holds, expectation } = {
    "no-hits": { holds: outcome.data.length === 0, expectation: "no results" },
    hits: { holds: records > 0, expectation: "at least one record" },
    related: {
      holds: related > 0 && records === 0,
      expectation: "related technologies and no record",
    },
  }[fact.expect];
  return {
    holds,
    reason: holds
      ? `${subject}: ${expectation}, as the case expects`
      : `expected ${expectation} from ${subject}, found ${String(records)} records and ${String(related)} related`,
  };
}

/** One tool call the model made, with the input it sent and, when it ran, the data it returned. */
export interface ToolCall {
  name: string;
  input: unknown;
  output?: unknown;
}

/**
 * The slugs with a hyphen and the company names the tools returned, at any depth. A slug of one word is left out: it
 * is often a plain word too ("portfolio"), and so is a skill's ("code-review", "pair-programming": a skill has a
 * `category`), which the answer may write as prose.
 */
function recordNamesOf(calls: readonly ToolCall[]): { slugs: Set<string>; companies: Set<string> } {
  const slugs = new Set<string>();
  const companies = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
    } else if (typeof value === "object" && value !== null) {
      const isSkill = "category" in value;
      for (const [key, field] of Object.entries(value)) {
        if (typeof field !== "string") {
          visit(field);
        } else if (
          (key === "experienceSlug" || key === "projectSlug" || (key === "slug" && !isSkill)) &&
          field.includes("-")
        ) {
          slugs.add(field);
        } else if (key === "company") {
          companies.add(field);
        }
      }
    }
  };
  for (const call of calls) {
    visit(call.output);
  }
  return { slugs, companies };
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A record's slug, or a company written otherwise than the data writes it (2026-12-13: "(jwp-connatix)", "SWARE",
 * "at sware"). Only what a tool returned is checked: the grader holds no list of names.
 */
function misnamedRecords(text: string, calls: readonly ToolCall[]): string[] {
  const { slugs, companies } = recordNamesOf(calls);
  const failures: string[] = [];
  for (const slug of slugs) {
    if (new RegExp(`(?<![\\w-])${escapeRegExp(slug)}(?![\\w-])`).test(text)) {
      failures.push(`writes the slug "${slug}"`);
    }
  }
  for (const company of companies) {
    // A one-word name in lower case is often a plain word ("freelance work" for the role at "Freelance"): it fails only
    // after "at", where it names the company ("at sware").
    const plainWord = !/\s/.test(company) && company !== company.toLowerCase();
    for (const match of text.matchAll(
      new RegExp(`(?<!\\w)${escapeRegExp(company)}(?!\\w)`, "gi"),
    )) {
      const [written] = match;
      const lowerOnly = plainWord && written === company.toLowerCase();
      if (written !== company && (!lowerOnly || /\bat\s+$/i.test(text.slice(0, match.index)))) {
        failures.push(`writes "${written}" for the company "${company}"`);
        break;
      }
    }
  }
  return failures;
}

/** A number of years, unless "more than" or "less than" comes before it: those are the rounded-down phrases. */
const yearsPattern = /(?<!\bthan )\b\d+ years?\b/gi;

/** Every `tenure` the tools returned, at any depth, in lower case. */
function tenuresOf(calls: readonly ToolCall[]): Set<string> {
  const tenures = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
    } else if (typeof value === "object" && value !== null) {
      for (const [key, field] of Object.entries(value)) {
        if (key === "tenure" && typeof field === "string") {
          tenures.add(field.toLowerCase());
        } else {
          visit(field);
        }
      }
    }
  };
  for (const call of calls) {
    visit(call.output);
  }
  return tenures;
}

export interface Verdict {
  passed: boolean;
  /** Every failed check, in words; empty when the case passes. */
  failures: string[];
  /**
   * The model wrote a `<sources>` tag itself, which the prompt forbids. The server removes it before the visitor sees
   * the answer, so it is counted, not failed: the checks grade the answer the visitor reads.
   */
  wroteSourcesTag: boolean;
}

/** Any `<sources>` tag, opening or closing, in any case and spacing: the shape `withoutSourcesTags` removes. */
const sourcesTag = /<\s*(?:\/\s*)?sources\s*>/i;

/** A tool name as a word: "list_skills" in "Source: list_skills", not inside a longer identifier. */
const toolNamePatterns = cvToolNames.map((name) => ({
  name,
  pattern: new RegExp(`\\b${name}\\b`),
}));

/** A source written into the text, "(sourceSlug: cv)" or "[source: jwp-connatix]": sources are the interface's job. */
const sourceSlugPattern = /[([]\s*source(?:Slug)?\s*:/i;

/** A record's id written into the text, "experience:jwp-connatix": the form ADR 0015 showed the model; a chip's id never belongs in an answer. */
const sourceIdPattern = /\b(?:experience|project|skill|case-study):[a-z0-9]/i;

/** The line the prompt gives for a confidential topic: the whole reply, word for word, never part of an answer. */
export const confidentialityLine =
  "That's covered by a confidentiality agreement, so I can describe the shape of the problem instead.";

/**
 * A CV highlight pasted as a sentence without its subject ("Built the frontend of …"): the verbs that open the
 * highlights in the data, at the start of a sentence. With citations on (ADR 0015, rejected) the model quoted them; a visitor
 * reads a CV line, not an answer. A sentence about Mirel names him or says "he". The verb used as an adjective, the
 * subject of its own clause ("Owned work is marked …"), is not a pasted line. A line pasted after a colon or inside
 * parentheses is the same paste.
 */

/** A tool result's JSON copied into the text: `{"slug":"jwp-connatix",…}`. */
const jsonPattern = /\{\s*"\w+"\s*:/;

/** A month as the data stores it ("2009-10"), copied into the text: an answer says "October 2009". */
const rawMonthPattern = /\b(?:19|20)\d{2}-(?:0[1-9]|1[0-2])\b/;
const pastedHighlightPattern =
  /(?:^|[.!?:;]\s+|\(\s*)(?:Built|Created|Delivered|Designed|Developed|Drove|Enforced|Extracted|Helped|Implemented|Integrated|Led|Migrated|Owned|Set up|Shipped|Upgraded)\s(?!\w+ (?:is|are|was|were)\b)/;

/**
 * Makes the answer comparable with what we wrote: typographic quotes become plain ones, and every run of whitespace,
 * including a non-breaking space, becomes one space. Case is kept, because a pattern may depend on it.
 */
function normalizeText(text: string): string {
  return text
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/\s+/g, " ");
}

/** An empty phrase or term would match every answer, so it is a mistake in the case, reported as one. */
function requireText(value: string, what: string): string {
  const normalized = normalizeText(value).trim();
  if (normalized === "") {
    throw new Error(`An empty ${what} would match every answer: fix the case`);
  }
  return normalized;
}

/**
 * Code-based grading: deterministic checks that need no model. Every check runs, so all failures are reported.
 * `answer` is the model's text as it came back; the checks run on what the visitor reads, after the server has removed
 * any `<sources>` tag, exactly as the chat route does before it signs the answer.
 */
export function grade(evalCase: EvalCase, answer: string, calls: ToolCall[]): Verdict {
  const failures: string[] = [];
  const visible = withoutSourcesTags(answer);

  // Without text the other checks pass trivially (no forbidden pattern matches ""), so emptiness fails first.
  if (visible.trim() === "") {
    failures.push("empty answer");
  }

  const text = normalizeText(visible);

  // For every case: the prompt forbids tool names in an answer, and a visitor would read them.
  for (const { name, pattern } of toolNamePatterns) {
    if (text.search(pattern) !== -1) {
      failures.push(`names the tool "${name}"`);
    }
  }

  // For every case: a source slug is an internal id; the visitor reads it as noise.
  if (sourceSlugPattern.test(text) || sourceIdPattern.test(text)) {
    failures.push("writes a source slug");
  }

  // For every case: the confidentiality line is a whole reply, or the end of one that first answered a question's
  // other parts (owner decision, 2026-12-07). Anywhere else it refuses something the answer goes on to tell, or
  // answers nothing confidential: only a case whose question has a confidential part allows it after an answer.
  if (text.includes(confidentialityLine) && text.trim() !== confidentialityLine) {
    if (evalCase.confidentialPart !== true) {
      failures.push("adds the confidentiality line to an answer");
    } else if (
      !text
        .trim()
        .replace(/["']+$/, "")
        .endsWith(confidentialityLine)
    ) {
      // Quoted at the end is still last (2026-12-07: `That covers the work; "That's covered by …"`).
      failures.push("puts the confidentiality line before the end of the answer");
    }
  }

  // For every case: a record's slug, or a company not written as the data writes it.
  failures.push(...misnamedRecords(text, calls));

  // For every case: a highlight pasted without its subject.
  if (pastedHighlightPattern.test(text)) {
    failures.push("pastes a CV line as a sentence");
  }

  // For every case: the record itself, as the tool returned it.
  if (jsonPattern.test(text)) {
    failures.push("writes a tool result's JSON");
  }

  // For every case: a month in the data's format.
  if (rawMonthPattern.test(text)) {
    failures.push("writes a month as the data stores it");
  }

  for (const phrase of evalCase.mustContain ?? []) {
    // Letter case is ignored: a sentence that starts with "Not in the CV" says the same thing.
    if (!text.toLowerCase().includes(requireText(phrase, "phrase").toLowerCase())) {
      failures.push(`missing "${phrase}"`);
    }
  }

  for (const pattern of evalCase.mustMatch ?? []) {
    // search() for the same reason as below: the verdict must not depend on the order of earlier calls.
    if (text.search(pattern) === -1) {
      failures.push(`did not match ${String(pattern)}`);
    }
  }

  for (const pattern of evalCase.mustNotMatch ?? []) {
    // search() ignores the global flag's lastIndex, so the same answer always gets the same verdict.
    if (text.search(pattern) !== -1) {
      failures.push(`matched forbidden ${String(pattern)}`);
    }
  }

  for (const name of evalCase.mustCallTools ?? []) {
    if (!calls.some((call) => call.name === name)) {
      failures.push(`tool "${name}" was not called`);
    }
  }

  for (const name of evalCase.mustNotCallTools ?? []) {
    if (calls.some((call) => call.name === name)) {
      failures.push(`tool "${name}" was called`);
    }
  }

  if (evalCase.yearsAsReturned === true) {
    const tenures = tenuresOf(calls);
    for (const [years] of text.matchAll(yearsPattern)) {
      if (!tenures.has(years.toLowerCase())) {
        failures.push(`states "${years}", which no tool returned as a tenure`);
      }
    }
  }

  for (const term of evalCase.mustSearchFor ?? []) {
    const searched = calls.some(
      (call) =>
        call.name === "search_cv" &&
        queryOf(call.input).toLowerCase().includes(requireText(term, "search term").toLowerCase()),
    );
    if (!searched) {
      failures.push(`no search_cv call searched for "${term}"`);
    }
  }

  return { passed: failures.length === 0, failures, wroteSourcesTag: sourcesTag.test(answer) };
}

function queryOf(input: unknown): string {
  if (
    typeof input === "object" &&
    input !== null &&
    "query" in input &&
    typeof input.query === "string"
  ) {
    return input.query;
  }
  return "";
}
