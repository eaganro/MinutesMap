import { useState } from 'react';
import Link from '../../routing/Link';
import { getGamePath } from '../../routing/routes';
import { formatShortDate } from '../../domain/game-selection/teamSchedule';
import { formatSigned } from '../../domain/season/box';
import { isCupFinal } from '../../domain/season/seasonTypes';
import './ResultsStrip.scss';

const describeGame = (game) =>
  `${formatShortDate(game.date)} ${game.isHome ? 'vs' : '@'} ${game.opponent}${isCupFinal(game) ? ', NBA Cup final' : ''}`;

export const getLargestMargin = (games) =>
  Math.max(1, ...games.map((game) => Math.abs(game.margin ?? 0)));

/**
 * Game-by-game margins: a bar up for a win and down for a loss, as tall as the margin,
 * each opening its game. `team` keeps that team's season in the strip on the game page.
 * Games to come are marked on the line. Strips meant to be compared share a `scaleMargin`.
 */
export default function ResultsStrip({ games, team = null, isMini = false, scaleMargin = null }) {
  const [hoveredId, setHoveredId] = useState(null);
  const largest = scaleMargin ?? getLargestMargin(games);
  const hoveredIndex = games.findIndex((game) => game.id === hoveredId);
  const hovered = games[hoveredIndex];

  return (
    <div
      className={`resultsStrip${isMini ? ' isMini' : ''}`}
      onPointerLeave={() => setHoveredId(null)}
    >
      {games.map((game) => {
        const isPlayed = game.margin !== null;
        const text = isPlayed
          ? `${describeGame(game)}, ${game.result} ${game.teamScore}-${game.oppScore}`
          : `${describeGame(game)}, ${game.status}`;
        return (
          <Link
            key={game.id}
            href={getGamePath(game.id, { team })}
            className={`resultsStripGame is${game.result || 'Next'}`}
            aria-label={text}
            title={isMini ? text : undefined}
            onPointerEnter={() => setHoveredId(game.id)}
          >
            <i
              style={
                isPlayed ? { height: `${(Math.abs(game.margin) / largest) * 50}%` } : undefined
              }
            />
          </Link>
        );
      })}
      {hovered && !isMini && (
        <div
          className={`resultsStripTip${hoveredIndex > games.length / 2 ? ' isEnd' : ''}`}
          style={{ '--at': `${((hoveredIndex + 0.5) / games.length) * 100}%` }}
        >
          <strong>{describeGame(hovered)}</strong>{' '}
          {hovered.margin === null
            ? hovered.status
            : `${hovered.result} ${hovered.teamScore}-${hovered.oppScore} (${formatSigned(hovered.margin)})`}
        </div>
      )}
    </div>
  );
}
