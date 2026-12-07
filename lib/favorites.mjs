// A favorite is either an unchanged legacy token or a league-qualified team.
// This module is shared by the controller, schedule and ranking code.
export const TEAM_LEAGUES = ['NFL', 'NHL', 'NCAAF','NBA','NCAAB'];
export const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
export function favoriteKey(value) {
  return typeof value === 'string' ? `legacy:${value.trim().toUpperCase()}` : `${value.provider}:${value.league}:${value.id}`;
}
export function sanitizeFavorites(values) {
  if (!Array.isArray(values) || values.length > 100) throw new Error('Choose up to 100 favorite teams.');
  const result = new Map();
  for (const value of values) {
    let favorite;
    if (typeof value === 'string') {
      if (value.length > 70) throw new Error('Invalid legacy favorite.');
      // Keep the existing broad behavior, without guessing a league or identity.
      favorite = value.trim().toUpperCase();
      if (!favorite) continue;
    } else {
      if (!value || Array.isArray(value) || typeof value !== 'object' ||
          Object.keys(value).some(k => !['provider','league','id','name','code'].includes(k)) ||
          value.provider !== 'espn' || !TEAM_LEAGUES.includes(value.league) ||
          typeof value.id !== 'string' || !/^\d{1,12}$/.test(value.id) ||
          typeof value.name !== 'string' || !value.name.trim() || value.name.length > 100 ||
          typeof value.code !== 'string' || !value.code.trim() || value.code.length > 16) throw new Error('Invalid favorite team.');
      favorite = {provider:'espn',league:value.league,id:value.id,name:value.name.trim(),code:value.code.trim().toUpperCase()};
    }
    const key = favoriteKey(favorite);
    if (!result.has(key)) result.set(key, favorite);
  }
  return [...result.values()];
}
export function asFavorite(team) {
  return {provider:team.provider,league:team.league,id:team.id,name:team.name,code:team.code};
}
export function isFavorite(game, config = {}) {
  return (config.favorites || []).some(favorite => (game.teams || []).some(team => {
    if (typeof favorite === 'string') return [team.name, team.code].some(value => value && String(value).trim().toUpperCase() === favorite.trim().toUpperCase());
    if (!favorite || favorite.league !== game.league || favorite.provider !== 'espn') return false;
    // An ESPN ID always wins. Never reinterpret another ESPN team by its name/code.
    if (fold(game.provider) === 'ESPN') return team.id != null && String(team.id) === favorite.id;
    // Fixtures use abbreviated display names. Only fixtures may fall back to code.
    if (game.sample === true) return fold(team.code) === fold(favorite.code);
    // TheSportsDB IDs belong to a different namespace; compare full name, scoped to league.
    return fold(game.provider) === 'THESPORTSDB' && fold(team.name) === fold(favorite.name);
  }));
}
export function searchTeams(teams, query, limit = 40) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return teams.filter(team => words.every(word => fold([team.name, team.code, team.location, team.nickname, team.league].join(' ')).includes(word)))
    .sort((a,b) => Number(fold(b.code) === fold(query)) - Number(fold(a.code) === fold(query)) || a.name.localeCompare(b.name) || a.league.localeCompare(b.league)).slice(0,limit);
}

// Upcoming fallback can load a favorite even when its picker league is hidden.
export function favoriteLeagues(config={}) {
  return [...new Set((config.favorites||[]).flatMap(value=>typeof value==='string'?TEAM_LEAGUES:TEAM_LEAGUES.includes(value?.league)?[value.league]:[]))];
}
