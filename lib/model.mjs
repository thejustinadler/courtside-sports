import {sanitizeAppAreas} from './app-areas.mjs';
import {tvPlaylistDefaults,sanitizeTVPlaylist} from './tv-playlist.mjs';
import {sanitizeFavorites} from './favorites.mjs';
import {manualIds,MAX_PICKS} from './rotation.mjs';
import {validScheduleDate} from './schedule.mjs';
const LEGACY_LEAGUES = ['NFL', 'NHL', 'NCAAF', 'UFC'];
export const LEAGUES = [...LEGACY_LEAGUES,'NBA','NCAAB','BOXING'];
export const defaults = { bottomPanel:'leaderboards', autoRemoveFinished:false, gamesPaused:null, gameScroll:null, statsCards:null, standbyArenaMode:'match', allNflTouchdownAlerts:false, marchMadness:false, tvPlaylist:tvPlaylistDefaults, nflDelaySeconds:10, nhlDelaySeconds:10, ncaafDelaySeconds:10, nbaDelaySeconds:10, ncaabDelaySeconds:10, ufcDelaySeconds:0, mode: 'manual', selectedId: '', selectedIds: [], favorites: [], leagues: LEGACY_LEAGUES, liveLeagues: LEGACY_LEAGUES, upcomingLeagues: ['NFL', 'NHL', 'UFC'], showUpcomingGames: true, rotation: false, rotateSeconds: 30, priorities: {}, showStats: true, showPlays: true, showCelebrations: true, date: '', displayView: 'game', lookaheadDays: 7, timeZone: 'UTC', upcomingFavoritesOnly: false, schedulePageSeconds: 20 };
export function sanitizeConfig(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Settings must be an object.');
  const allowed = new Set(Object.keys(defaults));
  if (Object.keys(value).some(k => !allowed.has(k))) throw new Error('Unknown setting.');
  const c = { ...defaults, ...value };
  if(!['leaderboards','fantasy'].includes(c.bottomPanel))throw new Error('Invalid bottom panel.');
  c.tvPlaylist=sanitizeTVPlaylist(c.tvPlaylist);
  if(!['match','hockey','football','basketball','rotate'].includes(c.standbyArenaMode))throw new Error('Choose Match the featured game, Hockey rink, Football field, Basketball court or Rotate for standby.');
  if(typeof c.date!=='string'||(c.date!==''&&!/^\d{4}-\d{2}-\d{2}$/.test(c.date)))throw new Error('Choose a valid date, or leave it empty.');
  if(!['game','upcoming'].includes(c.displayView))throw new Error('Choose Game or Upcoming for the TV.');
  if(![3,7,14].includes(c.lookaheadDays))throw new Error('Choose a 3, 7 or 14 day schedule.');
  if(!Number.isInteger(c.schedulePageSeconds)||c.schedulePageSeconds<10||c.schedulePageSeconds>120)throw new Error('Schedule pages must rotate every 10–120 seconds.');
  if(typeof c.timeZone!=='string'||c.timeZone.length>80)throw new Error('Invalid display time zone.');
  if(c.timeZone==='local')c.timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
  if(c.timeZone!=='local'){try{new Intl.DateTimeFormat('en',{timeZone:c.timeZone}).format(new Date());}catch{throw new Error('Choose a valid display time zone.');}}
  if(c.date){const d=new Date(c.date+'T12:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==c.date)throw new Error('Choose a real calendar date.');}
  if (!['auto','manual','redzone','favorites'].includes(c.mode)) throw new Error('Choose My selected games or NFL Red Zone.');
  if (!Array.isArray(c.leagues) || !c.leagues.length || c.leagues.some(x => !LEAGUES.includes(x))) throw new Error('Choose at least one supported league.');
  for(const key of ['nflDelaySeconds','nhlDelaySeconds','ncaafDelaySeconds','nbaDelaySeconds','ncaabDelaySeconds','ufcDelaySeconds'])if(!Number.isInteger(c[key])||c[key]<0||c[key]>120)throw new Error('Live display delays must be whole seconds from 0 to 120.');
  if (!Array.isArray(c.upcomingLeagues) || c.upcomingLeagues.some(x => !LEAGUES.includes(x))) throw new Error('Choose supported sports for Upcoming Games.');
  c.upcomingLeagues = [...new Set(c.upcomingLeagues)];
  // Older saved configs inherit the user's existing live-row sports once.
  if (!Object.hasOwn(value,'liveLeagues')) c.liveLeagues=c.leagues;
  if (!Array.isArray(c.liveLeagues) || c.liveLeagues.some(x => !LEAGUES.includes(x))) throw new Error('Choose supported sports for Live Now.');
  c.liveLeagues = [...new Set(c.liveLeagues)];
  c.favorites = sanitizeFavorites(c.favorites);
  c.leagues = [...new Set(c.leagues)];
  if (typeof c.selectedId !== 'string' || c.selectedId.length > 100) throw new Error('Invalid game.');
  if(!Array.isArray(c.selectedIds)||c.selectedIds.length>MAX_PICKS||c.selectedIds.some(id=>typeof id!=='string'||!id||id.length>100))throw new Error('Choose up to 32 games or cards.');
  c.selectedIds=manualIds(c);c.selectedId=c.selectedIds[0]||'';
  for (const key of ['autoRemoveFinished','showUpcomingGames','rotation','showStats','showPlays','showCelebrations','allNflTouchdownAlerts','marchMadness','upcomingFavoritesOnly']) if (typeof c[key] !== 'boolean') throw new Error('Invalid toggle.');
  if (!Number.isInteger(c.rotateSeconds) || c.rotateSeconds < 15 || c.rotateSeconds > 120) throw new Error('Rotation must be 15–120 seconds.');
  if (!c.priorities || typeof c.priorities !== 'object' || Array.isArray(c.priorities) || Object.keys(c.priorities).length > 100) throw new Error('Invalid or too many saved priorities. Clear old game priorities and save again.');
  for (const [id,n] of Object.entries(c.priorities)) if (id.length > 100 || !Number.isInteger(n) || n<0 || n>3) throw new Error('Invalid priority.');
  // Retired auto and Favorites modes migrate to manual without changing saved picks.
  Object.assign(c,{date:'',mode:c.mode==='redzone'?'redzone':'manual',displayView:'game',rotation:c.selectedIds.length>1,lookaheadDays:7,upcomingFavoritesOnly:false});
  Object.assign(c,sanitizeAppAreas(value,c));
  return c;
}
export function rankGames(games, config) {
  const weight = g => (config.priorities[g.id] || 0) * 100 + (g.status === 'inprogress' ? 20 : g.status === 'scheduled' ? 10 : 0);
  return games.filter(g=>config.leagues.includes(g.league)).slice().sort((a,b)=>weight(b)-weight(a) || a.id.localeCompare(b.id));
}
export function selectGame(games, config) {
  // Selection belongs to the user, independently of rankings or enabled feeds.
  return games.find(game => game.id === config.selectedId || (game.featuredForCard && game.featuredForCard === config.selectedId)) || null;
}
export function normalizeEvent(e, league) {
  const score = v => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
  const home = e.strHomeTeam || (e.strEvent || 'Event');
  const away = e.strAwayTeam || '';
  const code = name => name.split(/\s+/).map(x=>x[0]).join('').slice(0,4).toUpperCase();
  const hs=score(e.intHomeScore), as=score(e.intAwayScore);
  const sourceDate=validScheduleDate(e.dateEvent)?e.dateEvent:null;
  const validTime=typeof e.strTime==='string'&&/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(e.strTime);
  const stamp=typeof e.strTimestamp==='string'&&/T\d{2}:\d{2}/.test(e.strTimestamp)?e.strTimestamp:null;
  const zonedStamp=stamp?(/Z$|[+-]\d{2}:?\d{2}$/.test(stamp)?stamp:stamp+'Z'):null;
  const startsAt=zonedStamp&&Number.isFinite(Date.parse(zonedStamp))?zonedStamp:sourceDate&&validTime?`${sourceDate}T${e.strTime}Z`:null;
  return {
    id: `tsdb-${e.idEvent}`, league, title: e.strEvent || `${away} at ${home}`,
    status: /^(finished|match finished|ft|aet)$/i.test(e.strStatus || '') ? 'final' : 'scheduled',
    statusLabel: e.strStatus || (hs !== null || as !== null ? 'Reported result' : 'Scheduled'),
    startsAt, sourceDate, timeTbd: !startsAt, scheduleStatus: e.strStatus || '',
    venue: e.strVenue || 'Venue not supplied', clock: null, period: null,
    teams: [{name: away || 'Opponent not supplied',code: code(away) || 'TBD',score:as,color:'#97a7b8'}, {name:home,code:code(home),score:hs,color:'#b4ed55'}],
    broadcasts: [], stats: [], plays: [], provider:'TheSportsDB', sample:false
  };
}
