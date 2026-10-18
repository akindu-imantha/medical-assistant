import { useRef, useState } from "react";
import ProviderDirectory from "./ProviderDirectory";
import DoctorVisitChat from "./DoctorVisitChat";
import { getQuestionError, MAX_QUESTION_LENGTH } from "../utils/appointmentPreparation";
import "./AppointmentPreparation.css";

export default function AppointmentPreparation({ questions, dispatchQuestions, onBack }) {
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
        <span aria-hidden="true">←</span> Back to Explanation
      </button>
      <header className="explanation-header">
        <span className="demo-badge">Demo / Sample Data</span>
        <h1 id="preparation-title">Appointment Preparation</h1>
        <p>Organize what you want to tell a healthcare professional and search health services by district.</p>
        <div className="sample-context">
          <strong>A practice space, not a booking service.</strong>
          <p>Use demonstration questions only; do not enter personal medical information. Nothing here reads your selected report, matches you with a provider, or sends your questions anywhere.</p>
        </div>
      </header>

      <section className="preparation-panel" aria-labelledby="checklist-title">
        <h2 id="checklist-title">Your appointment checklist</h2>
        <p>Check a question when you feel prepared to bring it up. You can uncheck it at any time.</p>
        <p className="preparation-status" role="status">{checkedCount} of {questions.length} questions checked</p>
        <ul className="preparation-checklist">
          {questions.map((question) => (
            <li key={question.id} className={question.checked ? "is-checked" : ""}>
              <label>
                <input type="checkbox" checked={question.checked} onChange={() => dispatchQuestions({ type: "toggle", id: question.id })} />
                <span>{question.text}{question.custom && <small>Your question</small>}</span>
              </label>
              {question.custom && (
                <button className="remove-button" type="button" onClick={() => removeQuestion(question.id)} aria-label={`Remove question: ${question.text}`}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>

        <form className="question-form" onSubmit={addQuestion}>
          <label htmlFor="custom-question">Add your own demonstration question</label>
          <p id="question-help">Up to {MAX_QUESTION_LENGTH} characters. Keep personal or patient details out of this prototype.</p>
          <div className="preparation-input-row">
            <input
              id="custom-question"
              ref={questionInput}
              value={draft}
              onChange={(event) => { setDraft(event.target.value); setError(""); }}
              maxLength={MAX_QUESTION_LENGTH}
              autoComplete="off"
              placeholder="What would I like clarified?"
              aria-describedby="question-help question-error"
              aria-invalid={Boolean(error)}
            />
            <button className="upload-button" type="submit">Add question</button>
          </div>
          <p id="question-error" className="question-error" role="alert">{error}</p>
          <p className="sr-only" role="status">{announcement}</p>
        </form>
        <p className="preparation-memory-note">Your checklist stays in React memory while you move between Reports, the sample explanation, and this page. Home or a refresh clears it. Unsubmitted text is cleared when you leave this page.</p>
      </section>

      <DoctorVisitChat />
      <ProviderDirectory />
      <p className="preparation-disclaimer">This page helps prepare a conversation and find official directories. It does not diagnose, recommend treatment, choose a specialty, or refer you to a provider.</p>
    </section>
  );
}
