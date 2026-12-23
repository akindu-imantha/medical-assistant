// Browser privacy settings can make localStorage unavailable. Treat it as an
// optional preference store so the app can still run without saved settings.
export function readStoredValue(key, fallback = null) {
  try {
    if (typeof window === "undefined") return fallback;
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeStoredValue(key, value) {
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(key, value);
  } catch {
    // Preferences are non-essential. Ignore blocked or full storage.
  }
}
