import { useLayoutEffect, useReducer, useRef, useState } from "react";
import ReportActions from "./ReportActions";
import { readTabValue, writeTabValue } from "../utils/tabSession";
import OfficialHealthDirectories from "./OfficialHealthDirectories";
import DoctorVisitChat from "./DoctorVisitChat";
import { checklistReducer, createChecklist, getQuestionError, MAX_QUESTION_LENGTH } from "../utils/appointmentPreparation";
import { translate as t } from "../utils/i18n";
import "./AppointmentPreparation.css";

export default function AppointmentPreparation({ onBack, onClear, language }) {
  const [questions, dispatchQuestions] = useReducer(checklistReducer, null, () => readTabValue("checklist", createChecklist()));
  const [draft, setDraft] = useState(() => readTabValue("questionDraft", ""));
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const questionInput = useRef(null);
  const checkedCount = questions.filter((question) => question.checked).length;

  useLayoutEffect(() => {
    writeTabValue("checklist", questions);
  }, [questions]);

  useLayoutEffect(() => {
    writeTabValue("questionDraft", draft);
  }, [draft]);

  function addQuestion(event) {
    event.preventDefault();
    const validationError = getQuestionError(draft, questions);
    setError(validationError);
    if (validationError) {
      questionInput.current.focus();
      return;
    }
    dispatchQuestions({ type: "add", id: `custom-${crypto.randomUUID()}`, text: draft });
    setDraft("");
    setAnnouncement(t("Your question was added to the checklist.", language));
    questionInput.current.focus();
  }

  function removeQuestion(id) {
    dispatchQuestions({ type: "remove", id });
    setAnnouncement(t("Your custom question was removed.", language));
    questionInput.current.focus();
  }

  return (
    <section className="preparation-view page-width" aria-labelledby="preparation-title">
      <ReportActions onBack={onBack} backLabel="Back to Reports" onClear={onClear} language={language} />
      <header className="explanation-header">
        <h1 id="preparation-title">{t("Appointment Preparation", language)}</h1>
        <p>{t("Make a simple plan for your visit: what to bring, what to ask, and what next steps to confirm.", language)}</p>
        <div className="preparation-privacy">
          <strong>{t("Your checklist stays in this browser tab.", language)}</strong>
          <p>{t("Checklist items stay on this device. Do not enter names, contact details, or real patient records.", language)}</p>
        </div>
      </header>

      <section className="preparation-panel" aria-labelledby="checklist-title">
        <h2 id="checklist-title">{t("Get ready for your visit", language)}</h2>
        <p>{t("Tick an item when it is ready. These prompts are general reminders, not medical advice.", language)}</p>
        <p className="preparation-status" role="status">{checkedCount} / {questions.length} {t("items ready", language)}</p>
        <ul className="preparation-checklist">
          {questions.map((question) => (
            <li key={question.id} className={question.checked ? "is-checked" : ""}>
              <label>
                <input type="checkbox" checked={question.checked} onChange={() => dispatchQuestions({ type: "toggle", id: question.id })} />
                <span>{question.custom ? question.text : t(question.text, language)}{question.custom && <small>{t("Your question", language)}</small>}</span>
              </label>
              {question.custom && (
                <button className="remove-button" type="button" onClick={() => removeQuestion(question.id)} aria-label={`${t("Remove question:", language)} ${question.text}`}>
                  {t("Remove", language)}
                </button>
              )}
            </li>
          ))}
        </ul>

        <form className="question-form" onSubmit={addQuestion}>
          <label htmlFor="custom-question">{t("Add a question to discuss", language)}</label>
          <p id="question-help">{t("Up to 240 characters. Do not include names, identifying details, or real report text.", language)}</p>
          <div className="preparation-input-row">
            <input
              id="custom-question"
              ref={questionInput}
              value={draft}
              onChange={(event) => { setDraft(event.target.value); setError(""); }}
              maxLength={MAX_QUESTION_LENGTH}
              autoComplete="off"
              placeholder={t("What would I like my clinician to explain?", language)}
              aria-describedby="question-help question-error"
              aria-invalid={Boolean(error)}
            />
            <button className="upload-button" type="submit">{t("Add question", language)}</button>
          </div>
          <p id="question-error" className="question-error" role="alert">{t(error, language)}</p>
          <p className="sr-only" role="status">{announcement}</p>
        </form>
        <p className="preparation-memory-note">{t("Refresh keeps your checklist. Clear it with your report or close this tab to end the session.", language)}</p>
      </section>

      <DoctorVisitChat language={language} />
      <OfficialHealthDirectories language={language} />
      <p className="preparation-disclaimer">{t("This page helps you organize a conversation. It does not diagnose, recommend treatment, book appointments, or refer you to a provider.", language)}</p>
    </section>
  );
}
