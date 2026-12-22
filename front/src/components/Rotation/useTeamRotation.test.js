import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadFinishedGame } from '../../data/seasonData';
import { useTeamRotation } from './useTeamRotation';

vi.mock('../../data/seasonData', () => ({ loadFinishedGame: vi.fn() }));

const box = { min: '12:00', seconds: 720, pts: 10 };
const withStints = {
  gameId: 'new',
  players: [{ playerId: 1, name: 'Tyrese Maxey', box, stints: [0, 720] }],
};
const withoutStints = { gameId: 'old', players: [{ playerId: 1, name: 'Tyrese Maxey', box }] };
const oldGame = {
  box: {
    teams: {
      home: { abbr: 'PHI', players: [{ id: 1, first: 'Tyrese', last: 'Maxey', stats: box }] },
    },
  },
  flow: {
    segments: { home: { 'Tyrese Maxey': [{ quarter: 1, start: '1200.00', end: '0000.00' }] } },
  },
};

beforeEach(() => loadFinishedGame.mockReset().mockResolvedValue(oldGame));
afterEach(cleanup);

async function load(ids, games) {
  const { result } = renderHook(() => useTeamRotation('PHI', ids, async () => ({ games })));
  await waitFor(() => expect(result.current.status).toBe('success'));
  return result.current.data;
}

describe('useTeamRotation', () => {
  it('needs no game files when the season file has the stints', async () => {
    const rotation = await load(['new'], [withStints]);
    expect(rotation.games).toBe(1);
    expect(loadFinishedGame).not.toHaveBeenCalled();
  });

  it('loads only the games whose rows have none, or that have no row yet', async () => {
    const rotation = await load(['old', 'new', 'justEnded'], [withStints, withoutStints]);
    expect(rotation.games).toBe(3);
    expect(rotation.players[0].steps[0]).toEqual({ at: 0, count: 3 });
    expect(loadFinishedGame.mock.calls.map(([id]) => id)).toEqual(['old', 'justEnded']);
  });
});
