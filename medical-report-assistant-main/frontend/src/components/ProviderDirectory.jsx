import { useState } from "react";
import { translate as t } from "../utils/i18n";
import "./ProviderDirectory.css";

const districts = [
  "Ampara", "Anuradhapura", "Badulla", "Batticaloa", "Colombo", "Galle", "Gampaha", "Hambantota", "Jaffna", "Kalutara", "Kandy", "Kegalle", "Kilinochchi", "Kurunegala", "Mannar", "Matale", "Matara", "Monaragala", "Mullaitivu", "Nuwara Eliya", "Polonnaruwa", "Puttalam", "Ratnapura", "Trincomalee", "Vavuniya",
];

const officialDirectories = [
  { title: "Government hospital finder", source: "Ministry of Health", href: "https://www.health.gov.lk/si/health-institutions-in-sri-lanka/" },
  { title: "Government hospital contacts", source: "Ministry of Health Directory System", href: "https://mohdirectory.health.gov.lk/" },
  { title: "Government hospital list (2026)", source: "Ministry of Health", href: "https://www.health.gov.lk/wp-content/uploads/2025/06/Institution-List-2026-Updated.pdf" },
  { title: "Registered private medical institutions", source: "Private Health Services Regulatory Council (PHSRC)", href: "https://www.phsrc.lk/pages_e.php?id=12" },
  { title: "Verify a doctor's registration", source: "Sri Lanka Medical Council (SLMC)", href: "https://www.slmc.gov.lk/public/index.php/en/services/public" },
];

export default function ProviderDirectory({ language = "en" }) {
  const [district, setDistrict] = useState("");
  const [service, setService] = useState("government");
  const [specialty, setSpecialty] = useState("");
  const [places, setPlaces] = useState([]);
  const [searchError, setSearchError] = useState("");
  const [loading, setLoading] = useState(false);

  const serviceLabel = service === "government" ? "government hospital" : service === "private" ? "private hospital" : "doctor";
  const searchText = [service === "doctor" ? specialty.trim() : "", serviceLabel, district, "Sri Lanka"].filter(Boolean).join(" ");
  const mapSearch = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(searchText)}`;

  async function searchPlaces() {
    setLoading(true);
    setSearchError("");
    setPlaces([]);
    try {
      const response = await fetch("/api/providers/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ service, specialty: service === "doctor" ? specialty.trim() : "", district }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Could not search Google Maps.");
      setPlaces(data.places || []);
      if (!data.places?.length) setSearchError("No places were found. Try another search term or open Google Maps directly.");
    } catch (error) {
      setSearchError(error.message || "Could not search Google Maps.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="preparation-panel" aria-labelledby="directory-title">
      <h2 id="directory-title">{t("Find health services by district", language)}</h2>
      <p>Choose the district and type of service yourself. This directory does not use the report to diagnose a condition or select a doctor for you.</p>

      <div className="directory-filter">
        <label htmlFor="health-district">{t("District", language)}</label>
        <select id="health-district" value={district} onChange={(event) => setDistrict(event.target.value)}>
          <option value="">{t("Choose a district", language)}</option>
          {districts.map((item) => <option value={item} key={item}>{item}</option>)}
        </select>

        <label htmlFor="health-service">{t("Service type", language)}</label>
        <select id="health-service" value={service} onChange={(event) => setService(event.target.value)}>
          <option value="government">{t("Government hospitals", language)}</option>
          <option value="private">{t("Private hospitals", language)}</option>
          <option value="doctor">Doctors (you choose specialty)</option>
        </select>

        {service === "doctor" && (
          <>
            <label htmlFor="doctor-specialty">Specialty or search term (optional)</label>
            <input id="doctor-specialty" value={specialty} onChange={(event) => setSpecialty(event.target.value)} maxLength={80} placeholder="Enter a specialty you already know" />
          </>
        )}
      </div>

      {district ? (
        <div className="directory-search-result">
          <p>Search for <strong>{searchText}</strong></p>
          <div className="directory-search-actions">
            <button className="upload-button directory-search-link" type="button" onClick={searchPlaces} disabled={loading}>{loading ? t("Searching…", language) : t("Find places", language)}</button>
            <a className="directory-map-link" href={mapSearch} target="_blank" rel="noreferrer">{t("Open Google Maps", language)}</a>
          </div>
        </div>
      ) : <p className="preparation-status" role="status">Choose a district to build a search.</p>}

      {searchError && <p className="directory-search-error" role="status">{searchError}</p>}
      {places.length > 0 && (
        <div className="directory-place-results" aria-live="polite">
          <h3>Places found on Google Maps</h3>
          <ul>
            {places.map((place) => (
              <li key={place.id}>
                <a href={place.mapUrl} target="_blank" rel="noreferrer">{place.name}</a>
                <span>{place.address}</span>
                {place.rating != null && <span>Rating: {place.rating}{place.ratingCount != null ? ` (${place.ratingCount} reviews)` : ""}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="official-directory-links">
        <h3>{t("Official sources", language)}</h3>
        <ul>
          {officialDirectories.map((directory) => (
            <li key={directory.title}>
              <a href={directory.href} target="_blank" rel="noreferrer">{directory.title}</a>
              <span>{directory.source}</span>
            </li>
          ))}
        </ul>
      </div>

      <p className="directory-verification-note">Map results can be incomplete or outdated. Confirm public facilities with the Ministry of Health, private facilities with PHSRC, and a practitioner's current registration with SLMC before arranging care. No appointment or referral is made here.</p>
    </section>
  );
}
