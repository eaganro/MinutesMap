import { useId } from 'react';
import CircularProgress from '@mui/material/CircularProgress';
import { navigate } from '../routing/router';
import { getKnownSeasons } from '../domain/season/seasons';

/** Picks a season; `getPath(season)` is where this page shows it. */
export function SeasonSelect({ season, getPath }) {
  const known = getKnownSeasons();
  const seasons = known.includes(season) ? known : [season, ...known];
  return (
    <select
      className="seasonSelect"
      aria-label="Season"
      value={season}
      onChange={(event) => {
        const next = event.target.value;
        navigate(getPath(next === known[0] ? null : next));
      }}
    >
      {seasons.map((value) => (
        <option key={value} value={value}>
          {value}
        </option>
      ))}
    </select>
  );
}

/** A card with a heading, a short note and controls on the right. */
export function PageCard({ title, note, controls, className = '', children }) {
  const titleId = useId();
  return (
    <div className={`pageCard ${className}`} role="region" aria-labelledby={titleId}>
      <div className="pageCardHead">
        <h2 id={titleId}>{title}</h2>
        {note && <p>{note}</p>}
        {controls && <div className="pageCardControls">{controls}</div>}
      </div>
      {children}
    </div>
  );
}

/** Loading, missing or failed data, in place of a page or card's content. */
export function DataMessage({ status, retry, loading = 'Loading…', missing }) {
  if (status === 'loading') {
    return (
      <div className="pageMessage appearsLate" role="status">
        <CircularProgress size={20} thickness={5} />
        <span>{loading}</span>
      </div>
    );
  }
  if (status === 'missing') {
    return (
      <div className="pageMessage" role="status">
        {missing}
      </div>
    );
  }
  return (
    <div className="pageMessage" role="alert">
      <span>Couldn’t load this. Check your connection and try again.</span>
      <button type="button" className="scControl isStandalone" onClick={retry}>
        Retry
      </button>
    </div>
  );
}
