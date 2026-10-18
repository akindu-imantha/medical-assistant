import { useEffect, useRef, useState } from "react";
import { formatFileSize, getReportFileError, REPORT_FILE_ACCEPT } from "../utils/reportFile";
import { translate as t } from "../utils/i18n";
import "./UploadReport.css";

const analysisSections = {
  si: [["summary", "වාර්තාවේ සාරාංශය"], ["terms", "පරීක්ෂණ සහ වෛද්‍ය වචන"], ["printed_flags", "වාර්තාවේ සලකුණු කර ඇති අගයන්"], ["unclear", "පැහැදිලි නොවන හෝ නොමැති තොරතුරු"], ["questions_for_doctor", "වෛද්‍යවරයාගෙන් විමසිය හැකි ප්‍රශ්න"]],
  en: [["summary", "Report summary"], ["terms", "Tests and medical terms"], ["printed_flags", "Values flagged in the report"], ["unclear", "Unclear or missing information"], ["questions_for_doctor", "Questions to ask a healthcare professional"]],
  singlish: [["summary", "Report eke saranshaya"], ["terms", "Tests saha medical wachana"], ["printed_flags", "Report eke mark karala thiyana agayan"], ["unclear", "Therum ganna amarui hari adu thorathuru"], ["questions_for_doctor", "Healthcare professional gen ahanna puluwan prashna"]],
};

function toPointList(value, fallback) {
  const points = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/\n+|(?<=[.!?])\s+(?=[A-Z\u0D80-\u0DFF])/u)
      : [];
  const cleaned = points.filter((point) => typeof point === "string").map((point) => point.replace(/^[-•*\s]+/, "").trim()).filter(Boolean);
  return cleaned.length ? cleaned : [fallback];
}

