import { useRef, useState } from "react";
import { fictionalProviders } from "../data/appointmentPreparation";
import { filterProviders } from "../utils/appointmentPreparation";

function ProviderCard({ provider }) {
  return (
    <article className="provider-card" aria-labelledby={`provider-${provider.id}`}>
      <span className="provider-label">Fictional profile</span>
      <h3 id={`provider-${provider.id}`}>{provider.name}</h3>
      <p className="provider-clinic">{provider.clinic}</p>
      <p>{provider.description}</p>
      <button className="upload-button" type="button" disabled aria-describedby="directory-notice">
        Booking unavailable
      </button>
    </article>
  );
}

export default function ProviderDirectory() {
  const [search, setSearch] = useState("");
  const searchRef = useRef(null);
  const providers = filterProviders(fictionalProviders, search);

  return (
    <section className="preparation-panel" aria-labelledby="directory-title">
      <h2 id="directory-title">Fictional Provider Directory</h2>
      <p id="directory-notice">All profiles and clinic names below are invented demonstration placeholders. They are not recommendations or real services. Booking is unavailable in this prototype.</p>
      <div className="directory-filter">
        <label htmlFor="provider-search">Filter by provider or fictional clinic name</label>
        <div className="preparation-input-row">
          <input
            id="provider-search"
            type="search"
            value={search}
            ref={searchRef}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="For example, Paperleaf"
            autoComplete="off"
            aria-controls="provider-results"
          />
          <button className="secondary-button" type="button" onClick={() => {
            setSearch("");
            searchRef.current.focus();
          }}>Clear filter</button>
        </div>
      </div>
      <p className="preparation-status" role="status">{providers.length} of {fictionalProviders.length} fictional profiles shown</p>
      <div id="provider-results" className="provider-grid">
        {providers.map((provider) => <ProviderCard key={provider.id} provider={provider} />)}
      </div>
      {providers.length === 0 && <p className="directory-empty">No fictional profiles match. Try another name or clear the filter.</p>}
    </section>
  );
}
