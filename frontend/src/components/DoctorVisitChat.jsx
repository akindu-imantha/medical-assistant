import { useLayoutEffect, useRef, useState } from "react";
import { readTabValue, writeTabValue } from "../utils/tabSession";
import OriginalAnswer from "./OriginalAnswer";
import "./DoctorVisitChat.css";

const questionSets = {
  en: [
    "Which part of the report or concern would you like to discuss with the healthcare professional?",
    "When was the report or test done, or when did you first notice this concern?",
    "What changes or background would you like the healthcare professional to know? You can skip this.",
    "What would you like the healthcare professional to explain or help clarify?",
  ],
  si: [
    "වෛද්‍යවරයා සමඟ සාකච්ඡා කරන්න ඕන report කොටස හෝ ගැටලුව මොකක්ද?",
    "Report/test එක කළේ කවදාද? නැත්නම් මේ ගැටලුව මුලින්ම දැනුණේ කවදාද?",
    "වෛද්‍යවරයා දැනගත යුතු වෙනස්කම් හෝ පසුබිම මොනවාද? මෙය මඟහරින්නත් පුළුවන්.",
    "වෛද්‍යවරයාගෙන් පැහැදිලි කරගන්න ඕන දේ මොකක්ද?",
  ],
  singlish: [
    "Doctor ta discuss karanna one report kotasa hari concern eka mokakda?",
    "Report/test eka kale kawadada? Nathnam me concern eka mulinma danune kawadada?",
    "Doctor danaganna one wenas kamak hari background ekak thiyenawada? Me prashnaya skip karannath puluwan.",
    "Doctor gen pahadili karaganna one de mokakda?",
  ],
};

const labels = {
  en: { title: "Guided Q&A for your visit", intro: "Answer a few optional questions to prepare what you want to tell a healthcare professional. This conversation does not try to identify a disease.", privacy: "Answer in any language. AI translation sends your questions and answers to cloud AI and displays them in the chat language. Check translations against your originals. Without AI, answers stay in this tab.", you: "You", empty: "No answers were added. Restart if you want to prepare a note.", start: "Start with AI translation", local: "Continue without AI", translating: "Translating…", failed: "Translation failed. Your answers are still here. Please try again.", send: "Continue", skip: "Skip", finish: "Create my visit note", done: "Your note for the healthcare professional", restart: "Start again", copy: "Copy note", copied: "Copied", placeholder: "Type your answer in your own words", note: "This note contains only what you entered. It is not a diagnosis or recommendation." },
  si: { title: "වෛද්‍ය හමුවට සූදානම් වීමට Q&A", intro: "වෛද්‍යවරයාට කියන්න ඕන දේ සූදානම් කරගන්න ප්‍රශ්න කිහිපයකට පිළිතුරු දෙන්න. මෙය රෝගයක් හඳුනාගන්නේ නැහැ.", privacy: "ඕනෑම භාෂාවකින් පිළිතුරු දෙන්න. AI පරිවර්තනය තෝරාගත්තොත් ප්‍රශ්න සහ පිළිතුරු cloud AI වෙත යවා තෝරාගත් භාෂාවෙන් පෙන්වනවා. මුල් පිළිතුරු සමඟ සසඳන්න. AI නැතිව පිළිතුරු මේ ටැබයේ පමණක් පවතිනවා.", you: "ඔබ", empty: "පිළිතුරු දීලා නැහැ. සටහනක් සකස් කිරීමට අවශ්‍ය නම් නැවත පටන් ගන්න.", start: "AI පරිවර්තනය සමඟ අරඹන්න", local: "AI නැතිව ඉදිරියට යන්න", translating: "පරිවර්තනය කරමින්…", failed: "පරිවර්තනය අසාර්ථකයි. පිළිතුරු මකා නැහැ. නැවත උත්සාහ කරන්න.", send: "ඉදිරියට", skip: "මඟහරින්න", finish: "මගේ සටහන සකස් කරන්න", done: "වෛද්‍යවරයාට පෙන්වීමට ඔබේ සටහන", restart: "නැවත අරඹන්න", copy: "සටහන පිටපත් කරන්න", copied: "පිටපත් කළා", placeholder: "ඔබේ වචනවලින් පිළිතුර ලියන්න", note: "මෙම සටහන ඔබ දුන් තොරතුරු පමණක් එකතු කරයි. මෙය රෝග විනිශ්චයක් හෝ නිර්දේශයක් නොවේ." },
  singlish: { title: "Doctor visit ekata Q&A", intro: "Doctor ta kiyanna one de prepare karaganna prashna kihipayakata pilithuru denna. Me chat eken rogayak identify karanne naha.", privacy: "Ona bhashawakin uththara denna. AI translation thoragaththoth prashna saha uththara cloud AI ekata yawala chat eke bhashawen pennanawa. Mul uththara ekka sasandanna. AI nathuwa uththara me tab eke witharai.", you: "Oba", empty: "Pilithuru dunne naha. Note ekak hadanna one nam ayeth patan ganna.", start: "AI translation ekka patan ganna", local: "AI nathuwa idiriyata yanna", translating: "Translate karanawa…", failed: "Translate karanna bari una. Uththara makila naha. Ayeth try karanna.", send: "Idiriyata", skip: "Skip karanna", finish: "Mage note eka hadanna", done: "Doctor ta pennanna oyage note eka", restart: "Ayeth patan ganna", copy: "Note eka copy karanna", copied: "Copy kala", placeholder: "Oyage wachan walin pilithura liyanna", note: "Me note eke thiyenne oba dunna thorathuru witharai. Me diagnosis ekak ho recommendation ekak nemei." },
};

