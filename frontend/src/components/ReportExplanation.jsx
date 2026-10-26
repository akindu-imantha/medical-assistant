import ExplanationSection from "./ExplanationSection";
import MedicalQuestionAssistant from "./MedicalQuestionAssistant";
import { appointmentQuestions, exampleTerms, reportParts, sampleReport } from "../data/sampleExplanation";
import { translate as t } from "../utils/i18n";
import "./ReportExplanation.css";

export default function ReportExplanation({ onBack, onPrepare, language }) {
  return (
    <section className="explanation-view page-width" aria-labelledby="explanation-title">
      <button className="back-button" type="button" onClick={onBack}>
        <span aria-hidden="true">←</span> {t("Back to Reports", language)}
      </button>

      <header className="explanation-header">
        <span className="demo-badge">{t("Demo / Sample Data", language)}</span>
        <h1 id="explanation-title">{t("Report Explanation", language)}</h1>
        <p>{t("A simple guide to the words and sections you might see in a medical report.", language)}</p>
        <div className="sample-context">
          <strong>{t("This is a fictional, prewritten example.", language)}</strong>
          <p>{t("Every example below is fixed demonstration content. It is not an explanation of your selected file. No file has been read, uploaded, or analyzed.", language)}</p>
        </div>
      </header>

      <div className="explanation-sections">
        <ExplanationSection id="report-overview" number="01" title={t("What a medical report contains", language)}>
          <p className="section-introduction">A medical report records information from an examination or test. Its layout can vary. These examples show how the information may be organized.</p>
          <dl className="sample-document">
            <div><dt>Example title</dt><dd>{sampleReport.title}</dd></div>
            <div><dt>Sample identifier</dt><dd>{sampleReport.identifier}</dd></div>
            <div><dt>Fictional source</dt><dd>{sampleReport.source}</dd></div>
          </dl>
          <div className="report-parts">
            {reportParts.map((part) => (
              <article key={part.title}>
                <h3>{part.title}</h3>
                <p>{part.description}</p>
              </article>
            ))}
          </div>
        </ExplanationSection>

        <ExplanationSection id="example-terminology" number="02" title={t("Medical terminology, in everyday language", language)}>
          <p className="section-introduction">These general definitions explain example words, without interpreting anyone’s health or test results.</p>
          <dl className="terminology-grid">
            {exampleTerms.map(({ term, meaning }) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </ExplanationSection>

        <MedicalQuestionAssistant language={language} />

        <ExplanationSection id="appointment-questions" number="03" title={t("Questions for a healthcare professional", language)}>
          <p className="section-introduction">Use these general conversation starters to ask for clearer explanations.</p>
          <ul className="appointment-questions">
            {appointmentQuestions.map((question) => <li key={question}>{question}</li>)}
          </ul>
          <div className="preparation-link">
            <p className="section-introduction">Build a personal question checklist and explore a fictional provider directory. No booking is available.</p>
            <button className="secondary-button" type="button" onClick={onPrepare}>
              Appointment Preparation
            </button>
          </div>
        </ExplanationSection>

        <ExplanationSection id="educational-disclaimer" number="04" title={t("For education, not clinical decisions", language)}>
          <p className="section-introduction">This fictional sample is for educational information only. It is not a substitute for professional medical advice, diagnosis, or treatment.</p>
          <p className="section-introduction">It provides no patient-specific interpretation, result assessment, diagnosis, treatment recommendation, or referral recommendation. A qualified healthcare professional can discuss an actual report in its full context.</p>
        </ExplanationSection>
      </div>
    </section>
  );
}
