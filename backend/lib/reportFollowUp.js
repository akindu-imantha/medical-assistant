const MAX_ANSWER_HISTORY = 15;
const MAX_ANSWER_LENGTH = 500;

function buildAnswerHistory(previousHistory, questions, answers, additionalContext = "") {
  const history = Array.isArray(previousHistory)
    ? previousHistory
      .filter((item) => item && typeof item.question === "string" && typeof item.answer === "string")
      .map((item) => ({ question: item.question.trim().slice(0, MAX_ANSWER_LENGTH), answer: item.answer.trim().slice(0, MAX_ANSWER_LENGTH) }))
      .filter((item) => item.question && item.answer)
    : [];
  const newAnswers = answers
    .map((answer, index) => ({
      question: typeof questions[index] === "string" ? questions[index].trim().slice(0, MAX_ANSWER_LENGTH) : "",
      answer: answer.trim().slice(0, MAX_ANSWER_LENGTH),
    }))
    .filter((item) => item.question && item.answer);
  const context = typeof additionalContext === "string" ? additionalContext.trim().slice(0, MAX_ANSWER_LENGTH) : "";
  if (context) newAnswers.push({ question: "Additional symptom or injury details", answer: context });

  return [...history, ...newAnswers].slice(-MAX_ANSWER_HISTORY);
}

module.exports = { buildAnswerHistory, MAX_ANSWER_HISTORY, MAX_ANSWER_LENGTH };