export default function DoctorVisitChat({ language = "en" }) {
  const [saved] = useState(() => readTabValue("visit", {}));
  const [chatLanguage, setChatLanguage] = useState(saved.chatLanguage ?? language);
  const [mode, setMode] = useState(saved.mode ?? null);
  const [answers, setAnswers] = useState(saved.answers ?? []);
  const [draft, setDraft] = useState(saved.draft ?? "");
  const [copied, setCopied] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [failed, setFailed] = useState(false);
  const messagesRef = useRef(null);
  const request = useRef(null);
  const questions = questionSets[chatLanguage] || questionSets.en;
  const copy = labels[chatLanguage] || labels.en;
  const currentQuestion = questions[answers.length];

  const visitNote = answers
    .map((answer, index) => answer.text ? `${index + 1}. ${questions[index]}\n${answer.text}` : "")
    .filter(Boolean)
    .join("\n\n");

  useLayoutEffect(() => {
    writeTabValue("visit", { chatLanguage, mode, answers, draft });
  }, [chatLanguage, mode, answers, draft]);

  useLayoutEffect(() => {
    const messages = messagesRef.current;
    if (messages) messages.scrollTop = messages.scrollHeight;
  }, [answers]);

  useLayoutEffect(() => () => request.current?.abort(), []);

  function start(nextMode) {
    setAnswers([]);
    setDraft("");
    setCopied(false);
    setFailed(false);
    setMode(nextMode);
  }

  async function translate(entries, targetLanguage) {
    const items = entries.filter((entry) => entry.original).map((entry) => ({
      question: entry.question, answer: entry.original,
    }));
    if (mode !== "ai" || !items.length) return entries;

    setTranslating(true);
    request.current = new AbortController();
    try {
      const response = await fetch("/api/ai/translate-visit-answers", {
        method: "POST", headers: { "Content-Type": "application/json" },
        signal: AbortSignal.any([request.current.signal, AbortSignal.timeout(70_000)]),
        body: JSON.stringify({ items, language: targetLanguage, consent: true }),
      });
      if (response.status === 429) {
        setFailed("busy");
        return null;
      }
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!Array.isArray(data.answers) || data.answers.length !== items.length
        || data.answers.some((text) => typeof text !== "string" || !text.trim())) throw new Error();
      let index = 0;
      return entries.map((entry) => entry.original ? { ...entry, text: data.answers[index++] } : entry);
    } catch {
      setFailed(true);
      return null;
    } finally {
      setTranslating(false);
    }
  }

  async function changeLanguage(nextLanguage) {
    setFailed(false);
    const translated = await translate(answers, nextLanguage);
    if (!translated) return;
    setAnswers(translated);
    setChatLanguage(nextLanguage);
    setCopied(false);
  }

  async function saveAnswer(answer) {
    setFailed(false);
    const original = answer.trim();
    const translated = await translate([{ question: currentQuestion, original, text: original }], chatLanguage);
    if (!translated) return;
    setAnswers((current) => [...current, translated[0]]);
    setDraft("");
  }

  async function copyNote() {
    try {
      await navigator.clipboard.writeText(visitNote);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="preparation-panel visit-chat" aria-labelledby="visit-chat-title">
      <h2 id="visit-chat-title">{copy.title}</h2>
      <p>{copy.intro}</p>
      <p className="visit-chat-privacy">{copy.privacy}</p>

      <div className="visit-chat-language">
        <label htmlFor="visit-chat-language">{chatLanguage === "si" ? "භාෂාව" : chatLanguage === "singlish" ? "Bhashawa" : "Chat language"}</label>
        <select id="visit-chat-language" value={chatLanguage} disabled={translating} onChange={(event) => changeLanguage(event.target.value)}>
          <option value="en">English</option>
          <option value="si">සිංහල</option>
          <option value="singlish">Singlish</option>
        </select>
      </div>

      {!mode ? (
        <div className="visit-chat-actions">
          <button className="upload-button" type="button" onClick={() => start("ai")}>{copy.start}</button>
          <button className="secondary-button" type="button" onClick={() => start("local")}>{copy.local}</button>
        </div>
      ) : (
        <>
          <div className="visit-chat-messages" aria-live="polite" ref={messagesRef}>
            {answers.map((answer, index) => (
              <div className="visit-chat-turn" key={`turn-${index}`}>
                <article className="visit-chat-bubble assistant"><strong>Q{index + 1}</strong><p>{questions[index]}</p></article>
                <article className="visit-chat-bubble user">
                  <strong>{copy.you}</strong><p dir="auto">{answer.text || copy.skip}</p>
                  <OriginalAnswer original={answer.original} translation={answer.text} language={chatLanguage} />
                </article>
              </div>
            ))}
            {currentQuestion && <article className="visit-chat-bubble assistant"><strong>Q{answers.length + 1}</strong><p>{currentQuestion}</p></article>}
          </div>

          {translating && <p role="status">{copy.translating}</p>}
          {failed && <div role="alert">
            <p>{failed === "busy" ? {
              en: "AI translation is busy. Your answers are still here. Try later or continue without AI.",
              si: "දැනට AI පරිවර්තන සීමාවට ළඟා වෙලා. පිළිතුරු මකා නැහැ. පසුව උත්සාහ කරන්න හෝ AI නැතිව ඉදිරියට යන්න.",
              singlish: "AI translation limit ekata awilla. Uththara makila naha. Passe try karanna nathnam AI nathuwa idiriyata yanna.",
            }[chatLanguage] : copy.failed}</p>
            <button className="secondary-button" type="button" onClick={() => {
              setMode("local");
              setAnswers(answers.map((entry) => ({ ...entry, text: entry.original })));
              setFailed(false);
              setCopied(false);
            }}>{copy.local}</button>
          </div>}
          {currentQuestion ? (
            <form className="visit-chat-form" onSubmit={(event) => { event.preventDefault(); saveAnswer(draft); }}>
              <label className="sr-only" htmlFor="visit-chat-answer">{copy.placeholder}</label>
              <textarea id="visit-chat-answer" dir="auto" rows={3} maxLength={500} disabled={translating} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={copy.placeholder} />
              <div className="visit-chat-actions">
                <button className="upload-button" type="submit" disabled={translating || !draft.trim()}>{copy.send}</button>
                <button className="secondary-button" type="button" disabled={translating} onClick={() => saveAnswer("")}>{copy.skip}</button>
              </div>
            </form>
          ) : (
            <section className="visit-note" aria-labelledby="visit-note-title">
              <h3 id="visit-note-title">{copy.done}</h3>
              {visitNote ? <pre>{visitNote}</pre> : <p>{copy.empty}</p>}
              <p>{copy.note}</p>
              {visitNote && <button className="secondary-button" type="button" disabled={translating} onClick={copyNote}>{copied ? copy.copied : copy.copy}</button>}
            </section>
          )}
          <button className="secondary-button" type="button" disabled={translating} onClick={() => start(null)}>{copy.restart}</button>
        </>
      )}
    </section>
  );
}
