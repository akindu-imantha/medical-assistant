
import { useEffect, useRef, useState } from "react";
import ReportsView from "./components/ReportsView";
import usePageTransition from "./hooks/usePageTransition";
import { translate as t } from "./utils/i18n";
import { readStoredValue, writeStoredValue } from "./utils/storage";
import { readTabValue, writeTabValue } from "./utils/tabSession";
import "./App.css";

function Icon({ name }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {name === "upload" && <><path d="M12 16V3m-5 5 5-5 5 5" /><path d="M4 15v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5" /></>}
      {name === "report" && <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z" /><path d="M14 3v6h6M8 13h8m-8 4h5" /></>}
      {name === "conversation" && <><path d="M21 11a8 8 0 0 1-8 8H8l-5 3V7a4 4 0 0 1 4-4h6a8 8 0 0 1 8 8Z" /><path d="M7 9h9m-9 4h6" /></>}
      {name === "arrow" && <path d="M4 12h16m-6-6 6 6-6 6" />}
      {name === "moon" && <path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z" />}
      {name === "sun" && <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>}
    </svg>
  );
}

const steps = [
  { icon: "upload", title: "Upload Your Report", description: "Get a plain-language explanation of your report for discussion with a healthcare professional." },
  { icon: "report", title: "Understand the Information", description: "Explore medical terms and report information in clear, everyday language." },
  { icon: "conversation", title: "Prepare for Your Appointment", description: "Feel more prepared to ask questions and discuss your report with your healthcare professional." },
];

function App() {
  const [theme, setTheme] = useState(() => readStoredValue("app-theme") === "dark" ? "dark" : "light");
  const nextTheme = theme === "dark" ? "light" : "dark";
  function toggleTheme() {
    document.documentElement.dataset.theme = nextTheme;
    writeStoredValue("app-theme", nextTheme);
    setTheme(nextTheme);
  }
  const [language, setLanguage] = useState(() => {
    const savedLanguage = readTabValue("language", readStoredValue("app-language"));
    return ["si", "en", "singlish"].includes(savedLanguage) ? savedLanguage : "en";
  });
  const [isLanguageChanging, setIsLanguageChanging] = useState(false);
  const languageTimer = useRef(null);
  const [showHowDetails, setShowHowDetails] = useState(false);
  function changeLanguage(nextLanguage) {
    window.clearTimeout(languageTimer.current);
    setIsLanguageChanging(true);
    setLanguage(nextLanguage);
    writeStoredValue("app-language", nextLanguage);
    document.documentElement.lang = nextLanguage === "si" ? "si" : "en";
    languageTimer.current = window.setTimeout(() => setIsLanguageChanging(false), 420);
  }
  function toggleLanguage() { changeLanguage(language === "en" ? "si" : "en"); }
  function revealHowDetails(event) {
    event.preventDefault();
    setShowHowDetails(true);
    document.getElementById("how-it-works")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  const { view, phase, navigate, mainRef, contentRef, transitionStyle } = usePageTransition();
  const isChangingPage = phase !== "idle";
  const pageTitleId = {
    home: "hero-title",
    upload: "upload-title",
    preparation: "preparation-title",
  }[view];
  const [message, setMessage] = useState("Connecting...");
  const [status, setStatus] = useState("loading");
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  useEffect(() => {
    writeTabValue("language", language);
    document.documentElement.lang = language === "si" ? "si" : "en";
  }, [language]);

  useEffect(() => {
    const loadingTimer = window.setTimeout(() => setIsInitialLoading(false), 850);
    async function checkBackend() {
      try {
        const response = await fetch(
          "/api/health"
        );

        if (!response.ok) {
          throw new Error("Backend request failed");
        }

        const data = await response.json();

        setMessage(data.message);
        setStatus("connected");
      } catch (error) {
        console.error(error);
        setMessage("Unable to connect to backend");
        setStatus("error");
      }
    }

    checkBackend();
    return () => window.clearTimeout(loadingTimer);
  }, []);

  return (
    <div className={`homepage${isLanguageChanging ? " language-changing" : ""}`} id="home" lang={language}>
      {isInitialLoading && <div className="startup-loader" role="status" aria-live="polite"><div className="startup-loader-brand"><span className="brand-mark" aria-hidden="true">+</span><span className="startup-loader-name">AI Medical<span className="brand-subtitle">Report Assistant</span></span></div><span className="startup-loader-spinner" aria-hidden="true" /><strong>Getting things ready</strong><span className="startup-loader-caption">Loading your report assistant…</span></div>}
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="site-header">
        <div className="page-width header-content">
          <a className="brand" href="#home" onClick={(event) => {
            event.preventDefault();
            navigate("home");
            if (view === "home" && !isChangingPage) window.scrollTo(0, 0);
          }} aria-disabled={isChangingPage} aria-label="AI Medical Report Assistant home">
            <span className="brand-mark" aria-hidden="true">+</span>
            <span className="brand-name">AI Medical<span className="brand-subtitle">Report Assistant</span></span>
          </a>
          <nav className="navigation" data-view={view === "home" ? "home" : "upload"} aria-label="Main navigation">
            <button type="button" onClick={() => navigate("home")} aria-disabled={isChangingPage} aria-current={view === "home" ? "page" : undefined}>{t("Home", language)}</button>
            <button type="button" onClick={() => navigate("upload")} aria-disabled={isChangingPage} aria-current={view !== "home" ? "page" : undefined}>{t("Reports", language)}</button>
            <button className="language-toggle" type="button" onClick={toggleLanguage} aria-label={language === "en" ? "Switch language to Sinhala" : "භාෂාව English වෙත මාරු කරන්න"}>{language === "en" ? "සිංහල" : "English"}</button>
            <button className="theme-toggle" type="button" onClick={toggleTheme} title={t(theme === "dark" ? "Light mode" : "Dark mode", language)} aria-label={t(theme === "dark" ? "Light mode" : "Dark mode", language)}>
              <Icon name={theme === "dark" ? "sun" : "moon"} />
            </button>
          </nav>
        </div>
      </header>
      <main
        id="main-content"
        className={`page-shell${isChangingPage ? " is-transitioning" : ""}`}
        style={transitionStyle}
        tabIndex={-1}
        ref={mainRef}
        aria-busy={isChangingPage}
        aria-labelledby={pageTitleId}
      >
        <div className={`page-content page-${phase}`} ref={contentRef} inert={isChangingPage}>
        {view === "home" && (
          <>
        <section className="hero page-width" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="eyebrow"><span aria-hidden="true"></span>{t("Clarity for your health journey", language)}</p>
            <h1 id="hero-title">{t("Understand Your Medical Reports", language)} <span>{t("with Confidence", language)}</span></h1>
            <p className="hero-description">{t("Medical language can feel overwhelming. We’re creating a simpler way to understand your reports, explore unfamiliar terms, and prepare for conversations with your healthcare professional.", language)}</p>
            <div className="hero-actions">
              <button className="upload-button" type="button" onClick={() => navigate("upload")} aria-describedby="upload-note"><Icon name="upload" />{t("Upload Report", language)}</button>
              <a className="how-link" href="#how-it-works" onClick={revealHowDetails}>{t("See how it works", language)} <Icon name="arrow" /></a>
            </div>
            <p className="availability-note" id="upload-note">{t("Get a plain-language explanation of your report for discussion with a healthcare professional.", language)}</p>
          </div>
          <div className="hero-visual" aria-hidden="true">
            <div className="visual-orbit orbit-one"></div>
            <div className="visual-orbit orbit-two"></div>
            <div className="report-preview">
              <div className="preview-topline"><span className="preview-icon"><Icon name="report" /></span><span>MADE FOR UNDERSTANDING</span></div>
              <h2>A little clarity.<br />A more confident you.</h2>
              <div className="document-lines"><span></span><span></span><span></span></div>
              <div className="preview-highlight"><span className="highlight-mark">Aa</span><div><strong>Medical terms, made clearer</strong><p>A space for everyday language.</p></div></div>
              <div className="preview-bottom"><span className="small-cross">+</span> Your report. Your understanding.</div>
            </div>
            <div className="conversation-note"><span className="note-icon"><Icon name="conversation" /></span><div><strong>Better questions start here</strong><span>For your next appointment</span></div></div>
          </div>
        </section>
        <section className={`how-section${showHowDetails ? " is-revealed" : ""}`} id="how-it-works" aria-labelledby="how-title">
          <div className="page-width">
            <div className="section-heading"><p className="eyebrow">{t("A simpler way forward", language)}</p><h2 id="how-title">{t("How It Works", language)}</h2><p>{t("Designed to help you move from unfamiliar words to more informed conversations.", language)}</p></div>
            <div className="steps-grid">
              {steps.map((step, index) => (
                <article className="step-card" key={step.title}>
                  <div className="step-topline"><span className="step-icon"><Icon name={step.icon} /></span><span className="step-number">0{index + 1}</span></div>
                  <h3>{t(step.title, language)}</h3><p>{t(step.description, language)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
          </>
        )}
        <div hidden={view === "home"} aria-hidden={view === "home"} inert={view === "home"}>
          <ReportsView view={view} onNavigate={navigate} language={language} />
        </div>
        </div>
      </main>
      <footer className="site-footer">
        <div className="page-width footer-content">
          <div className="footer-disclaimer"><p className="footer-label">{t("Understanding supports better conversations.", language)}</p><p>{t("This tool is for educational information only and is not a substitute for professional medical advice, diagnosis, or treatment. Discuss your reports with a qualified healthcare professional.", language)}</p></div>
          <div className={`connection-status ${status}`} role="status" title={message}>
            <span className="status-dot" aria-hidden="true"></span>
            {status === "connected" ? t("Connected", language) : status === "error" ? t("Offline", language) : t("Connecting…", language)}
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
