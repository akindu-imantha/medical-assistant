import { useReducer, useState } from "react";
import UploadReport from "./UploadReport";
import ReportExplanation from "./ReportExplanation";
import AppointmentPreparation from "./AppointmentPreparation";
import { checklistReducer, createChecklist } from "../utils/appointmentPreparation";

export default function ReportsView({ view, onNavigate, language }) {
  // Shared only within Reports: previewing keeps the selection, Home clears it.
  // The sample explanation never receives the File object or its metadata.
  const [selectedFile, setSelectedFile] = useState(null);
  const [questions, dispatchQuestions] = useReducer(checklistReducer, undefined, createChecklist);

  if (view === "preparation") {
    return (
      <AppointmentPreparation
        language={language}
        questions={questions}
        dispatchQuestions={dispatchQuestions}
        onBack={() => onNavigate("explanation")}
      />
    );
  }

  if (view === "explanation") {
    return (
      <ReportExplanation
        language={language}
        onBack={() => onNavigate("upload")}
        onPrepare={() => onNavigate("preparation")}
      />
    );
  }

  return (
    <UploadReport
      key={language}
      language={language}
      selectedFile={selectedFile}
      onFileChange={setSelectedFile}
      onBack={() => onNavigate("home")}
      onViewSample={() => onNavigate("explanation")}
    />
  );
}
