import { describe, expect, it } from 'vitest';
import { getGamePath, getPlayerPath, getTeamPath, parseRoute } from './routes';

describe('parseRoute', () => {
  it('leaves game, date and unknown paths to the game page', () => {
    for (const path of [
      '/',
      '/2026-12-17-dal-phi',
      '/2026-12-17',
      '/2026-12-17/2026-12-17-dal-phi',
      '/x',
    ]) {
      expect(parseRoute(path)).toEqual({ name: 'game' });
    }
  });

  it('reads team, player and day pages', () => {
    expect(parseRoute('/teams')).toEqual({ name: 'teams', season: null });
    expect(parseRoute('/teams/2025-26')).toEqual({ name: 'teams', season: '2025-26' });
    expect(parseRoute('/teams/phi/')).toEqual({ name: 'team', team: 'PHI', season: null });
    expect(parseRoute('/teams/PHI/2025-26')).toEqual({
      name: 'team',
      team: 'PHI',
      season: '2025-26',
    });
    expect(parseRoute('/players')).toEqual({ name: 'players', season: null });
    expect(parseRoute('/players/1630178-tyrese-maxey/2025-26')).toEqual({
      name: 'player',
      playerId: 1630178,
      season: '2025-26',
    });
    expect(parseRoute('/days')).toEqual({ name: 'day', date: null });
    expect(parseRoute('/days/2026-12-20')).toEqual({ name: 'day', date: '2026-12-20' });
  });

  it('knows a wrong address inside those sections', () => {
    for (const path of [
      '/teams/XYZ',
      '/teams/PHI/2025-27',
      '/teams/2025-26/PHI',
      '/players/maxey',
      '/players/0',
      '/days/today',
      '/teams/PHI/2025-26/more',
    ]) {
      expect(parseRoute(path)).toEqual({ name: 'not-found' });
    }
  });
});

describe('paths', () => {
  it('links teams by tricode', () => {
    expect(getTeamPath(' phi ')).toBe('/teams/PHI');
    expect(getTeamPath('PHI', '2025-26')).toBe('/teams/PHI/2025-26');
    expect(getTeamPath('')).toBeNull();
    expect(getTeamPath('Philadelphia')).toBeNull();
  });

  it('links players by person id, with a name slug', () => {
    expect(getPlayerPath('203999', 'Nikola Jokić')).toBe('/players/203999-nikola-jokic');
    expect(getPlayerPath(1642889, 'Labaron Philon Jr.', '2025-26')).toBe(
      '/players/1642889-labaron-philon-jr/2025-26',
    );
    expect(getPlayerPath(1630178)).toBe('/players/1630178');
    expect(getPlayerPath(null, 'Tyrese Maxey')).toBeNull();
    expect(getPlayerPath(0, 'Tyrese Maxey')).toBeNull();
  });

  it('opens a game on a player or a team', () => {
    expect(getGamePath('2026-12-17-dal-phi')).toBe('/2026-12-17-dal-phi');
    expect(getGamePath('2026-12-17-dal-phi', { team: 'PHI' })).toBe('/2026-12-17-dal-phi?team=PHI');
    expect(getGamePath('2026-12-17-dal-phi', { playerName: 'Tyrese Maxey' })).toBe(
      '/2026-12-17-dal-phi?player=Tyrese+Maxey&focus=Tyrese+Maxey',
    );
  });
});
