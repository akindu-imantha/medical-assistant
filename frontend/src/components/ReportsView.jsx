import { useReducer, useState } from "react";
import UploadReport from "./UploadReport";
import AppointmentPreparation from "./AppointmentPreparation";
import { checklistReducer, createChecklist } from "../utils/appointmentPreparation";

export default function ReportsView({ view, onNavigate, language }) {
  // Keep the upload screen mounted so its file and explanation survive navigation.
  const [selectedFile, setSelectedFile] = useState(null);
  const [questions, dispatchQuestions] = useReducer(checklistReducer, undefined, createChecklist);

  return (
    <>
      <div hidden={view === "preparation"} aria-hidden={view === "preparation"} inert={view === "preparation"}>
        <UploadReport
          language={language}
          selectedFile={selectedFile}
          onFileChange={setSelectedFile}
          onBack={() => onNavigate("home")}
          onPrepare={() => onNavigate("preparation")}
        />
      </div>
      {view === "preparation" && (
      <AppointmentPreparation
        language={language}
        questions={questions}
        dispatchQuestions={dispatchQuestions}
        onBack={() => onNavigate("upload")}
      />
      )}
    </>
  );
}
