import { describe, expect, it } from 'vitest';
import { findPlayerKey, isPlayerNamed, withFullNames } from './playerKeys';

const player = (first, last, min = '20:00') => ({ first, last, stats: { min } });
const yang = player('Yang', 'Hansen');

describe('playerKeys', () => {
  it('finds a player by full name, initial and last name, or last name alone', () => {
    expect(findPlayerKey({ 'Yang Hansen': [], 'Y. Hansen': [] }, yang)).toBe('Yang Hansen');
    expect(findPlayerKey({ 'Y. Hansen': [], Hansen: [] }, yang)).toBe('Y. Hansen');
    expect(findPlayerKey({ 'D. Avdija': [], Hansen: [] }, yang)).toBe('Hansen');
    expect(findPlayerKey({ 'A. Hansen': [] }, yang)).toBeNull();
    expect(findPlayerKey({ '': [] }, {})).toBeNull();
    const yanic = player('Yanic Konan', 'Niederhäuser');
    expect(findPlayerKey({ 'Y. Niederhäuser': [] }, yanic)).toBe('Y. Niederhäuser');
  });

  it('gives a game saved with short names full ones, in the same order', () => {
    const flow = {
      v: 2,
      players: { away: { 'A. Edwards': [1] }, home: { 'D. Avdija': [2], Hansen: [3] } },
      segments: { away: { 'A. Edwards': [4] }, home: { Hansen: [5], 'D. Avdija': [6] } },
    };
    const box = {
      teams: {
        away: { players: [player('Anthony', 'Edwards')] },
        home: { players: [yang, player('Deni', 'Avdija')] },
      },
    };
    const next = withFullNames(flow, box);
    expect(next.players.away).toEqual({ 'Anthony Edwards': [1] });
    expect(Object.keys(next.players.home)).toEqual(['Deni Avdija', 'Yang Hansen']);
    expect(next.segments.home).toEqual({ 'Yang Hansen': [5], 'Deni Avdija': [6] });
    expect(withFullNames(next, box)).toBe(next);
  });

  it('takes a short name two teammates share as the one who played', () => {
    const flow = { players: { away: { 'J. Williams': [1] } }, segments: {} };
    const read = (...players) =>
      Object.keys(withFullNames(flow, { teams: { away: { players } } }).players.away);
    const jalen = player('Jalen', 'Williams');
    expect(read(player('Jaylin', 'Williams', '00:00'), jalen)).toEqual(['Jalen Williams']);
    expect(read(player('Jaylin', 'Williams'), jalen)).toEqual(['J. Williams']);
  });

  it('leaves data it cannot match alone', () => {
    expect(withFullNames(null, {})).toBeNull();
    const flow = { players: { away: { 'J. Bickerstaff': [] } } };
    expect(withFullNames(flow, { teams: { away: { players: [yang] } } })).toBe(flow);
  });

  it('understands links that have either form of a name', () => {
    expect(isPlayerNamed('Anthony Edwards', 'anthony edwards')).toBe(true);
    expect(isPlayerNamed('Anthony Edwards', 'A. Edwards')).toBe(true);
    expect(isPlayerNamed('Anthony Edwards', 'Edwards')).toBe(false);
  });
});
