export default function ExplanationSection({ id, number, title, children }) {
  return (
    <section className="explanation-section" aria-labelledby={id}>
      <div className="explanation-section-heading">
        <span className="explanation-number" aria-hidden="true">{number}</span>
        <h2 id={id}>{title}</h2>
      </div>
      {children}
    </section>
  );
}
