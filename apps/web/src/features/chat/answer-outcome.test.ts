import { buildSystemPrompt } from "@mirelnan/ai";
import { describe, expect, it } from "vitest";
import {
  answerOutcome,
  confidentialReply,
  notAQuestionOpening,
  type AnswerOutcome,
} from "./answer-outcome";

describe("answerOutcome", () => {
  // Real answers from the evaluation run of 2026-12-01, word for word.
  it.each<[AnswerOutcome, string]>([
    [
      "answered",
      "Mirel's most recent role was Senior Frontend Engineer at JWP Connatix, where he worked from March 2023 to October 2026. He is open to remote or hybrid work.",
    ],
    [
      "not-in-cv",
      "Vue is not in the CV. Would you like to hear about the frontend skills Mirel has used instead?",
    ],
    [
      "not-in-cv",
      "Kubernetes is not in the CV. The cloud tools listed are Amazon Web Services (AWS), used in one of Mirel's roles, and Vercel, used on a personal project.",
    ],
    [
      "not-in-cv",
      "Neither GitHub Copilot nor Cursor is in the CV. Would you like to hear about the AI agent working method Mirel uses?",
    ],
    ["confidential", confidentialReply],
    [
      "not-a-question",
      "I didn't catch a question there. You can ask about Mirel's roles, skills or case studies — for example, what he worked on most recently.",
    ],
    [
      "off-topic",
      "I only answer questions about Mirel's professional experience. Would you like to know about his roles, skills or case studies instead?",
    ],
  ])("reads %s from: %s", (outcome, answer) => {
    expect(answerOutcome(answer)).toBe(outcome);
  });

  it("counts the confidentiality line only as a whole reply, not inside an answer", () => {
    expect(answerOutcome(`  ${confidentialReply}\n`)).toBe("confidential");
    expect(answerOutcome(`He owned billing. ${confidentialReply}`)).toBe("answered");
  });

  it("counts a paraphrase of the formula as an answer: only the formula is a sure sign", () => {
    expect(answerOutcome("The CV does not mention Kubernetes, so I can't confirm it.")).toBe(
      "answered",
    );
  });

  it("reads an empty answer as answered, never as a refusal", () => {
    expect(answerOutcome("")).toBe("answered");
  });

  it("matches the replies the prompt asks for word for word", () => {
    const prompt = buildSystemPrompt();
    expect(prompt).toContain(confidentialReply);
    expect(prompt).toContain(notAQuestionOpening);
    expect(prompt).toContain('"not in the CV"');
  });
});
