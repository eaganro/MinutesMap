import Link from '../routing/Link';
import { getTeamsPath } from '../routing/routes';
import { getCurrentSeason } from '../domain/season/seasons';
import DayPage from './DayPage';
import PlayerPage from './PlayerPage';
import PlayersPage from './PlayersPage';
import TeamPage from './TeamPage';
import TeamsPage from './TeamsPage';
import './SeasonPages.scss';

function NotFoundPage() {
  return (
    <div className="pageMessage">
      <h1>Page not found</h1>
      <p>
        See <Link href="/">today’s games</Link> or <Link href={getTeamsPath()}>the teams</Link>.
      </p>
    </div>
  );
}

function renderPage(route) {
  const season = route.season || getCurrentSeason();
  switch (route.name) {
    case 'teams':
      return <TeamsPage key={season} season={season} />;
    case 'team':
      return <TeamPage key={`${route.team}/${season}`} team={route.team} season={season} />;
    case 'players':
      return <PlayersPage key={season} season={season} />;
    case 'player':
      return (
        <PlayerPage key={`${route.playerId}/${season}`} playerId={route.playerId} season={season} />
      );
    case 'day':
      return <DayPage date={route.date} />;
    default:
      return <NotFoundPage />;
  }
}

/** The season side of the site: teams, players and each day's best performances. */
export default function SeasonPages({ route }) {
  return <main className="appMain seasonPage">{renderPage(route)}</main>;
}
