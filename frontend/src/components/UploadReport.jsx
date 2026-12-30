import { useLayoutEffect, useRef, useState } from "react";
import ReportActions from "./ReportActions";
import OriginalAnswer from "./OriginalAnswer";
import { formatFileSize, getReportFileError, REPORT_FILE_ACCEPT } from "../utils/reportFile";
import { demoReports } from "../data/demoReports";
import { translate as t } from "../utils/i18n";
import { readStoredValue, writeStoredValue } from "../utils/storage";
import { readTabValue, writeTabValue } from "../utils/tabSession";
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

function sendReportForAnalysis(payload, onUploadProgress, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    signal.addEventListener("abort", abort);
    request.addEventListener("abort", () => reject(signal.reason));
    request.addEventListener("loadend", () => signal.removeEventListener("abort", abort));
    request.open("POST", "/api/ai/analyze-report");
    request.setRequestHeader("Content-Type", "application/json");
    request.timeout = 70_000;
    request.upload.addEventListener("load", () => onUploadProgress(100));
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onUploadProgress(Math.round((event.loaded / event.total) * 100));
    });
    request.addEventListener("load", () => {
      let data;
      try { data = JSON.parse(request.responseText); }
      catch { reject(new Error("The server returned an invalid response. Please try again.")); return; }
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(data.message || "The report could not be explained right now."));
        return;
      }
      resolve(data);
    });
    request.addEventListener("error", () => reject(new Error("Could not reach the backend. Check that it is running and try again.")));
    request.addEventListener("timeout", () => reject(new Error("The AI is taking too long to respond. Please try again.")));
    request.send(JSON.stringify(payload));
  });
}
function UploadReport({ selectedFile, fileSaved, onFileChange, onBack, onPrepare, onClear, language }) {
  // ReportsView keeps this screen mounted while other pages are shown.
  const [saved] = useState(() => readTabValue("report", {}));
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState(selectedFile ? `${selectedFile.name} selected.` : "");
  const [isDragging, setIsDragging] = useState(false);
  const [consent, setConsent] = useState(saved.consent === true);
  const [analysisLanguage, setAnalysisLanguage] = useState(() => {
    const savedLanguage = saved.analysisLanguage ?? readStoredValue("report-language");
    return ["si", "en", "singlish"].includes(savedLanguage) ? savedLanguage : "en";
  });
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [analysis, setAnalysis] = useState(saved.analysis ?? null);
  const [reportType, setReportType] = useState(saved.reportType ?? "unspecified");
  const [demoReport, setDemoReport] = useState(() => demoReports.find((item) => item.id === saved.demoId));
  const [pendingLanguage, setPendingLanguage] = useState("");
  const isTranslatingAnalysis = Boolean(pendingLanguage);
  const [reportEvidence, setReportEvidence] = useState(null);
  const [analysisError, setAnalysisError] = useState("");
  const [followUpAnswers, setFollowUpAnswers] = useState(saved.followUpAnswers ?? []);
  const [additionalContext, setAdditionalContext] = useState(saved.additionalContext ?? "");
  const [isUpdatingAnalysis, setIsUpdatingAnalysis] = useState(false);
  const [followUpError, setFollowUpError] = useState("");
  const historyRef = useRef(null);
  const busy = isAnalyzing || isUpdatingAnalysis || isTranslatingAnalysis;
  const [providerDistrict, setProviderDistrict] = useState(saved.providerDistrict ?? "Colombo");
  const [providers, setProviders] = useState(saved.providers ?? null);
  const [providerError, setProviderError] = useState("");
  const inputRef = useRef(null);
  const dragDepth = useRef(0);
  const requests = useRef(null);

  useLayoutEffect(() => {
    const controller = new AbortController();
    requests.current = controller;
    return () => controller.abort();
  }, []);

  // Rebuild evidence from the tab's file on demand. Never save a second
  // base64 copy or automatically repeat a cloud request on reload.
  useLayoutEffect(() => {
    writeTabValue("report", {
      demoId: demoReport?.id, reportType, consent, analysisLanguage, analysis,
      followUpAnswers, additionalContext, providerDistrict, providers,
    });
  }, [demoReport, reportType, consent, analysisLanguage, analysis, followUpAnswers, additionalContext, providerDistrict, providers]);

  async function prepareEvidence() {
    if (demoReport) return { reportText: demoReport.reportText, images: [], truncated: false };
    const { prepareReportForAnalysis } = await import("../utils/reportAnalysis");
    return prepareReportForAnalysis(selectedFile);
  }

  async function handleAnalysisLanguageChange(nextLanguage) {
    if (nextLanguage === analysisLanguage || busy) return;
    setAnalysisError("");
    if (!analysis) {
      setAnalysisLanguage(nextLanguage);
      writeStoredValue("report-language", nextLanguage);
      return;
    }

    setPendingLanguage(nextLanguage);
    try {
      const response = await fetch("/api/ai/translate-report-analysis", {
        signal: AbortSignal.any([requests.current.signal, AbortSignal.timeout(70_000)]),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sections: analysis, language: nextLanguage }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not translate the current explanation.");
      if (!data.sections) throw new Error("The translated explanation was incomplete. Please try again.");
      setAnalysis((current) => current ? {
        ...current,
        ...data.sections,
        model: data.model || current.model,
        provider: data.provider || current.provider,
        keySlot: data.provider === "gemini" ? data.keySlot ?? current.keySlot : null,
        keySlotCount: data.provider === "gemini" ? data.keySlotCount ?? current.keySlotCount : null,
      } : current);
      setAnalysisLanguage(nextLanguage);
      writeStoredValue("report-language", nextLanguage);
    } catch (translationError) {
      setAnalysisError(translationError.message || "Could not translate the current explanation. Please try again.");
    } finally {
      setPendingLanguage("");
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
  }

  function loadDemoReport() {
    const sample = demoReports.find((item) => item.reportType === reportType);
    if (!sample) return;

    setDemoReport(sample);
    setReportType(sample.reportType);
    setConsent(false);
    setAnalysis(null);
    setAdditionalContext("");
    setFollowUpAnswers([]);
    setReportEvidence(null);
    setAnalysisError("");
    setError("");
    setAnnouncement(`${sample.label} synthetic sample selected. No real patient report is used.`);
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
    requestAnimationFrame(() => document.getElementById("browse-report")?.focus());
  }

  async function analyzeReport() {
    if ((!selectedFile && !demoReport) || !consent || busy) return;

    setIsAnalyzing(true);
    setAnalysisStage("preparing");
    setUploadProgress(0);
    setAnalysisError("");

    try {
      const prepared = await prepareEvidence();
      setReportEvidence(prepared);
      setAnalysisStage("uploading");
      const data = await sendReportForAnalysis(
        { ...prepared, language: analysisLanguage, consent: true, reportType },
        (progress) => {
          setUploadProgress(progress);
          if (progress >= 100) setAnalysisStage("analyzing");
        },
        requests.current.signal,
      );

      if (!data.sections || !Array.isArray(data.sections.source_quotes)) {
        throw new Error("The report explanation was incomplete. Please try again.");
      }
      const sections = { ...data.sections };
      for (const [key] of analysisSections.si) {
        sections[key] = toPointList(sections[key], analysisLanguage === "en" ? "No information was available for this section." : analysisLanguage === "singlish" ? "Me kotasata thorathuru labune naha." : "මෙම කොටසට අදාළ තොරතුරු පැහැදිලිව ලබාගන්න බැරි වුණා.");
      }
      setAnalysis({
        ...sections,
        model: data.model || 'unknown',
        provider: data.provider || 'unknown',
        reportType: data.reportType || reportType,
        keySlot: data.keySlot || null,
        keySlotCount: data.keySlotCount || null,
        summary: prepared.truncated
          ? [...sections.summary, analysisLanguage === "en" ? "Only the first part of the report was analyzed." : analysisLanguage === "singlish" ? "Report eke mul kotasa pamanai analyze kale." : "වාර්තාවේ පළමු කොටස පමණක් විශ්ලේෂණය කළා."]
          : sections.summary,
      });
      setFollowUpAnswers(Array(data.sections.follow_up_questions?.length || 0).fill(""));
      setProviders(null);
    } catch (requestError) {
      setAnalysisError(requestError.message || "The report could not be explained right now.");
    } finally {
      setIsAnalyzing(false);
      setAnalysisStage("");
    }
  }

  async function updateAnalysisWithAnswers(event) {
    event.preventDefault();
    if (busy || !hasReport || !consent) return;
    setIsUpdatingAnalysis(true);
    setFollowUpError("");
    setAnalysisError("");
    try {
      const evidence = reportEvidence ?? await prepareEvidence();
      setReportEvidence(evidence);
      const response = await fetch("/api/ai/report-follow-up", {
        method: "POST", signal: AbortSignal.any([requests.current.signal, AbortSignal.timeout(70_000)]),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportEvidence: evidence, sections: analysis, answers: followUpAnswers, additionalContext, reportType, language: analysisLanguage }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not update the analysis.");
      if (!Array.isArray(data.sections?.summary) || !Array.isArray(data.sections.answer_history)
        || data.sections.translated_history?.length !== data.sections.answer_history.length) {
        throw new Error("The updated explanation was incomplete. Your answers have not been cleared.");
      }
      setAnalysis((current) => ({
        ...current,
        ...data.sections,
        model: data.model || current.model,
        provider: data.provider || current.provider,
        keySlot: data.provider === "gemini" ? data.keySlot ?? current.keySlot : null,
        keySlotCount: data.provider === "gemini" ? data.keySlotCount ?? current.keySlotCount : null,
      }));
      setFollowUpAnswers(Array(data.sections.follow_up_questions?.length || 0).fill(""));
      setAdditionalContext("");
      requestAnimationFrame(() => historyRef.current?.scrollIntoView({ block: "start" }));
    } catch (err) { setFollowUpError(err.message); } finally { setIsUpdatingAnalysis(false); }
  }
  async function searchProviders(specialty) {
    setProviderError(""); setProviders(null);
    try {
      const response = await fetch("/api/ai/providers", { method: "POST", signal: requests.current.signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ specialty, district: providerDistrict }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Could not find provider listings.");
      setProviders(data);
    } catch (err) { setProviderError(err.message); }
  }
  const providerSpecialties = analysis?.specialty_options?.length ? analysis.specialty_options : ["General practitioner"];
  const hasReport = Boolean(selectedFile || demoReport);
  const reportTypeLabels = {
    unspecified: { en: "Not specified", si: "සඳහන් කර නැහැ" },
    blood: { en: "Blood report", si: "රුධිර පරීක්ෂණ වාර්තාව" },
    xray: { en: "X-ray report", si: "X-ray වාර්තාව" },
    ct: { en: "CT scan report", si: "CT scan වාර්තාව" },
    mri: { en: "MRI report", si: "MRI වාර්තාව" },
    ultrasound: { en: "Ultrasound report", si: "Ultrasound වාර්තාව" },
    urine: { en: "Urine test report", si: "මුත්‍රා පරීක්ෂණ වාර්තාව" },
    ecg: { en: "ECG report", si: "ECG වාර්තාව" },
  };
  return (
    <section className="upload-view page-width" aria-labelledby="upload-title">
      <ReportActions onBack={onBack} backLabel="Back to Home" onClear={onClear} language={language} />

      <div className="upload-heading">
        <p className="eyebrow">{t("Your report, one step at a time", language)}</p>
        <h1 id="upload-title">{t("Choose your medical report", language)}</h1>
        <p>{t("Choose a medical report to understand. It stays on this device until you confirm cloud analysis.", language)}</p>
      </div>

      <aside className="privacy-notice" aria-labelledby="privacy-title">
        <strong id="privacy-title">{t("Your privacy matters", language)}</strong>
        <p>{t("Do not upload real patient reports or personal medical information. If you choose analysis, extracted text or up to 3 page images are sent to the cloud AI service.", language)}</p>
      </aside>

      <div className="upload-panel">
        <div className="report-type-control">
          <label htmlFor="report-type">{analysisLanguage === "si" ? "වාර්තා වර්ගය" : "Report type"}</label>
          <select id="report-type" value={reportType} onChange={(event) => setReportType(event.target.value)} disabled={busy}>
            {Object.entries(reportTypeLabels).map(([value, labels]) => <option key={value} value={value}>{analysisLanguage === "si" ? labels.si : labels.en}</option>)}
          </select>
          <p>{hasReport
            ? (analysisLanguage === "si" ? "මෙය AI විශ්ලේෂණයට උපකාරී වන ඔබ තෝරන වර්ගයකි; වාර්තාවෙන්ම තහවුරු කර නැත." : "This is your selection to guide the explanation; the system does not independently verify the report type.")
            : (analysisLanguage === "si" ? "කල්පිත සාම්පලයක් භාවිතා කිරීමට වාර්තා වර්ගයක් තෝරන්න." : "Choose a report type to try a fictional sample.")}</p>
          {!hasReport && <button className="secondary-button" type="button" onClick={loadDemoReport} disabled={reportType === "unspecified" || isAnalyzing}>{analysisLanguage === "si" ? "සාම්පලය භාවිතා කරන්න" : "Load sample"}</button>}
        </div>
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

          <label className="sr-only" htmlFor="report-file">Choose a medical report</label>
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
            id="browse-report"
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
        {demoReport && (
          <section className="selected-file" aria-labelledby="selected-demo-title">
            <div className="file-details">
              <p className="file-label" id="selected-demo-title">{analysisLanguage === "si" ? "කෘත්‍රිම සාම්පල වාර්තාව" : "Synthetic sample report"}</p>
              <h2 className="file-name">{demoReport.label}</h2>
              <p className="sample-report-note">{analysisLanguage === "si" ? "කල්පිත පරීක්ෂණ දත්ත පමණි; සැබෑ රෝගියෙකුට අදාළ නොවේ." : "Fictional test data only; it does not represent a real patient."}</p>
            </div>
            <div className="file-actions">
              <button className="remove-button" type="button" onClick={removeFile}>{analysisLanguage === "si" ? "ඉවත් කරන්න" : "Remove sample"}</button>
            </div>
          </section>
        )}

        {!fileSaved && <p className="file-error" role="alert">{t("Your browser could not keep this file for refresh. You may need to select it again.", language)}</p>}
        {analysis && !hasReport && <p className="file-error" role="alert">{t("The file could not be restored. Select it again to start a new analysis.", language)}</p>}
        <p className="selection-note">{t("Your report and answers survive a refresh in this tab. Closing the tab ends the session. On a shared device, use Clear before leaving.", language)}</p>
        <div className="processing-notice">
          <div className="analysis-consent">
            <label htmlFor="report-analysis-language">{t("Explanation language", language)}</label>
            <select id="report-analysis-language" value={pendingLanguage || analysisLanguage} onChange={(event) => handleAnalysisLanguageChange(event.target.value)} disabled={busy || Boolean(analysis && !consent)}>
              <option value="si">සිංහල</option>
              <option value="en">English</option>
              <option value="singlish">Singlish</option>
            </select>
            {isTranslatingAnalysis && <span role="status">{analysisLanguage === "en" ? "Translating the current explanation…" : analysisLanguage === "singlish" ? "Dan thiyana explanation eka translate karanawa…" : "දැනට ඇති පැහැදිලි කිරීම පරිවර්තනය කරමින්…"}</span>}
            <label>
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={!hasReport || busy} />
              {t("I agree to send this report and any answers I provide to cloud AI for analysis and translation.", language)}
            </label>
              <p id="processing-note">{t("AI explanations and translations can be wrong. Review them with a clinician. This is not a diagnosis or treatment advice.", language)}</p>
          </div>
          <button className={`upload-button analysis-submit-button${isAnalyzing ? " is-loading" : ""}`} type="button" onClick={analyzeReport} disabled={!hasReport || !consent || busy} aria-describedby="processing-note">
            {isAnalyzing && <span className="analysis-button-spinner" aria-hidden="true" />}{isAnalyzing ? "Analyzing…" : "Analyze Report"}
          </button>
        </div>
        {analysisError && <p className="analysis-error" role="alert">{analysisError}</p>}
        {isAnalyzing && (
          <section className={"analysis-progress analysis-progress--" + analysisStage} aria-label="Report analysis progress" aria-live="polite">
            <div className="analysis-progress-heading">
              <strong>{analysisStage === "preparing" ? "Preparing your report…" : analysisStage === "uploading" ? "Sending report… " + uploadProgress + "%" : "AI is reviewing the report…"}</strong>
              <span>{analysisStage === "preparing" ? "Reading pages in your browser" : analysisStage === "uploading" ? "Sending report to the backend" : "This can take a little while"}</span>
            </div>
            <div className="analysis-progress-track" role="progressbar" aria-label={analysisStage === "uploading" ? "Report upload" : "Report processing"} aria-valuemin="0" aria-valuemax={analysisStage === "uploading" ? 100 : undefined} aria-valuenow={analysisStage === "uploading" ? uploadProgress : undefined}>
              <div className="analysis-progress-fill" style={analysisStage === "uploading" ? { width: uploadProgress + "%" } : undefined} />
            </div>
            <ol className="analysis-progress-steps">
              <li className={analysisStage === "preparing" ? "is-active" : "is-complete"}>Read report</li>
              <li className={analysisStage === "uploading" ? "is-active" : analysisStage === "analyzing" ? "is-complete" : ""}>Send report</li>
              <li className={analysisStage === "analyzing" ? "is-active" : ""}>AI explanation</li>
            </ol>
          </section>
        )}
        {analysis && (
          <section className="report-analysis-result" aria-labelledby="report-analysis-title" aria-live="polite">
            <div className="report-analysis-heading"><h2 id="report-analysis-title">{t("Report explanation", language)}</h2><button className="secondary-button pdf-download-button" type="button" onClick={() => window.print()}>Download as PDF</button></div>
            <p className="analysis-provider-details">
              {analysisLanguage === "si" ? "AI තොරතුරු" : analysisLanguage === "singlish" ? "AI details" : "AI details"}: {analysis.provider || "unknown"} · {analysis.model || "unknown"}
              {analysis.keySlot ? ` · API key slot ${analysis.keySlot} of ${analysis.keySlotCount}` : ""}
              {analysis.reportType ? ` · ${analysisLanguage === "si" ? reportTypeLabels[analysis.reportType]?.si : reportTypeLabels[analysis.reportType]?.en}` : ""}
            </p>
            <div className="report-analysis-sections">
              {(analysisSections[analysisLanguage] || analysisSections.si).map(([key, title]) => (
                <article className="report-analysis-section" key={key}>
                  <h3>{title}</h3>
                  <ul className="analysis-point-list">{analysis[key].map((point, index) => <li key={`${key}-${index}`}>{point}</li>)}</ul>
                  {key === "summary" && analysis.answer_history?.length > 0 && (
                    <div className="follow-up-summary" ref={historyRef}>
                      <h4>{analysisLanguage === "si" ? "ඔබේ පිළිතුරු සැලකිල්ලට ගත් ආකාරය" : analysisLanguage === "singlish" ? "Oyāge answers summary ekata balapāpu hæṭi" : "How your answers inform this summary"}</h4>
                      {(analysis.translated_history ?? analysis.answer_history).map((item, index) => (
                        <div className="answer-pair" key={`answer-history-${index}`}>
                          <p><strong>{item.question}</strong></p>
                          <p dir="auto">{item.answer}</p>
                          <OriginalAnswer original={analysis.answer_history[index]?.answer} translation={item.answer} language={analysisLanguage} />
                        </div>
                      ))}
                      {analysis.answer_assessment?.length > 0 && <ul>{analysis.answer_assessment.map((item, index) => <li key={`answer-assessment-${index}`}>{item}</li>)}</ul>}
                    </div>
                  )}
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
              {analysis.possible_causes?.length ? <ul>{analysis.possible_causes.map((cause, i) => <li key={`${cause.name}-${i}`}><strong>{cause.name}</strong> — {cause.reason} <span>{cause.uncertainty}</span></li>)}</ul> : <p>{analysisLanguage === "si" ? "වාර්තාව සහ ලබාදුන් විස්තර මත විය හැකි හේතුවක් ලැයිස්තුගත කිරීමට ප්‍රමාණවත් සාක්ෂි නැහැ. වෛද්‍යවරයෙකුට සම්පූර්ණ තත්ත්වය තක්සේරු කළ හැකියි." : analysisLanguage === "singlish" ? "Report eka saha dunna details walin possible cause ekak list karanna pramaanawath evidence naha. Clinician kenekta sampoorna thathwaya assess karanna puluwan." : "The report and details provided are not enough to list a possible cause. A clinician can assess the full situation."}</p>}
            </section>
            <form className="report-analysis-section" onSubmit={updateAnalysisWithAnswers}>
              <h3>{t("Questions to refine the possibilities", analysisLanguage)}</h3>
              <p className="translation-hint">{analysisLanguage === "si"
                ? "ඕනෑම භාෂාවකින් පිළිතුරු දෙන්න. යාවත්කාලීන කළ විට AI ඔබේ පිළිතුරු සිංහලෙන් පෙන්වයි."
                : analysisLanguage === "singlish"
                  ? "Ona bhashawakin uththara denna. Update kalama AI oyage uththara Singlish walin pennanawa."
                  : "Answer in any language. When you update, AI will show your answers in English."}</p>
              <p>{analysisLanguage === "si" ? "ලක්ෂණ හෝ තුවාල ගැන කැමති විස්තර පමණක් දෙන්න. නම හෝ සම්බන්ධතා තොරතුරු ඇතුළත් කරන්න එපා. ලබාදෙන හැකියාවන් තහවුරු නොකළ ඒවා පමණයි; වෛද්‍යවරයෙකුගෙන් තහවුරු කරගන්න." : analysisLanguage === "singlish" ? "Symptoms hari injury gena oyata comfortable details witharak denna. Nama/contact details danna epa. Me possibilities confirm karala naha; clinician kenekgen verify karaganna." : "Share only details you are comfortable providing; do not include names or contact information. Any possible causes are unconfirmed and must be reviewed by a clinician."}</p>
              <label className="follow-up-question">
                <strong>{analysisLanguage === "si" ? "ලක්ෂණ හෝ තුවාලය ගැන තවත් විස්තර (විකල්ප)" : analysisLanguage === "singlish" ? "Symptoms hari injury eka gena thawath details (optional)" : "Additional symptom or injury details (optional)"}</strong>
                <textarea
                  maxLength={500}
                  value={additionalContext}
                  onChange={(event) => setAdditionalContext(event.target.value)}
                  disabled={busy}
                  placeholder={analysisLanguage === "si" ? "උදා: හිසරදය කවදා සිටද, තුවාලය සිදු වූයේ කෙසේද?" : analysisLanguage === "singlish" ? "Ex: headache eka patan gaththe kawadada? Injury eka une kohomada?" : "For example: when did the headache start, or how did the injury happen?"}
                />
              </label>
              {analysis.follow_up_questions?.map((question, i) => <label key={question + i} className="follow-up-question"><strong>{i + 1}. {question}</strong><textarea maxLength={500} value={followUpAnswers[i] || ""} onChange={(event) => setFollowUpAnswers((answers) => answers.map((value, index) => index === i ? event.target.value : value))} disabled={busy} /></label>)}
              <button className="secondary-button" disabled={busy || !consent || !hasReport || (!additionalContext.trim() && followUpAnswers.every((answer) => !answer.trim()))}>{isUpdatingAnalysis ? t("Updating…", analysisLanguage) : t("Update possible causes", analysisLanguage)}</button>
              {followUpError && <p className="file-error" role="alert">{followUpError}</p>}
            </form>
            {analysis && <div className="provider-search-grid">
              <section className="report-analysis-section provider-search-box provider-search-box-primary">
                <h3>{analysisLanguage === "en" ? "Find doctors" : analysisLanguage === "singlish" ? "Doctors hoyanna" : "වෛද්‍යවරු සොයන්න"}</h3>
                <p>{analysisLanguage === "en" ? "Search current listings for the specialties related to this report." : analysisLanguage === "singlish" ? "Me report ekata adala specialties walin danata thiyana listings hoyanna." : "වාර්තාවට අදාළ විශේෂඥතාව අනුව වත්මන් ලැයිස්තු සොයන්න."}</p>
                <label>{analysisLanguage === "en" ? "District" : analysisLanguage === "singlish" ? "District eka" : "දිස්ත්‍රික්කය"} <select value={providerDistrict} onChange={(event) => { setProviderDistrict(event.target.value); setProviders(null); }}>{["Ampara", "Anuradhapura", "Badulla", "Batticaloa", "Colombo", "Galle", "Gampaha", "Hambantota", "Jaffna", "Kalutara", "Kandy", "Kegalle", "Kilinochchi", "Kurunegala", "Mannar", "Matale", "Matara", "Monaragala", "Mullaitivu", "Nuwara Eliya", "Polonnaruwa", "Puttalam", "Ratnapura", "Trincomalee", "Vavuniya"].map((district) => <option key={district}>{district}</option>)}</select></label>
                <div className="provider-search-actions">{providerSpecialties.map((specialty) => <button className="secondary-button" type="button" key={specialty} onClick={() => searchProviders(specialty)}>{analysisLanguage === "en" ? `Ask Gemini to find ${specialty} doctors` : analysisLanguage === "singlish" ? `${specialty} doctors gana Gemini gen ahanna` : `Gemini වෙතින් ${specialty} වෛද්‍යවරු සොයන්න`}</button>)}</div>
                {providerError && <p role="alert">{providerError}</p>}
                {providers && <div className="provider-results-box"><p>{analysisLanguage === "en" ? "Gemini suggestions from current web search results. These are not endorsements; check the linked sources and verify credentials independently." : analysisLanguage === "singlish" ? "Current web search results anuwa Gemini suggestions. Meva endorsements newei; links balala credentials thaniwa verify karanna." : "වත්මන් වෙබ් සෙවුම් ප්‍රතිඵල මත Gemini ලබාදුන් යෝජනායි. මේවා නිර්දේශ නොවේ. සබැඳි මූලාශ්‍ර පරීක්ෂා කර සුදුසුකම් වෙනම තහවුරු කරන්න."}</p>
                  {providers.summary ? <p className="provider-summary">{providers.summary}</p> : <p>{analysisLanguage === "en" ? "No suggestions were returned." : analysisLanguage === "singlish" ? "Suggestions labune naha." : "යෝජනා ලැබුණේ නැහැ."}</p>}
                  {providers.sources?.length > 0 && <ul className="provider-results-list">{providers.sources.map((source, index) => <li key={`${source.url}-${index}`}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a></li>)}</ul>}
                  <p className="provider-verification-links">{analysisLanguage === "en" ? "Verify independently:" : analysisLanguage === "singlish" ? "Thaniwa verify karanna:" : "වෙනම තහවුරු කරන්න:"} <a href="https://www.slmc.gov.lk/en" target="_blank" rel="noreferrer">SLMC</a> · <a href="https://www.health.gov.lk/moh-page/health-institutions/" target="_blank" rel="noreferrer">Ministry of Health</a> · <a href="https://www.phsrc.lk/pages_e.php?id=12" target="_blank" rel="noreferrer">PHSRC</a></p>
                </div>}
              </section>
            </div>}
          </section>
        )}
      </div>

      <section className="appointment-preparation-prompt">
        <div><h2>Prepare for an appointment</h2><p>Make a short note of what you want to discuss with a healthcare professional.</p></div>
        <button className="secondary-button" type="button" onClick={onPrepare}>Appointment Preparation</button>
      </section>
    </section>
  );
}

export default UploadReport;
