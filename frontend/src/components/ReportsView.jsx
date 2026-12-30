import { useState } from "react";
import UploadReport from "./UploadReport";
import AppointmentPreparation from "./AppointmentPreparation";
import { clearReportSession, readTabFile, saveTabFile, writeTabValue } from "../utils/tabSession";
import { translate as t } from "../utils/i18n";

export default function ReportsView({ view, onNavigate, language }) {
  const [selectedFile, setSelectedFile] = useState(readTabFile);
  const [fileSaved, setFileSaved] = useState(true);
  const [reportId, setReportId] = useState(0);

  function changeFile(file) {
    // Remount the form so a response for the old report cannot update the new one.
    writeTabValue("report", null);
    setFileSaved(saveTabFile(file));
    setSelectedFile(file);
    setReportId((id) => id + 1);
  }

  function clearAll() {
    if (!window.confirm(t("Clear the report, answers, and appointment notes in this tab?", language))) return;
    clearReportSession();
    setSelectedFile(null);
    setFileSaved(true);
    setReportId((id) => id + 1);
    onNavigate("upload");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  return (
    <>
      <div hidden={view === "preparation"} aria-hidden={view === "preparation"} inert={view === "preparation"}>
        <UploadReport
          key={reportId}
          language={language}
          selectedFile={selectedFile}
          fileSaved={fileSaved}
          onFileChange={changeFile}
          onClear={clearAll}
          onBack={() => onNavigate("home")}
          onPrepare={() => onNavigate("preparation")}
        />
      </div>
      {view === "preparation" && (
        <AppointmentPreparation
          key={reportId}
          language={language}
          onClear={clearAll}
          onBack={() => onNavigate("upload")}
        />
      )}
    </>
  );
}
