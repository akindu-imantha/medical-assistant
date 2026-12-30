// Only preferences go in localStorage. All report data belongs to this tab.
const prefix = "medical-assistant.";

export function readTabValue(key, fallback) {
  try {
    return JSON.parse(sessionStorage.getItem(prefix + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeTabValue(key, value) {
  try {
    if (value == null) sessionStorage.removeItem(prefix + key);
    else sessionStorage.setItem(prefix + key, JSON.stringify(value));
    return true;
  } catch {
    // Never restore an older value if storage fills up during an edit.
    try { sessionStorage.removeItem(prefix + key); } catch { /* Storage blocked. */ }
    return false;
  }
}

// File objects can be cloned into the current tab's history entry without
// turning a 10 MB upload into a string that exceeds sessionStorage quotas.
export function saveTabFile(file) {
  writeTabValue("fileId", null);
  try {
    if (!file && !history.state?.reportFile) return true;
    const state = { ...history.state };
    delete state.reportFile;
    if (file) {
      const id = crypto.getRandomValues(new Uint32Array(4)).join("-");
      if (!writeTabValue("fileId", id)) return false;
      state.reportFile = { id, file };
    }
    history.replaceState(state, "");
    return true;
  } catch {
    writeTabValue("fileId", null);
    return false;
  }
}

export function readTabFile() {
  const saved = history.state?.reportFile;
  if (saved?.id && saved.id === readTabValue("fileId") && saved.file instanceof File) {
    return saved.file;
  }
  return null;
}

export function clearReportSession() {
  saveTabFile(null);
  for (const key of ["report", "checklist", "questionDraft", "visit", "scroll"]) {
    writeTabValue(key, null);
  }
}

export function initializeTab() {
  history.scrollRestoration = "manual";
  // A new tab opened from another can inherit a copy of its sessionStorage.
  // Only a reload should resume the previous workspace.
  if (performance.getEntriesByType("navigation")[0]?.type !== "reload") {
    clearReportSession();
    writeTabValue("view", null);
    writeTabValue("language", null);
  }
}
