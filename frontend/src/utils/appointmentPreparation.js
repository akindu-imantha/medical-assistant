import { preparationQuestions } from "../data/appointmentPreparation.js";

export const MAX_QUESTION_LENGTH = 240;

export function createChecklist() {
  return preparationQuestions.map((text, index) => ({
    id: `general-${index}`,
    text,
    checked: false,
    custom: false,
  }));
}

export function getQuestionError(text, questions) {
  const trimmed = text.trim();
  if (!trimmed) return "Enter a question before adding it.";
  if (trimmed.length > MAX_QUESTION_LENGTH) return "Keep your question to 240 characters or fewer.";
  if (questions.some((question) => question.text.toLowerCase() === trimmed.toLowerCase())) {
    return "That question is already on your checklist.";
  }
  return "";
}

// Pure updates keep checkbox and custom-question behavior easy to follow.
export function checklistReducer(questions, action) {
  switch (action.type) {
    case "toggle":
      return questions.map((question) => question.id === action.id
        ? { ...question, checked: !question.checked }
        : question);
    case "add":
      if (getQuestionError(action.text, questions)) return questions;
      return [...questions, { id: action.id, text: action.text.trim(), checked: false, custom: true }];
    case "remove":
      return questions.filter((question) => question.id !== action.id || !question.custom);
    default:
      return questions;
  }
}

export function filterProviders(providers, search) {
  const query = search.trim().toLowerCase();
  return providers.filter((provider) =>
    provider.name.toLowerCase().includes(query) || provider.clinic.toLowerCase().includes(query));
}
