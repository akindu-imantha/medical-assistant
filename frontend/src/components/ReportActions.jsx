import { translate as t } from "../utils/i18n";

export default function ReportActions({ onBack, backLabel, onClear, language }) {
  return (
    <div className="report-actions">
      <button className="back-button" type="button" onClick={onBack}>
        <span aria-hidden="true">←</span> {t(backLabel, language)}
      </button>
      <button className="secondary-button clear-report" type="button" onClick={onClear}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
        </svg>
        {t("Clear & start new report", language)}
      </button>
    </div>
  );
}
