// The chat: what it accepts, its system prompt, the sources note and the source chips.
export { chatConversationSchema, chatLimits } from "./chat/conversation";
export type { ChatConversation, ChatMessage } from "./chat/conversation";
export { withSourcesNote, withoutSourcesTags } from "./chat/sources-note";
export { answerSources, returnedSources } from "./chat/answer-sources";
export type { SourceCatalog, ToolOutput } from "./chat/answer-sources";

export { buildChatPrompt } from "./chat/prompt";

// The CV tools, shared by the chat and the MCP server.
export { cvToolInputSchemas, cvToolNames, runCvTool } from "./cv-tools/cv-tools";
export type { CvRepositories, ToolResult } from "./cv-tools/cv-tools";
export { cvToolDefinitions } from "./cv-tools/tool-definitions";
export type { ToolDefinition } from "./cv-tools/tool-definitions";

// Job match: extract (schemas, cleaning, prompt, merge), then match (evidence, prompt, check).
export {
  extractResultSchema,
  jobMatchLimits,
  matchLevels,
  matchResultSchema,
  requirementImportances,
  requirementKinds,
} from "./job-match/schemas";
export type {
  ExtractedRequirement,
  ExtractResult,
  MatchLevel,
  MatchResult,
  RequirementImportance,
  RequirementKind,
  RequirementMatch,
} from "./job-match/schemas";
export { cleanDescription, descriptionLimits } from "./job-match/clean-description";
export { buildExtractPrompt, extractUserMessage } from "./job-match/extract-prompt";
export { mergeRequirements } from "./job-match/merge-requirements";
export { buildEvidence, careerEvidenceId, loadEvidence } from "./job-match/evidence";
export type {
  BuiltEvidence,
  EvidenceData,
  EvidenceItem,
  EvidenceList,
  EvidenceRepositories,
  EvidenceView,
} from "./job-match/evidence";
export { buildMatchPrompt, matchUserMessage } from "./job-match/match-prompt";
export { checkMatch, matchRules, withRequirementIds } from "./job-match/check-match";
export type {
  CheckedMatch,
  MatchCheck,
  MatchCheckFailure,
  MatchRule,
  SentRequirement,
  YearsCheck,
} from "./job-match/check-match";