function UploadReport({ selectedFile, onFileChange, onBack, onViewSample, language }) {
  // ReportsView holds the in-memory selection while the sample is open.
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [consent, setConsent] = useState(false);
  const [analysisLanguage, setAnalysisLanguage] = useState(language);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [analysisError, setAnalysisError] = useState("");
  const [followUpAnswers, setFollowUpAnswers] = useState([]);
  const [isUpdatingAnalysis, setIsUpdatingAnalysis] = useState(false);
  const [providerDistrict, setProviderDistrict] = useState("Colombo");
  const [providers, setProviders] = useState(null);
  const [providerError, setProviderError] = useState("");
  const inputRef = useRef(null);
  const browseRef = useRef(null);
  const dragDepth = useRef(0);

  useEffect(() => {
    setAnalysisLanguage(language);
    if (analysis) {
      setAnalysis(null);
      setFollowUpAnswers([]);
      setAnalysisError(t("Language changed. Analyze the report again to see the explanation in the selected language.", language));
    }
  }, [language]);

  function handleAnalysisLanguageChange(nextLanguage) {
    setAnalysisLanguage(nextLanguage);
    if (analysis) {
      setAnalysis(null);
      setFollowUpAnswers([]);
      setAnalysisError(t("Language changed. Analyze the report again to see the explanation in the selected language.", nextLanguage));
    }
  }

  function selectFiles(files) {
    setAnnouncement("");
    if (files.length !== 1) {
      setError("Choose one report at a time.");
      return;
    }

    const file = files[0];
    const validationError = getReportFileError(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    onFileChange(file);
    setConsent(false);
    setAnalysis("");
    setAnalysisError("");
    setError("");
    setAnnouncement(`${file.name} selected. It will stay on this device unless you choose to analyze it.`);
  }

  function handleInputChange(event) {
    // Canceling the picker leaves the current selection unchanged.
    if (event.target.files.length > 0) selectFiles(event.target.files);
    // Allow choosing the same file again after removal or a validation error.
    event.target.value = "";
  }

  function handleDragEnter(event) {
    event.preventDefault();
    dragDepth.current += 1;
    setIsDragging(true);
  }

  function handleDragLeave(event) {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setIsDragging(false);
  }

  function handleDrop(event) {
    event.preventDefault();
    dragDepth.current = 0;
    setIsDragging(false);
    selectFiles(event.dataTransfer.files);
  }

  function removeFile() {
    onFileChange(null);
    setConsent(false);
    setAnalysis("");
    setAnalysisError("");
    setError("");
    setAnnouncement("File removed. Choose another demonstration report when you’re ready.");
    inputRef.current.value = "";
    browseRef.current.focus();
  }

  async function analyzeReport() {
    if (!selectedFile || !consent || isAnalyzing) return;

    setIsAnalyzing(true);
    setAnalysis("");
    setAnalysisError("");

    try {
      const { prepareReportForAnalysis } = await import("../utils/reportAnalysis");
      const prepared = await prepareReportForAnalysis(selectedFile);
      const response = await fetch("/api/ai/analyze-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...prepared, language: analysisLanguage, consent: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "The report could not be explained right now.");

      if (!data.sections || !Array.isArray(data.sections.source_quotes)) {
        throw new Error("The report explanation was incomplete. Please try again.");
      }
      const sections = { ...data.sections };
      for (const [key] of analysisSections.si) {
        sections[key] = toPointList(sections[key], analysisLanguage === "en" ? "No information was available for this section." : analysisLanguage === "singlish" ? "Me kotasata thorathuru labune naha." : "මෙම කොටසට අදාළ තොරතුරු පැහැදිලිව ලබාගන්න බැරි වුණා.");
      }
      setAnalysis({
        ...sections,
        summary: prepared.truncated
          ? [...sections.summary, analysisLanguage === "en" ? "Only the first part of the report was analyzed." : analysisLanguage === "singlish" ? "Report eke mul kotasa pamanai analyze kale." : "වාර්තාවේ පළමු කොටස පමණක් විශ්ලේෂණය කළා."]
          : sections.summary,
      });
      setFollowUpAnswers(Array(data.sections.follow_up_questions?.length || 0).fill(""));
    } catch (requestError) {
      setAnalysisError(requestError.message || "The report could not be explained right now.");
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function updateAnalysisWithAnswers(event) {
    event.preventDefault();
    setIsUpdatingAnalysis(true);
    try {
      const response = await fetch("/api/ai/report-follow-up", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sections: analysis, answers: followUpAnswers, language: analysisLanguage }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not update the analysis.");
      setAnalysis((current) => ({ ...current, ...data.sections }));
      setFollowUpAnswers(Array(data.sections.follow_up_questions?.length || 0).fill(""));
    } catch (err) { setAnalysisError(err.message); } finally { setIsUpdatingAnalysis(false); }
  }
  async function searchProviders(specialty) {
    setProviderError(""); setProviders(null);
    try {
      const response = await fetch("/api/ai/providers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ specialty, district: providerDistrict }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not find provider listings.");
      setProviders(data);
    } catch (err) { setProviderError(err.message); }
  }
  return (
    <section className="upload-view page-width" aria-labelledby="upload-title">
      <button className="back-button" type="button" onClick={onBack}>
        <span aria-hidden="true">←</span> Back to Home
      </button>

      <div className="upload-heading">
        <p className="eyebrow">Your report, one step at a time</p>
        <h1 id="upload-title">Choose your medical report</h1>
        <p>{t("Choose a synthetic or demonstration report. It stays on this device until you confirm cloud analysis.", language)}</p>
      </div>

      <aside className="privacy-notice" aria-labelledby="privacy-title">
        <strong id="privacy-title">{t("Prototype · demonstration files only", language)}</strong>
        <p>{t("Use synthetic or demonstration reports only. Analysis sends extracted report text or up to 3 page images to the configured cloud AI. Do not upload real patient reports or personal medical information.", language)}</p>
      </aside>

      <div className="upload-panel">
        <div
          className={`drop-zone${isDragging ? " is-dragging" : ""}${error ? " has-error" : ""}`}
          onDragEnter={handleDragEnter}
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
          }}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <span className="upload-area-icon" aria-hidden="true">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V3m-5 5 5-5 5 5M4 15v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5" />
            </svg>
          </span>
          <h2>Drag and drop your report here</h2>
          <p>or choose a file from your device</p>

          <label className="sr-only" htmlFor="report-file">Choose a demonstration medical report</label>
          <input
            className="sr-only"
            id="report-file"
            ref={inputRef}
            type="file"
            accept={REPORT_FILE_ACCEPT}
            onChange={handleInputChange}
            aria-describedby="file-requirements file-error"
            aria-invalid={Boolean(error)}
            tabIndex={-1}
          />
          <button
            className="upload-button"
            type="button"
            ref={browseRef}
            onClick={() => inputRef.current.click()}
            aria-describedby="file-requirements file-error"
          >
            Browse Files
          </button>
          <p className="file-requirements" id="file-requirements">PDF, JPG, JPEG, or PNG · One file · Maximum 10 MB (10,000,000 bytes)</p>
        </div>

        <div id="file-error" className={error ? "file-error" : ""} role="alert">
          {error && <p>{error}{selectedFile && " Your previous file is still selected."}</p>}
        </div>
        <p className="sr-only" role="status">{announcement}</p>

        {selectedFile && (
          <section className="selected-file" aria-labelledby="selected-file-title">
            <div className="file-details">
              <p className="file-label" id="selected-file-title">Selected on this device</p>
              <h2 className="file-name">{selectedFile.name}</h2>
              <dl className="file-metadata">
                <div><dt>Size</dt><dd>{formatFileSize(selectedFile.size)} ({selectedFile.size.toLocaleString()} bytes)</dd></div>
                <div><dt>Type</dt><dd>{selectedFile.type}</dd></div>
              </dl>
            </div>
            <div className="file-actions">
              <button className="secondary-button" type="button" onClick={() => inputRef.current.click()}>Replace file</button>
              <button className="remove-button" type="button" onClick={removeFile}>Remove file</button>
            </div>
          </section>
        )}

        <p className="selection-note">The selected file stays in browser memory. Returning Home or refreshing clears it. File type and size checks do not verify its contents or guarantee safety.</p>
        <div className="processing-notice">
          <div className="analysis-consent">
            <label htmlFor="report-analysis-language">{t("Explanation language", language)}</label>
            <select id="report-analysis-language" value={analysisLanguage} onChange={(event) => handleAnalysisLanguageChange(event.target.value)} disabled={isAnalyzing}>
              <option value="si">සිංහල</option>
              <option value="en">English</option>
              <option value="singlish">Singlish</option>
            </select>
            <label>
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={!selectedFile || isAnalyzing} />
              I confirm this is a synthetic/demo report and agree to send its text or page images to cloud AI for possible causes and follow-up questions. Answers I provide will also be sent.
            </label>
            <p id="processing-note">The file and answers are sent to cloud AI and are not saved by this app. Possible causes are uncertain, are not a diagnosis, and do not recommend treatment. Google Maps searches use Gemini Maps grounding and may be billable.</p>
          </div>
          <button className="upload-button" type="button" onClick={analyzeReport} disabled={!selectedFile || !consent || isAnalyzing} aria-describedby="processing-note">
            {isAnalyzing ? "Analyzing…" : "Analyze Report"}
          </button>
        </div>
        {analysisError && <p className="analysis-error" role="alert">{analysisError}</p>}
        {isAnalyzing && <p className="analysis-progress" role="status">Reading the report in your browser and preparing the cloud explanation…</p>}
        {analysis && (
          <section className="report-analysis-result" aria-labelledby="report-analysis-title" aria-live="polite">
            <h2 id="report-analysis-title">{t("Report explanation", language)}</h2>
            <div className="report-analysis-sections">
              {(analysisSections[analysisLanguage] || analysisSections.si).map(([key, title]) => (
                <article className="report-analysis-section" key={key}>
                  <h3>{title}</h3>
                  <ul className="analysis-point-list">{analysis[key].map((point, index) => <li key={`${key}-${index}`}>{point}</li>)}</ul>
                  {key === "printed_flags" && (
                    <div className="report-evidence">
                      <h4>{analysisLanguage === "en" ? "Quoted from the report" : analysisLanguage === "singlish" ? "Report eken quote karapu de" : "වාර්තාවෙන් උපුටාගත් තොරතුරු"}</h4>
                      {analysis.source_quotes.length ? analysis.source_quotes.map((item, index) => (
                        <blockquote key={`${item.page}-${index}`}>
                          <p>“{item.quote}”</p>
                          <small>{item.page > 0 ? `Page ${item.page} · ` : ""}{item.matches_extracted_text
                            ? (analysisLanguage === "en" ? "Matches extracted report text" : analysisLanguage === "singlish" ? "Extract karapu report text ekata galapenawa" : "උපුටාගත් report text සමඟ ගැළපේ")
                            : (analysisLanguage === "en" ? "Image text cannot be verified automatically. Compare with the original page." : analysisLanguage === "singlish" ? "Image eke text auto verify karanna ba. Original page eka samaga balanna." : "රූපයේ ඇති අකුරු ස්වයංක්‍රීයව තහවුරු කළ නොහැක. මුල් පිටුව සමඟ සසඳන්න.")}</small>
                        </blockquote>
                      )) : <p>{analysisLanguage === "en" ? "No exact text excerpt could be verified. Check the original report." : analysisLanguage === "singlish" ? "Exact quote ekak verify karanna bari una. Original report eka balanna." : "තහවුරු කළ හැකි නිශ්චිත උපුටාගැනීමක් නැහැ. මුල් වාර්තාව පරීක්ෂා කරන්න."}</p>}
                    </div>
                  )}
                </article>
              ))}
            </div>
            <section className="report-analysis-section">
              <h3>{t("Possible causes to discuss with a clinician", language)}</h3>
              {analysis.possible_causes?.length ? <ul>{analysis.possible_causes.map((cause, i) => <li key={`${cause.name}-${i}`}><strong>{cause.name}</strong> — {cause.reason} <span>{cause.uncertainty}</span></li>)}</ul> : <p>{t("The report alone does not provide enough evidence to list a possible cause.", language)}</p>}
            </section>
            {analysis.follow_up_questions?.length > 0 && <form className="report-analysis-section" onSubmit={updateAnalysisWithAnswers}>
              <h3>{t("Questions to refine the possibilities", language)}</h3>
              <p>{t("Answer only what you are comfortable sharing. Do not include your name or contact details.", language)}</p>
              {analysis.follow_up_questions.map((question, i) => <label key={i} className="follow-up-question"><strong>{i + 1}. {question}</strong><textarea maxLength={500} value={followUpAnswers[i] || ""} onChange={(event) => setFollowUpAnswers((answers) => answers.map((value, index) => index === i ? event.target.value : value))} /></label>)}
              <button className="secondary-button" disabled={isUpdatingAnalysis || followUpAnswers.every((answer) => !answer.trim())}>{isUpdatingAnalysis ? "Updating…" : "Update possible causes"}</button>
            </form>}
            {analysis.specialty_options?.length > 0 && <section className="report-analysis-section"><h3>{analysisLanguage === "en" ? "Specialties to discuss" : analysisLanguage === "singlish" ? "Discuss karanna puluwan specialties" : "සාකච්ඡා කළ හැකි විශේෂතා"}</h3><p>{analysis.specialty_options.join(", ")}</p><label>District <select value={providerDistrict} onChange={(event) => setProviderDistrict(event.target.value)}>{["Ampara", "Anuradhapura", "Badulla", "Batticaloa", "Colombo", "Galle", "Gampaha", "Hambantota", "Jaffna", "Kalutara", "Kandy", "Kegalle", "Kilinochchi", "Kurunegala", "Mannar", "Matale", "Matara", "Monaragala", "Mullaitivu", "Nuwara Eliya", "Polonnaruwa", "Puttalam", "Ratnapura", "Trincomalee", "Vavuniya"].map((district) => <option key={district}>{district}</option>)}</select></label><div>{analysis.specialty_options.map((specialty) => <button className="secondary-button" type="button" key={specialty} onClick={() => searchProviders(specialty)}>Search {specialty}</button>)}</div>{providerError && <p role="alert">{providerError}</p>}{providers && <div><p>{providers.summary}</p><small>Google Maps listings; not endorsements. Verify doctor registration with SLMC and hospital details from official sources.</small><ul>{providers.places.map((place) => <li key={place.uri}><a href={place.uri} target="_blank" rel="noreferrer">{place.title}</a></li>)}</ul></div>}</section>}
          </section>
        )}
      </div>

      <section className="sample-preview-prompt" aria-labelledby="sample-preview-title">
        <div>
          <h2 id="sample-preview-title">Explore a sample explanation</h2>
          <p id="sample-preview-note">Open a fictional, prewritten example. No file is required, and your selected file will not be read or analyzed.</p>
        </div>
        <button className="secondary-button" type="button" onClick={onViewSample} aria-describedby="sample-preview-note">
          View Sample Explanation
        </button>
      </section>
    </section>
  );
}

export default UploadReport;
