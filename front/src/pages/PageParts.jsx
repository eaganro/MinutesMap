import CircularProgress from '@mui/material/CircularProgress';
import CardSection from '../components/CardSection/CardSection';
import Select from '../components/Controls/Select';
import { navigate } from '../routing/router';
import { getKnownSeasons } from '../domain/season/seasons';

/** Picks a season; `getPath(season)` is where this page shows it. */
export function SeasonSelect({ season, getPath }) {
  const known = getKnownSeasons();
  const seasons = known.includes(season) ? known : [season, ...known];
  return (
    <Select
      label="Season"
      options={seasons.map((value) => ({ value, label: value }))}
      value={season}
      onChange={(next) => navigate(getPath(next === known[0] ? null : next))}
    />
  );
}

/** The heading of a page whose cards have none: its title, a note, its controls and the season. */
export function PageHead({ title, note = null, controls, season, getPath }) {
  return (
    <div className="pageHead">
      <h1>{title}</h1>
      {note && <p>{note}</p>}
      <div className="pageHeadControls">{controls}</div>
      <SeasonSelect season={season} getPath={getPath} />
    </div>
  );
}

/** A card with a heading row (see CardSection), or without one when it has no title. */
export function PageCard({ title = null, children, ...rest }) {
  return (
    <div className="pageCard">
      {title ? (
        <CardSection title={title} {...rest}>
          {children}
        </CardSection>
      ) : (
        children
      )}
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
      <button type="button" className="controlButton" onClick={retry}>
        Retry
      </button>
    </div>
  );
}
