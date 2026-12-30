const { test } = require("node:test");
const assert = require("node:assert/strict");
const { translateTime, checkAnswer, meaningHints } = require("../lib/answerTranslation");
const {
  buildAnswerHistory, MAX_ANSWER_HISTORY, MAX_ANSWER_LENGTH, indexHistory, readTranslations,
} = require("../lib/reportFollowUp");

test("keeps earlier Q&A and adds only answered questions", () => {
  const history = buildAnswerHistory(
    [{ question: "Earlier question?", answer: "Earlier answer." }],
    ["Current question?", "Skipped question?"],
    ["Current answer.", "  "],
  );

  assert.deepEqual(history, [
    { question: "Earlier question?", answer: "Earlier answer." },
    { question: "Current question?", answer: "Current answer." },
  ]);
});

test("ignores malformed history and caps retained Q&A", () => {
  const previous = Array.from({ length: MAX_ANSWER_HISTORY + 2 }, (_, index) => ({
    question: `Question ${index}`,
    answer: `Answer ${index}`,
  }));
  previous.push({ question: "Missing answer" }, null);

  const history = buildAnswerHistory(previous, ["New question"], ["New answer"]);

  assert.equal(history.length, MAX_ANSWER_HISTORY);
  assert.deepEqual(history.at(-1), { question: "New question", answer: "New answer" });
});

test("adds optional symptom or injury details to the retained history", () => {
  const history = buildAnswerHistory([], [], [], " Headache started yesterday. ");

  assert.deepEqual(history, [{
    question: "Additional symptom or injury details",
    answer: "Headache started yesterday.",
  }]);
});

test("limits retained symptom details to the answer size limit", () => {
  const history = buildAnswerHistory([], [], [], "x".repeat(MAX_ANSWER_LENGTH + 20));

  assert.equal(history[0].answer.length, MAX_ANSWER_LENGTH);
});

test("keeps original mixed-language replies separate from the displayed translations", () => {
  const history = buildAnswerHistory([], ["When?", "Skipped?"], ["ඊයේ", ""], "dawas 2k");
  const translated = readTranslations([
    { id: 0, question: "When?", answer: "Yesterday" },
    { id: 1, question: "Additional details", answer: "2 days" },
  ], history);

  assert.deepEqual(translated.map((item) => item.answer), ["Yesterday", "2 days"]);
  assert.deepEqual(indexHistory(history).map(({ id, answer }) => [id, answer]), [[0, "ඊයේ"], [1, "dawas 2k"]]);
});

test("rejects missing, empty, duplicated or misaligned answer translations", () => {
  const history = buildAnswerHistory([], ["First?", "Second?"], ["One", "Two"]);
  const [first, second] = indexHistory(history);
  for (const invalid of [null, [first], [first, first], [second, first], [first, { ...second, answer: " " }]]) {
    assert.throws(() => readTranslations(invalid, history));
  }
});

test("short time answers keep their meaning even if the provider answers the question instead", () => {
  const source = [{ question: "When was the test?", answer: "Iye ude." }];
  const bad = [{ id: 0, question: "When was the test?", answer: "Yes, I did." }];
  assert.equal(readTranslations(bad, source, "en")[0].answer, "Yesterday morning");
  assert.equal(translateTime("yesterday morning", "si"), "ඊයේ උදේ");
  assert.equal(translateTime("ඊයේ උදේ", "singlish"), "iye ude");
  assert.equal(translateTime("ada hawasa", "en"), "This evening");
  assert.equal(translateTime("heta ude", "en"), "Tomorrow morning");
  assert.equal(translateTime("eye", "en"), null);
  assert.equal(translateTime("iye ude idan", "en"), null);
});

test("guard duration, fatigue and fever denial without inferring fever from an unrelated phrase", () => {
  const original = "Dawas 3k idan mata mahansiyi. Una nehe.";
  assert.equal(meaningHints(original).length, 3);
  assert.deepEqual(meaningHints("mokakuth una nehe"), []);
  assert.doesNotThrow(() => checkAnswer(original, "I have been tired for 3 days. No fever.", "en"));
  assert.doesNotThrow(() => checkAnswer(original, "දවස් 3ක් මට මහන්සියි. උණ නැහැ.", "si"));
  assert.doesNotThrow(() => checkAnswer(original, "දවස් 3ක් තිස්සේ මට මහන්සියි. උණක් නෑ.", "si"));
  assert.match(meaningHints(original, "si").join(" "), /දවස් 3ක් තිස්සේ.*මහන්සියි.*උණ නැහැ/);
  assert.throws(() => checkAnswer("I am tired.", "මම තරහින් සිටිමි.", "si"), /tiredness/);
  assert.throws(() => checkAnswer("I do not have a fever.", "උණ තියෙනවා.", "si"), /denial/);
  assert.throws(() => checkAnswer(original, "I have been tired for 30 days. No fever.", "en"), /number/);
  assert.throws(() => checkAnswer(original, "I have been tired for 3 days with fever.", "en"), /denial/);
  assert.throws(() => checkAnswer(original, "දවස් 3ක් මහන්සියි.", "en"), /Latin/);
  assert.throws(() => checkAnswer("no fever", "No fever.", "si"), /Sinhala/);
});

