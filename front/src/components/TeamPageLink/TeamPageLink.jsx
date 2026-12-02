import { getTeamPageUrl } from '../../helpers/teamPages';
import './TeamPageLink.scss';

// A team's name, linking to its page on the teams site (plain text without a tricode).
export default function TeamPageLink({ abbr, children }) {
  const href = getTeamPageUrl(abbr);
  if (!href) return children;
  return (
    <a className="teamPageLink" href={href}>
      {children}
    </a>
  );
}
