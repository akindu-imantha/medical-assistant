import { useEffect, useState } from "react";
import "./MedicalQuestionAssistant.css";

export default function MedicalQuestionAssistant({ language = "en" }) {
  const [connection, setConnection] = useState({ checking: true, available: false, message: "Checking cloud AI…" });
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);

  async function retryConnection() {
    setConnection({ checking: true, available: false, message: "Checking cloud AI…" });
    try {
      const response = await fetch("/api/ai/status?for=assistant", { signal: AbortSignal.timeout(12_000) });
      if (!response.ok) throw new Error("Backend returned an error.");
      setConnection({ checking: false, ...(await response.json()) });
    } catch {
      setConnection({ checking: false, available: false, message: "Could not check the cloud AI connection. Check that the backend is running, then try again." });
    }
  }

  useEffect(() => {
    let isActive = true;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12_000);

    fetch("/api/ai/status?for=assistant", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Backend returned an error.");
        return response.json();
      })
      .then((data) => {
        if (isActive) setConnection({ checking: false, ...data });
      })
      .catch(() => {
        if (isActive) setConnection({
          checking: false,
          available: false,
          message: "Could not check the cloud AI connection. Check that the backend is running, then try again.",
        });
      })
      .finally(() => clearTimeout(timeoutId));

    return () => {
      isActive = false;
      controller.abort();
      clearTimeout(timeoutId);
    };
  }, []);
  async function handleSubmit(event) {
    event.preventDefault();
    const currentQuestion = question.trim();
    if (!currentQuestion || isSending) return;

    setIsSending(true);
    setError("");
    setMessages((current) => [...current, { role: "user", text: currentQuestion }]);
    setQuestion("");

    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: currentQuestion, language }),
      });
      const data = await response.json();

      if (!response.ok) throw new Error(data.message || "The assistant could not answer right now.");
      setMessages((current) => [...current, { role: "assistant", text: data.answer }]);
    } catch (requestError) {
      setError(requestError.message || "The assistant could not answer right now.");
    } finally {
      setIsSending(false);
    }
  }

  return (
    <section className="medical-assistant" aria-labelledby="medical-assistant-title">
      <p className="eyebrow">{language === "si" ? "විකල්ප AI සහාය" : language === "singlish" ? "Optional AI udawwa" : "Optional cloud AI"}</p>
      <h2 id="medical-assistant-title">{language === "si" ? "වෛද්‍ය වචනයක් ගැන අහන්න" : language === "singlish" ? "Medical wachanayak gana ahanna" : "Ask about a medical term"}</h2>
      <p className="assistant-intro">
        {language === "si" ? "වෛද්‍ය වචනයක් හෝ කෙටි යෙදුමක් ගැන සාමාන්‍ය පැහැදිලි කිරීමක් අහන්න. පිළිතුර සිංහලෙන් ලැබේ." : language === "singlish" ? "Medical wachanayak hari short form ekak gana simple therumak ahanna. Pilithura Singlish walin labenawa." : "Ask for a general explanation of a word or abbreviation. The assistant can reply in Sinhala, English, or Singlish."}
      </p>

      <div className={`assistant-connection${connection.available ? " is-ready" : ""}`} role="status">
        <span className="assistant-connection-dot" aria-hidden="true" />
        {connection.checking ? (language === "si" ? "AI සම්බන්ධතාව පරීක්ෂා කරමින්…" : language === "singlish" ? "AI connection eka check karanawa…" : "Checking cloud AI…") : connection.available ? (language === "si" ? "AI සහාය සූදානම්" : language === "singlish" ? "AI udawwa ready" : connection.message) : (language === "si" ? "AI සහායට සම්බන්ධ විය නොහැක. Backend එක ක්‍රියාත්මකදැයි පරීක්ෂා කරන්න." : language === "singlish" ? "AI ekata connect wenna ba. Backend eka run wenawada balanna." : connection.message)}
      </div>

      {!connection.checking && !connection.available && (
        <button className="secondary-button" type="button" onClick={retryConnection}>Check connection again</button>
      )}
      <div className="assistant-privacy">
        {language === "si" ? "සාමාන්‍ය දැනුමට අදාළ ප්‍රශ්න පමණක් අසන්න. නම්, පුද්ගලික තොරතුරු, සැබෑ වාර්තා හෝ පරීක්ෂණ ප්‍රතිඵල ඇතුළත් නොකරන්න. මෙම සහායකයාට ඔබේ සෞඛ්‍ය තත්ත්වය ඇගයීමට හෝ රෝග විනිශ්චය/ප්‍රතිකාර උපදෙස් දීමට නොහැකිය." : language === "singlish" ? "General knowledge prashna witharak ahanna. Names, personal details, real reports hari test results hari danna epa. Me assistant ta oyage health eka assess karanna ho diagnosis/treatment advice denna ba." : "Use general questions only. Do not enter names, personal details, real report text, or test results. This assistant cannot assess your health or give diagnosis or treatment advice."}
      </div>

      {messages.length > 0 && (
        <div className="assistant-messages" aria-live="polite" aria-label="Conversation">
          {messages.map((item, index) => (
            <article className={`assistant-message ${item.role}`} key={`${item.role}-${index}`}>
            <strong>{item.role === "user" ? (language === "si" ? "ඔබ" : language === "singlish" ? "Oba" : "You") : (language === "si" ? "AI සහායක" : language === "singlish" ? "AI assistant" : "Assistant")}</strong>
              <p>{item.text}</p>
            </article>
          ))}
          {isSending && <p className="assistant-waiting">{language === "si" ? "පැහැදිලි කිරීම සකස් කරමින්…" : language === "singlish" ? "Pahadili kirima hadanawa…" : "Preparing an explanation…"}</p>}
        </div>
      )}

      <form className="assistant-form" onSubmit={handleSubmit}>

        <label htmlFor="assistant-question">{language === "si" ? "ඔබේ සාමාන්‍ය ප්‍රශ්නය" : language === "singlish" ? "Oyage samanya prashnaya" : "Your general question"}</label>
        <textarea
          id="assistant-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={600}
          rows={3}
          placeholder={language === "si" ? "‘specimen’ කියන්නේ මොකක්ද?" : language === "singlish" ? "‘specimen’ kiyanne mokakda?" : "What does ‘specimen’ mean?"}
          required
        />
        <div className="assistant-form-footer">
          <span>{question.length}/600 characters</span>
          <button className="upload-button" type="submit" disabled={!connection.available || isSending || !question.trim()}>
            {isSending ? (language === "si" ? "අසමින්…" : language === "singlish" ? "Ahannawa…" : "Asking…") : (language === "si" ? "ප්‍රශ්නය අහන්න" : language === "singlish" ? "Ahanna" : "Ask assistant")}
          </button>
        </div>
      </form>

      {error && <p className="assistant-error" role="alert">{error}</p>}
    </section>
  );
}
