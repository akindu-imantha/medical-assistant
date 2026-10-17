import { useRef, useState } from "react";
import { formatFileSize, getReportFileError, REPORT_FILE_ACCEPT } from "../utils/reportFile";
import "./UploadReport.css";

function UploadReport({ selectedFile, onFileChange, onBack, onViewSample }) {
  // ReportsView holds the in-memory selection while the sample is open.
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef(null);
  const browseRef = useRef(null);
  const dragDepth = useRef(0);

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
    setError("");
    setAnnouncement(`${file.name} selected. No file has been uploaded or processed.`);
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
    setError("");
    setAnnouncement("File removed. Choose another demonstration report when you’re ready.");
    inputRef.current.value = "";
    browseRef.current.focus();
  }

  return (
    <section className="upload-view page-width" aria-labelledby="upload-title">
      <button className="back-button" type="button" onClick={onBack}>
        <span aria-hidden="true">←</span> Back to Home
      </button>

      <div className="upload-heading">
        <p className="eyebrow">Your report, one step at a time</p>
        <h1 id="upload-title">Choose your medical report</h1>
        <p>Select a demonstration file to try the upload interface. Your file will not be sent anywhere or processed.</p>
      </div>

      <aside className="privacy-notice" aria-labelledby="privacy-title">
        <strong id="privacy-title">Prototype · demonstration files only</strong>
        <p>Only use synthetic or demonstration reports. Do not select real patient reports or personal medical information.</p>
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

        <p className="selection-note">Your selection stays in memory while you view the sample explanation. Returning Home or refreshing clears it. File type and size checks help you choose a file; they do not verify its contents or guarantee safety.</p>
        <div className="processing-notice">
          <p id="processing-note">Report processing is not yet available. No report has been uploaded or analyzed.</p>
          <button className="upload-button" type="button" disabled aria-describedby="processing-note">Continue</button>
        </div>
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
