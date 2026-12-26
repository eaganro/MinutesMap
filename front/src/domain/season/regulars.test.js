import { expect, it } from 'vitest';
import { ADVANCED_MINUTES, getRegulars } from './regulars';

const player = (id, games, minutes) => ({ id, games, total: { seconds: games * minutes * 60 } });
const ids = (players) => players.map(({ id }) => id);

it('keeps players with enough games and minutes, and asks for more minutes when told to', () => {
  const players = [
    player('starter', 40, 34),
    player('bench', 40, 12),
    player('deep bench', 40, 9),
    player('injured', 9, 34),
  ];
  expect(ids(getRegulars(players))).toEqual(['starter', 'bench']);
  expect(ids(getRegulars(players, ADVANCED_MINUTES))).toEqual(['starter']);
});