test("the report and visit routes translate from originals and require visit consent", async (t) => {
  process.env.AI_PROVIDER = "groq";
  process.env.GROQ_API_KEY = "test-only";
  const localFetch = globalThis.fetch;
  const calls = [];
  let badReplies = 0;
  const pair = { id: 0, question: "When?", answer: "Yesterday" };
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    const { messages, response_format } = JSON.parse(options.body);
    const schema = response_format.json_schema;
    const input = messages[1].content;
    calls.push({ schema, input });
    const output = { translated_history: [pair] };
    if (badReplies > 0) {
      badReplies--;
      output.translated_history = [{ ...pair, answer: "වැරදි භාෂාව" }];
    }
    if (schema.name === "report_follow_up") {
      Object.assign(output, {
        summary: ["Synthetic example"], possible_causes: [], follow_up_questions: [],
        specialty_options: [], answer_assessment: ["Example only"],
      });
    } else if (schema.name === "translated_report_analysis") {
      const source = JSON.parse(input.slice(input.indexOf("{")));
      Object.assign(output, source, { translated_history: [{ ...pair, answer: "iye" }] });
    }
    return Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] });
  });
  const app = require("../server");
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await require("node:events").once(server, "listening");

  async function post(route, payload) {
    return localFetch(`http://127.0.0.1:${server.address().port}/api/ai/${route}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
  }

  const visit = { language: "en", items: [{ question: "When?", answer: "ඊයේ" }] };
  assert.equal((await post("translate-visit-answers", visit)).status, 400);
  assert.equal(calls.length, 0);
  const translated = await post("translate-visit-answers", { ...visit, consent: true });
  assert.deepEqual((await translated.json()).answers, ["Yesterday"]);
  assert.equal(calls.length, 0);
  const mixed = await post("translate-visit-answers", {
    language: "en", consent: true,
    items: [{ question: "When?", answer: "iye ude" }, { question: "When?", answer: "ayer" }],
  });
  assert.deepEqual((await mixed.json()).answers, ["Yesterday morning", "Yesterday"]);
  assert.deepEqual(JSON.parse(calls[0].input).items.map((item) => item.answer), ["ayer"]);

  const followUp = await post("report-follow-up", {
    reportEvidence: { reportText: "Synthetic test report" },
    sections: { follow_up_questions: ["When?"] }, answers: ["ඊයේ"], language: "en",
  });
  const { sections } = await followUp.json();
  assert.deepEqual(sections.answer_history, visit.items);
  assert.equal(sections.translated_history[0].answer, "Yesterday");
  const changed = await post("translate-report-analysis", { language: "singlish", sections });
  assert.equal((await changed.json()).sections.translated_history[0].answer, "iye");
  assert.match(calls.at(-1).input, /ඊයේ/);
  assert.doesNotMatch(calls.at(-1).input, /Yesterday/);
  const retryVisit = { language: "en", consent: true, items: [{ question: "When?", answer: "ayer" }] };
  badReplies = 1;
  const initialCount = calls.length;
  const corrected = await post("translate-visit-answers", retryVisit);
  assert.equal(calls.length, initialCount + 2);
  assert.deepEqual((await corrected.json()).answers, ["Yesterday"]);
  badReplies = 2;
  const rejected = await post("translate-visit-answers", retryVisit);
  assert.equal(rejected.status, 422);
  assert.equal((await rejected.json()).answers, undefined);
  t.mock.method(globalThis, "fetch", async () => Response.json({ error: { message: "Busy" } }, { status: 429 }));
  const busy = await post("translate-visit-answers", retryVisit);
  assert.equal(busy.status, 429);
  const localTime = await post("translate-visit-answers", {
    language: "si", consent: true, items: [{ question: "When?", answer: "iye ude" }],
  });
  assert.deepEqual((await localTime.json()).answers, ["ඊයේ උදේ"]);
  for (const { schema } of calls) assert.ok(schema.schema.required.includes("translated_history"));
});
