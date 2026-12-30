export default function OriginalAnswer({ original, translation, language }) {
  if (!original || original === translation) return null;
  return (
    <details className="original-answer">
      <summary>{language === "si" ? "මුල් පිළිතුර බලන්න" : language === "singlish" ? "Mulin dunna pilithura balanna" : "Show original answer"}</summary>
      <p dir="auto">{original}</p>
    </details>
  );
}
