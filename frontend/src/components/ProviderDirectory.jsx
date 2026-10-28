import { useState } from "react";
import "./ProviderDirectory.css";

const districts = [
  "Ampara", "Anuradhapura", "Badulla", "Batticaloa", "Colombo", "Galle", "Gampaha", "Hambantota", "Jaffna", "Kalutara", "Kandy", "Kegalle", "Kilinochchi", "Kurunegala", "Mannar", "Matale", "Matara", "Monaragala", "Mullaitivu", "Nuwara Eliya", "Polonnaruwa", "Puttalam", "Ratnapura", "Trincomalee", "Vavuniya",
];

const verificationLinks = [
  { title: "Verify a doctor's registration", source: "Sri Lanka Medical Council (SLMC)", href: "https://www.slmc.gov.lk/public/index.php/en/services/public" },
  { title: "Government health institutions", source: "Ministry of Health", href: "https://www.health.gov.lk/moh-page/health-institutions/" },
  { title: "Registered private medical institutions", source: "Private Health Services Regulatory Council (PHSRC)", href: "https://www.phsrc.lk/pages_e.php?id=12" },
];

export default function ProviderDirectory() {
  const [district, setDistrict] = useState("Colombo");
  const [specialty, setSpecialty] = useState("");
  const [suggestions, setSuggestions] = useState(null);
  const [searchError, setSearchError] = useState("");
  const [loading, setLoading] = useState(false);

  async function searchDoctors(event) {
    event.preventDefault();
    setLoading(true);
    setSearchError("");
    setSuggestions(null);
    try {
      const response = await fetch("/api/ai/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ specialty: specialty.trim(), district }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Gemini could not find doctor suggestions.");
      setSuggestions(data);
    } catch (error) {
      setSearchError(error.message || "Gemini could not search current sources.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="preparation-panel" aria-labelledby="directory-title">
      <h2 id="directory-title">Find doctors in Sri Lanka</h2>
      <p>Gemini searches current web sources for doctors by specialty and district. Suggestions are unverified search results, not endorsements.</p>

      <form className="directory-filter" onSubmit={searchDoctors}>
        <label htmlFor="health-district">District</label>
        <select id="health-district" value={district} onChange={(event) => setDistrict(event.target.value)}>
          {districts.map((item) => <option value={item} key={item}>{item}</option>)}
        </select>

        <label htmlFor="doctor-specialty">Specialty or doctor search term</label>
        <input id="doctor-specialty" value={specialty} onChange={(event) => setSpecialty(event.target.value)} maxLength={100} required placeholder="e.g. cardiologist" />
        <button className="upload-button directory-search-link" type="submit" disabled={loading || !specialty.trim()}>{loading ? "Gemini is searching…" : "Ask Gemini to find doctors"}</button>
      </form>

      {searchError && <p className="directory-search-error" role="status">{searchError}</p>}
      {suggestions && (
        <div className="directory-suggestions" aria-live="polite">
          <h3>Gemini suggestions</h3>
          <p>{suggestions.summary || "No suggestions were returned."}</p>
          {suggestions.sources?.length > 0 && <>
            <h4>Current web sources</h4>
            <ul>{suggestions.sources.map((source, index) => <li key={`${source.url}-${index}`}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a></li>)}</ul>
          </>}
        </div>
      )}

      <div className="official-directory-links">
        <h3>Verify independently</h3>
        <ul>
          {verificationLinks.map((link) => <li key={link.title}><a href={link.href} target="_blank" rel="noreferrer">{link.title}</a><span>{link.source}</span></li>)}
        </ul>
      </div>

      <p className="directory-verification-note">Search results can be incomplete. Check the linked sources and confirm a doctor's current registration with SLMC before arranging care. No appointment, referral, diagnosis, or treatment recommendation is made here.</p>
    </section>
  );
}
