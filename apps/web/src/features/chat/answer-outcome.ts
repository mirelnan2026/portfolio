/**
 * What kind of reply an answer is, read from the answer alone (never the question), for the chat's counters: how
 * often the chat answers from the CV, and how often a visitor asks for something it does not hold.
 */
export type AnswerOutcome =
  "answered" | "not-in-cv" | "confidential" | "not-a-question" | "off-topic";

/** The prompt's fixed replies, word for word: `answer-outcome.test.ts` checks the prompt still asks for them. */
export const confidentialReply =
  "That's covered by a confidentiality agreement, so I can describe the shape of the problem instead.";
export const notAQuestionOpening = "I didn't catch a question there.";

/** The prompt asks for one sentence that says it only answers about Mirel's experience; the evaluations show this opening. */
const offTopicOpening = /^I only answer questions about Mirel's\b/i;

/** The formula for a missing fact, as the evaluations accept it ("Vue is not in the CV.", "Neither X nor Y is in the CV."). */
const notInCv = /\bnot in the CV\b|\bneither\b[^.]*\bnor\b[^.]*\bis in the CV\b/i;

/**
 * The outcome of one answer. The fixed replies first, then the formula: an answer with a missing part ("Kubernetes is
 * not in the CV. The cloud tools it lists are AWS and Vercel.") counts as not-in-cv, since a visitor asked for
 * something the CV lacks. A paraphrase of the formula ("The CV does not mention Vue") counts as answered.
 */
export function answerOutcome(answer: string): AnswerOutcome {
  const text = answer.trim();
  if (text === confidentialReply) {
    return "confidential";
  }
  if (text.startsWith(notAQuestionOpening)) {
    return "not-a-question";
  }
  if (offTopicOpening.test(text)) {
    return "off-topic";
  }
  if (notInCv.test(text)) {
    return "not-in-cv";
  }
  return "answered";
}
