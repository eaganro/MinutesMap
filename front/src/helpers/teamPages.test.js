import { describe, expect, it } from 'vitest';
import { getPlayerPageUrl, getTeamPageUrl } from './teamPages';

describe('getTeamPageUrl', () => {
  it('links a tricode to its team page', () => {
    expect(getTeamPageUrl('PHI')).toBe('https://teams.minutesmap.com/teams/PHI');
    expect(getTeamPageUrl(' phi ')).toBe('https://teams.minutesmap.com/teams/PHI');
  });

  it('has no link without a tricode', () => {
    expect(getTeamPageUrl(undefined)).toBeNull();
    expect(getTeamPageUrl('')).toBeNull();
    expect(getTeamPageUrl('Philadelphia')).toBeNull();
  });
});

describe('getPlayerPageUrl', () => {
  it('links a person id with a name slug', () => {
    expect(getPlayerPageUrl(1630178, 'Tyrese Maxey')).toBe(
      'https://teams.minutesmap.com/players/1630178-tyrese-maxey',
    );
    expect(getPlayerPageUrl('203999', 'Nikola Jokić')).toBe(
      'https://teams.minutesmap.com/players/203999-nikola-jokic',
    );
    expect(getPlayerPageUrl(1642889, 'Labaron Philon Jr.')).toBe(
      'https://teams.minutesmap.com/players/1642889-labaron-philon-jr',
    );
  });

  it('links the id alone without a name', () => {
    expect(getPlayerPageUrl(1630178)).toBe('https://teams.minutesmap.com/players/1630178');
  });

  it('has no link without an id', () => {
    expect(getPlayerPageUrl(null, 'Tyrese Maxey')).toBeNull();
    expect(getPlayerPageUrl(0, 'Tyrese Maxey')).toBeNull();
  });
});
