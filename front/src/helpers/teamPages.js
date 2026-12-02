// Each team's page on the teams site: its season, players and games.
export const TEAMS_SITE_URL = 'https://teams.minutesmap.com';

export const getTeamPageUrl = (abbr) => {
  const code = (abbr || '').toString().trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? `${TEAMS_SITE_URL}/teams/${code}` : null;
};

// "Nikola Jokić" → "nikola-jokic", as the teams site writes it.
const slugify = (name) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// A player's page on the teams site, from their NBA person id.
export const getPlayerPageUrl = (id, name = '') => {
  const personId = Number(id);
  if (!Number.isInteger(personId) || personId <= 0) return null;
  const slug = slugify(String(name || ''));
  return `${TEAMS_SITE_URL}/players/${personId}${slug ? `-${slug}` : ''}`;
};
