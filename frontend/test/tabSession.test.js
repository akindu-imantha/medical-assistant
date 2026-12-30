import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  clearReportSession, initializeTab, readTabFile, readTabValue, saveTabFile, writeTabValue,
} from "../src/utils/tabSession.js";

// The Node test runner isolates this file from the other test files.
beforeEach(() => {
  const values = new Map();
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
  });
  globalThis.history = {
    state: { otherApp: true },
    replaceState(state) { this.state = state; },
  };
});

function populateTab() {
  writeTabValue("view", "preparation");
  writeTabValue("scroll", 970);
  writeTabValue("report", { reportType: "blood", followUpAnswers: ["ඊයේ"] });
  writeTabValue("checklist", [{ text: "Test", checked: true }]);
  writeTabValue("questionDraft", "Draft");
  writeTabValue("visit", { mode: "local", draft: "Example" });
  saveTabFile(new File(["Synthetic report"], "sample.pdf", { type: "application/pdf" }));
}

test("a reload restores the file, page, position and drafts", async (t) => {
  populateTab();
  t.mock.method(performance, "getEntriesByType", () => [{ type: "reload" }]);
  initializeTab();
  assert.equal(await readTabFile().text(), "Synthetic report");
  assert.equal(readTabValue("view"), "preparation");
  assert.equal(readTabValue("scroll"), 970);
  assert.deepEqual(readTabValue("report").followUpAnswers, ["ඊයේ"]);
  assert.equal(readTabValue("visit").draft, "Example");
});

test("Clear removes report and visit data without clearing unrelated state", () => {
  sessionStorage.setItem("otherApp", "unrelated");
  populateTab();
  clearReportSession();
  for (const key of ["report", "scroll", "checklist", "questionDraft", "visit", "fileId"]) {
    assert.equal(readTabValue(key), undefined);
  }
  assert.equal(readTabFile(), null);
  assert.deepEqual(history.state, { otherApp: true });
  assert.equal(sessionStorage.getItem("otherApp"), "unrelated");
});

test("a new tab discards any inherited report or visit", (t) => {
  populateTab();
  t.mock.method(performance, "getEntriesByType", () => [{ type: "navigate" }]);
  initializeTab();
  assert.equal(readTabValue("view", "home"), "home");
  assert.equal(readTabValue("report"), undefined);
  assert.equal(readTabValue("visit"), undefined);
  assert.equal(readTabFile(), null);
});

test("a stale history file cannot be reused without its matching tab identifier", () => {
  populateTab();
  writeTabValue("fileId", "unrelated-id");
  assert.equal(readTabFile(), null);
});

test("a failed edit cannot leave a previous answer ready to restore", (t) => {
  populateTab();
  t.mock.method(sessionStorage, "setItem", () => { throw new Error("Storage full"); });
  assert.equal(writeTabValue("report", { followUpAnswers: ["Updated"] }), false);
  assert.equal(readTabValue("report"), undefined);
});
