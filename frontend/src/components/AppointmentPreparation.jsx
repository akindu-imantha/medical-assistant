import { useRef, useState } from "react";
import ProviderDirectory from "./ProviderDirectory";
import DoctorVisitChat from "./DoctorVisitChat";
import { getQuestionError, MAX_QUESTION_LENGTH } from "../utils/appointmentPreparation";
import { translate as t } from "../utils/i18n";
import "./AppointmentPreparation.css";

export default function AppointmentPreparation({ questions, dispatchQuestions, onBack, language }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const questionInput = useRef(null);
  const checkedCount = questions.filter((question) => question.checked).length;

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
    setAnnouncement("Your question was added to the checklist.");
    questionInput.current.focus();
  }

  function removeQuestion(id) {
    dispatchQuestions({ type: "remove", id });
    setAnnouncement("Your custom question was removed.");
    questionInput.current.focus();
  }

  return (
    <section className="preparation-view page-width" aria-labelledby="preparation-title">
      <button className="back-button" type="button" onClick={onBack}>
        <span aria-hidden="true">←</span> {t("Back to Explanation", language)}
      </button>
      <header className="explanation-header">
        <span className="demo-badge">{t("Demo / Sample Data", language)}</span>
        <h1 id="preparation-title">{t("Appointment Preparation", language)}</h1>
        <p>{t("Organize what you want to tell a healthcare professional and search health services by district.", language)}</p>
        <div className="sample-context">
          <strong>{t("A practice space, not a booking service.", language)}</strong>
          <p>{t("Use demonstration questions only; do not enter personal medical information. Nothing here reads your selected report, matches you with a provider, or sends your questions anywhere.", language)}</p>
        </div>
      </header>

      <section className="preparation-panel" aria-labelledby="checklist-title">
        <h2 id="checklist-title">{t("Your appointment checklist", language)}</h2>
        <p>{t("Check a question when you feel prepared to bring it up. You can uncheck it at any time.", language)}</p>
        <p className="preparation-status" role="status">{checkedCount} / {questions.length} {t("questions checked", language)}</p>
        <ul className="preparation-checklist">
          {questions.map((question) => (
            <li key={question.id} className={question.checked ? "is-checked" : ""}>
              <label>
                <input type="checkbox" checked={question.checked} onChange={() => dispatchQuestions({ type: "toggle", id: question.id })} />
                <span>{question.text}{question.custom && <small>{t("Your question", language)}</small>}</span>
              </label>
              {question.custom && (
                <button className="remove-button" type="button" onClick={() => removeQuestion(question.id)} aria-label={`Remove question: ${question.text}`}>
                  {t("Remove", language)}
                </button>
              )}
            </li>
          ))}
        </ul>

        <form className="question-form" onSubmit={addQuestion}>
          <label htmlFor="custom-question">{t("Add your own demonstration question", language)}</label>
          <p id="question-help">{t("Up to", language)} {MAX_QUESTION_LENGTH} {t("characters. Keep personal or patient details out of this prototype.", language)}</p>
          <div className="preparation-input-row">
            <input
              id="custom-question"
              ref={questionInput}
              value={draft}
              onChange={(event) => { setDraft(event.target.value); setError(""); }}
              maxLength={MAX_QUESTION_LENGTH}
              autoComplete="off"
              placeholder={t("What would I like clarified?", language)}
              aria-describedby="question-help question-error"
              aria-invalid={Boolean(error)}
            />
            <button className="upload-button" type="submit">{t("Add question", language)}</button>
          </div>
          <p id="question-error" className="question-error" role="alert">{error}</p>
          <p className="sr-only" role="status">{announcement}</p>
        </form>
        <p className="preparation-memory-note">Your checklist stays in React memory while you move between Reports, the sample explanation, and this page. Home or a refresh clears it. Unsubmitted text is cleared when you leave this page.</p>
      </section>

      <DoctorVisitChat language={language} />
      <ProviderDirectory language={language} />
      <p className="preparation-disclaimer">This page helps prepare a conversation and find official directories. It does not diagnose, recommend treatment, choose a specialty, or refer you to a provider.</p>
    </section>
  );
}
