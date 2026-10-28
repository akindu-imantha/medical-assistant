import { useMemo, useState } from "react";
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
  en: { title: "Guided Q&A for your visit", intro: "Answer a few optional questions to prepare what you want to tell a healthcare professional. This conversation does not try to identify a disease.", privacy: "Use synthetic/demo information only. Your answers stay on this page and are not sent to AI or saved.", you: "You", empty: "No answers were added. Restart if you want to prepare a note.", start: "Start questions", send: "Continue", skip: "Skip", finish: "Create my visit note", done: "Your note for the healthcare professional", restart: "Start again", copy: "Copy note", copied: "Copied", placeholder: "Type your answer in your own words", note: "This note contains only what you entered. It is not a diagnosis or recommendation." },
  si: { title: "වෛද්‍ය හමුවට සූදානම් වීමට Q&A", intro: "වෛද්‍යවරයාට කියන්න ඕන දේ සූදානම් කරගන්න ප්‍රශ්න කිහිපයකට පිළිතුරු දෙන්න. මෙය රෝගයක් හඳුනාගන්නේ නැහැ.", privacy: "කෘත්‍රිම/නිරූපණ තොරතුරු පමණක් භාවිත කරන්න. ඔබේ පිළිතුරු මේ පිටුවේ පමණයි; AI වෙත යවන්නේ හෝ සුරකින්නේ නැහැ.", you: "ඔබ", empty: "පිළිතුරු දීලා නැහැ. සටහනක් සකස් කිරීමට අවශ්‍ය නම් නැවත පටන් ගන්න.", start: "ප්‍රශ්න ආරම්භ කරන්න", send: "ඉදිරියට", skip: "මඟහරින්න", finish: "මගේ සටහන සකස් කරන්න", done: "වෛද්‍යවරයාට පෙන්වීමට ඔබේ සටහන", restart: "නැවත අරඹන්න", copy: "සටහන පිටපත් කරන්න", copied: "පිටපත් කළා", placeholder: "ඔබේ වචනවලින් පිළිතුර ලියන්න", note: "මෙම සටහන ඔබ දුන් තොරතුරු පමණක් එකතු කරයි. මෙය රෝග විනිශ්චයක් හෝ නිර්දේශයක් නොවේ." },
  singlish: { title: "Doctor visit ekata Q&A", intro: "Doctor ta kiyanna one de prepare karaganna prashna kihipayakata pilithuru denna. Me chat eken rogayak identify karanne naha.", privacy: "Synthetic/demo thorathuru witharak use karanna. Oyāge answers me page eke witharai; AI ta yawanne ho save karanne naha.", you: "Oba", empty: "Pilithuru dunne naha. Note ekak hadanna one nam ayeth patan ganna.", start: "Prashna patan ganna", send: "Idiriyata", skip: "Skip karanna", finish: "Mage note eka hadanna", done: "Doctor ta pennanna oyage note eka", restart: "Ayeth patan ganna", copy: "Note eka copy karanna", copied: "Copy kala", placeholder: "Oyage wachan walin pilithura liyanna", note: "Me note eke thiyenne oba dunna thorathuru witharai. Me diagnosis ekak ho recommendation ekak nemei." },
};

export default function DoctorVisitChat({ language = "en" }) {
  const [chatLanguage, setChatLanguage] = useState(language);
  const [active, setActive] = useState(false);
  const [answers, setAnswers] = useState([]);
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState(false);
  const questions = questionSets[chatLanguage] || questionSets.en;
  const copy = labels[chatLanguage] || labels.en;
  const complete = answers.length === questions.length;
  const currentQuestion = questions[answers.length];

  const visitNote = useMemo(() => answers
    .map((answer, index) => answer.trim() ? `${index + 1}. ${questions[index]}\n${answer.trim()}` : "")
    .filter(Boolean)
    .join("\n\n"), [answers, questions]);

  function start() {
    setAnswers([]);
    setDraft("");
    setCopied(false);
    setActive(true);
  }

  function saveAnswer(answer) {
    setAnswers((current) => [...current, answer.trim()]);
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
        <select id="visit-chat-language" value={chatLanguage} onChange={(event) => setChatLanguage(event.target.value)}>
          <option value="en">English</option>
          <option value="si">සිංහල</option>
          <option value="singlish">Singlish</option>
        </select>
      </div>

      {!active ? (
        <button className="upload-button" type="button" onClick={start}>{copy.start}</button>
      ) : (
        <>
          <div className="visit-chat-messages" aria-live="polite">
            {answers.map((answer, index) => (
              <div className="visit-chat-turn" key={`turn-${index}`}>
                <article className="visit-chat-bubble assistant"><strong>Q{index + 1}</strong><p>{questions[index]}</p></article>
                <article className="visit-chat-bubble user"><strong>{copy.you}</strong><p>{answer || copy.skip}</p></article>
              </div>
            ))}
            {currentQuestion && <article className="visit-chat-bubble assistant"><strong>Q{answers.length + 1}</strong><p>{currentQuestion}</p></article>}
          </div>

          {currentQuestion ? (
            <form className="visit-chat-form" onSubmit={(event) => { event.preventDefault(); saveAnswer(draft); }}>
              <label className="sr-only" htmlFor="visit-chat-answer">{copy.placeholder}</label>
              <textarea id="visit-chat-answer" rows={3} maxLength={500} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={copy.placeholder} />
              <div className="visit-chat-actions">
                <button className="upload-button" type="submit" disabled={!draft.trim()}>{copy.send}</button>
                <button className="secondary-button" type="button" onClick={() => saveAnswer("")}>{copy.skip}</button>
              </div>
            </form>
          ) : (
            <>
              {!complete && <button className="upload-button" type="button" onClick={() => setAnswers((current) => [...current, "Skipped"])}>{copy.finish}</button>}
              {complete && (
                <section className="visit-note" aria-labelledby="visit-note-title">
                  <h3 id="visit-note-title">{copy.done}</h3>
                  {visitNote ? <pre>{visitNote}</pre> : <p>{copy.empty}</p>}
                  <p>{copy.note}</p>
                  {visitNote && <button className="secondary-button" type="button" onClick={copyNote}>{copied ? copy.copied : copy.copy}</button>}
                </section>
              )}
              <button className="secondary-button" type="button" onClick={start}>{copy.restart}</button>
            </>
          )}
        </>
      )}
    </section>
  );
}
