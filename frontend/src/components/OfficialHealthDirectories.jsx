import { translate as t } from "../utils/i18n";

const officialDirectories = [
  { title: "Government health institutions", source: "Sri Lanka Ministry of Health", href: "https://www.health.gov.lk/si/health-institutions-in-sri-lanka/" },
  { title: "Government hospital contacts", source: "Ministry of Health Directory System", href: "https://mohdirectory.health.gov.lk/" },
  { title: "Registered private medical institutions", source: "Private Health Services Regulatory Council (PHSRC)", href: "https://www.phsrc.lk/pages_e.php?id=12" },
  { title: "Verify a doctor's registration", source: "Sri Lanka Medical Council (SLMC)", href: "https://www.slmc.gov.lk/public/index.php/en/services/public" },
];

export default function OfficialHealthDirectories({ language }) {
  return (
    <section className="preparation-panel official-directories" aria-labelledby="official-directories-title">
      <h2 id="official-directories-title">{t("Official health directories", language)}</h2>
      <p>{t("Use these official sources to check facility details and practitioner registration. This app does not search for or endorse providers.", language)}</p>
      <ul>
        {officialDirectories.map((directory) => (
          <li key={directory.href}>
            <a href={directory.href} target="_blank" rel="noreferrer">{t(directory.title, language)}</a>
            <span>{t(directory.source, language)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
