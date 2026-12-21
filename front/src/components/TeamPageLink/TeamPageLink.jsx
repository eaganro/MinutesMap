import { createContext, useContext } from 'react';
import Link from '../../routing/Link';
import { getPlayerPath, getTeamPath } from '../../routing/routes';
import './TeamPageLink.scss';

// The season these links open, from the game on screen; null is the current one.
const LinkSeasonContext = createContext(null);
export const LinkSeasonProvider = LinkSeasonContext.Provider;
export const useLinkSeason = () => useContext(LinkSeasonContext);

/** A team's name, linking to its page (plain text without a tricode). */
export default function TeamPageLink({ abbr, children, ...rest }) {
  const season = useLinkSeason();
  return (
    <Link className="teamPageLink" {...rest} href={getTeamPath(abbr, season)}>
      {children}
    </Link>
  );
}

/** A player's name, linking to their page (plain text without an id). */
export function PlayerPageLink({ id, name, children, ...rest }) {
  const season = useLinkSeason();
  return (
    <Link className="teamPageLink" {...rest} href={getPlayerPath(id, name, season)}>
      {children}
    </Link>
  );
}
