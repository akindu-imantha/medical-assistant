const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildAnswerHistory, MAX_ANSWER_HISTORY, MAX_ANSWER_LENGTH } = require("../lib/reportFollowUp");

test("keeps earlier Q&A and adds only answered questions", () => {
  const history = buildAnswerHistory(
    [{ question: "Earlier question?", answer: "Earlier answer." }],
    ["Current question?", "Skipped question?"],
    ["Current answer.", "  "],
  );

  assert.deepEqual(history, [
    { question: "Earlier question?", answer: "Earlier answer." },
    { question: "Current question?", answer: "Current answer." },
  ]);
});

test("ignores malformed history and caps retained Q&A", () => {
  const previous = Array.from({ length: MAX_ANSWER_HISTORY + 2 }, (_, index) => ({
    question: `Question ${index}`,
    answer: `Answer ${index}`,
  }));
  previous.push({ question: "Missing answer" }, null);

  const history = buildAnswerHistory(previous, ["New question"], ["New answer"]);

  assert.equal(history.length, MAX_ANSWER_HISTORY);
  assert.deepEqual(history.at(-1), { question: "New question", answer: "New answer" });
});

test("adds optional symptom or injury details to the retained history", () => {
  const history = buildAnswerHistory([], [], [], " Headache started yesterday. ");

  assert.deepEqual(history, [{
    question: "Additional symptom or injury details",
    answer: "Headache started yesterday.",
  }]);
});

test("limits retained symptom details to the answer size limit", () => {
  const history = buildAnswerHistory([], [], [], "x".repeat(MAX_ANSWER_LENGTH + 20));

  assert.equal(history[0].answer.length, MAX_ANSWER_LENGTH);
});
