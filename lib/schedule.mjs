import {isFavorite} from './favorites.mjs';
export {isFavorite} from './favorites.mjs';
// Pure calendar helpers shared by the server and browser. No provider requests.
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
// Intl formatter construction is expensive on TV browsers. Reuse bounded,
// immutable formatters while recalculating the actual date on every call.
const dateFormatters=new Map(),startFormatters=new Map(),scrollDateFormatters=new Map(),scrollTimeFormatters=new Map();
function cachedFormatter(cache,timeZone,options){
  if(!cache.has(timeZone)){const formatter=new Intl.DateTimeFormat('en-US',{timeZone,...options});if(cache.size>=16)cache.delete(cache.keys().next().value);cache.set(timeZone,formatter);}
  return cache.get(timeZone);
}
const dateFormatter=timeZone=>cachedFormatter(dateFormatters,timeZone,{year:'numeric',month:'2-digit',day:'2-digit'});
export function validScheduleDate(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function zone(config = {}) {
  const value = !config.timeZone || config.timeZone === 'local'
    ? Intl.DateTimeFormat().resolvedOptions().timeZone : config.timeZone;
  // Invalid zones should fail explicitly, rather than silently changing a schedule.
  dateFormatter(value).format(0);
  return value;
}
function localDate(millis, timeZone) {
  const parts = dateFormatter(timeZone).formatToParts(millis);
  const get = name => parts.find(p => p.type === name).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function scheduleWindow(config = {}, nowMillis = Date.now()) {
  const timeZone = zone(config);
  if (config.date && !validScheduleDate(config.date)) throw new RangeError('Choose a valid schedule date.');
  const startDate = config.date || localDate(nowMillis, timeZone);
  const count = config.lookaheadDays ?? 7;
  if (![3, 5, 7, 14].includes(count)) throw new RangeError('Choose 3, 5, 7, or 14 days.');
  const start = new Date(`${startDate}T12:00:00Z`);
  // Increment UTC calendar days, not local elapsed hours: windows span DST safely.
  const days = Array.from({length: count}, (_, i) => {
    const day = new Date(start);
    day.setUTCDate(start.getUTCDate() + i);
    return day.toISOString().slice(0, 10);
  });
  return {startDate, endDate: days.at(-1), days, timeZone};
}
export const UPCOMING_DAYS=Object.freeze({NFL:5,NHL:3,UFC:7,NCAAF:3,NBA:3,NCAAB:3,BOXING:7});
export const UPCOMING_TIME_ZONE='America/Toronto';
export function upcomingWindow(league,now=Date.now()){return scheduleWindow({timeZone:UPCOMING_TIME_ZONE,lookaheadDays:UPCOMING_DAYS[league]||3},now);}
export function mergeScheduleWindows(a,b){const days=[...new Set([...a.days,...b.days])].sort();return {...a,days,startDate:days[0],endDate:days.at(-1)};}
// The source billing list is normalized into expected fight order. Never use
// numeric competition IDs as a substitute for the sequence of an event.
export function compareUfcBouts(a,b,{preview=false}={}){
  const field=preview?'ufcPreviewOrder':'ufcBoutOrder';
  const av=a?.[field],bv=b?.[field];
  if(Number.isSafeInteger(av)&&Number.isSafeInteger(bv)&&av>=0&&bv>=0)return av-bv;
  const ai=a?.ufcSourceOrder,bi=b?.ufcSourceOrder;
  if(Number.isSafeInteger(ai)&&Number.isSafeInteger(bi)&&ai>=0&&bi>=0)return (preview?-1:1)*(ai-bi);
  return 0;
}
function startValue(game) { return game.league === 'UFC' ? game.cardStartsAt || game.startsAt : game.startsAt; }
function knownTime(game) {
  const value = startValue(game);
  if (game.timeTbd || game.timeValid === false || typeof value !== 'string') return null;
  // Date-only or unzoned timestamps cannot identify a reliable local start time.
  if (!/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}
export function scheduleDate(game, config = {}) {
  const time = knownTime(game);
  if (time !== null) return localDate(time, zone(config));
  // Unknown time dates remain source calendar dates. Do not shift an invented midnight.
  for (const value of [game.sourceDate, game.startDate, game.date, startValue(game)?.slice(0, 10)]) {
    if (validScheduleDate(value)) return value;
  }
  return null;
}
function identity(game) {
  const id = ['UFC','BOXING'].includes(game.league) ? game.competitionId || game.id || game.eventId : game.eventId || game.competitionId || game.id;
  return `${game.league}:${id || `${game.title}:${startValue(game) || game.sourceDate || ''}`}`;
}
export function upcomingGames(games, config = {}, nowMillis = Date.now()) {
  const window = scheduleWindow(config, nowMillis);
  const candidates = new Map();
  for (const game of games || []) {
    if (config.leagues && !config.leagues.includes(game.league)) continue;
    if (game.status !== 'scheduled') continue;
    if (/cancel|postpon|suspend|abandon/i.test(`${game.scheduleStatus || ''} ${game.statusLabel || ''}`)) continue;
    if (config.upcomingFavoritesOnly && !isFavorite(game, config)) continue;
    const date = scheduleDate(game, config);
    if (!date || date < window.startDate || date > window.endDate) continue;
    const key = identity(game), previous = candidates.get(key);
    // Prefer a dated time over a duplicate TBD record; otherwise retain source order.
    if (!previous || (knownTime(previous) === null && knownTime(game) !== null)) candidates.set(key, game);
  }
  return [...candidates.values()].sort((a, b) => {
    const byDate = scheduleDate(a, config).localeCompare(scheduleDate(b, config));
    if (byDate) return byDate;
    const at = knownTime(a) ?? Infinity, bt = knownTime(b) ?? Infinity;
    return (at === bt ? 0 : at < bt ? -1 : 1) || (a.league==='UFC'&&b.league==='UFC'&&a.eventId===b.eventId?compareUfcBouts(a,b):0) || identity(a).localeCompare(identity(b));
  });
}
export function formatStart(game, config = {}) {
  const timeZone = zone(config), time = knownTime(game);
  const prefix = game.league === 'UFC' ? 'Card/segment start · ' : '';
  if (time === null) {
    const date = scheduleDate(game, config);
    return `${prefix}${date ? `${date} · ` : ''}Time TBD${date ? ' (source date)' : ''}`;
  }
  return prefix + cachedFormatter(startFormatters,timeZone,{
    weekday:'short', month:'short', day:'numeric', hour:'numeric', minute:'2-digit', timeZoneName:'short'
  }).format(time);
}
export function scheduleGroups(games, config = {}, nowMillis = Date.now()) {
  const groups = new Map();
  for (const game of upcomingGames(games, config, nowMillis)) {
    const date = scheduleDate(game, config);
    if (!groups.has(date)) groups.set(date, []);
    groups.get(date).push(game);
  }
  return [...groups].map(([date, games]) => ({date, games}));
}

// Card rows preserve all qualifying bouts, including distinct competition IDs.
// Favorites filtering happens before grouping, so no unfavorited bouts sneak in.
export function scheduleCards(games, config = {}, nowMillis = Date.now()) {
  const rows = [], cards = new Map();
  for (const game of upcomingGames(games, config, nowMillis)) {
    if (!['UFC','BOXING'].includes(game.league)) { rows.push({...game, games:[game]}); continue; }
    const key = (game.league==='BOXING'?'boxing:':'')+(game.eventId || (game.cardTitle ? `${game.cardTitle}:${scheduleDate(game, config)}` : game.id));
    if (!cards.has(key)) {
      const row = {...game, id:`card-${key}`, title:game.cardTitle || game.title, games:[game]};
      cards.set(key, row);
      rows.push(row);
    } else {
      const row = cards.get(key);
      row.games.push(game);
      const time = knownTime(game), prior = knownTime(row);
      if (time !== null && (prior === null || time < prior)) {
        for (const field of ['startsAt','cardStartsAt','timeTbd','timeValid','sourceDate','startDate','date']) row[field] = game[field];
      }
      row.sample = row.games.every(bout => bout.sample === true);
    }
  }
  for(const row of rows)if(row.league==='BOXING')row.games.sort((a,b)=>a.boxingBilling-b.boxingBilling);
  return rows.sort((a, b) => {
    const byDate = scheduleDate(a, config).localeCompare(scheduleDate(b, config));
    const at = knownTime(a) ?? Infinity, bt = knownTime(b) ?? Infinity;
    return byDate || (at === bt ? 0 : at < bt ? -1 : 1) || String(a.id).localeCompare(String(b.id));
  });
}

// Fixed TV windows are independent of picker dates, favorites, and saved
// settings. Calendar dates include today and remain correct across DST.
export function upcomingScrollGames(games,leagues,now=Date.now()){
  const windows=new Map(leagues.filter(league=>Object.hasOwn(UPCOMING_DAYS,league)).map(league=>[league,upcomingWindow(league,now)]));
  const eligible=(games||[]).filter(game=>{
    if(!windows.has(game.league)||game.selectedSnapshot)return false;
    const window=windows.get(game.league),date=scheduleDate(game,{timeZone:UPCOMING_TIME_ZONE});
    return date&&date>=window.startDate&&date<=window.endDate;
  });
  return scheduleCards(eligible,{date:'',timeZone:UPCOMING_TIME_ZONE,lookaheadDays:7,leagues,upcomingFavoritesOnly:false},now).flatMap(row=>
    row.league==='UFC'?[...row.games].sort((a,b)=>compareUfcBouts(a,b)).map(game=>({...game,upcomingCard:{id:row.id,title:row.cardTitle||'UFC fight card',boutCount:row.games.length}})):row.games);
}
export function orderLiveUfcGames(games){
  const rows=[],cards=new Map();
  for(const game of games){if(game.league!=='UFC'||!game.eventId){rows.push(game);continue;}if(!cards.has(game.eventId)){const group=[];cards.set(game.eventId,group);rows.push(group);}cards.get(game.eventId).push(game);}
  return rows.flatMap(row=>Array.isArray(row)?[...row].sort((a,b)=>compareUfcBouts(a,b)):row);
}
// UFC offers segment starts, not individual-fight appointments. The event
// start remains useful for date filtering but must not masquerade as a segment.
export function formatUfcSegmentStart(game,config={}){
  const label=game?.ufcSegmentLabel||'Segment';
  const value=game?.segmentStartsAt;
  const valid=typeof value==='string'&&/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)&&Number.isFinite(Date.parse(value))&&!game.timeTbd&&game.timeValid!==false;
  return valid?`${label} start · ${formatStart({...game,league:'',startsAt:value,cardStartsAt:null},config)}`:`${label} start · Time TBD`;
}


// Keep the TV card's clock compact without changing the absolute source time.
// Fight cards use the segment time, never the card start as a bout appointment.
export function formatScrollStart(game, config = {}, localDay = localDate(Date.now(),zone(config))) {
  const fight=game.league==='UFC';
  const timed=fight?{...game,league:'',startsAt:game.segmentStartsAt}:game;
  const full=fight?formatUfcSegmentStart(game,config):formatStart(game,config);
  const context=fight?`${game.ufcSegmentLabel||'Segment'} start`:'';
  const time=knownTime(timed),timeZone=zone(config);
  if(time===null){
    const date=fight?null:scheduleDate(game,config);
    return {full,context,compact:date?`${date===localDay?'Today':date.slice(5).replace('-','/')} · Time TBD`:'Time TBD'};
  }
  const date=localDate(time,timeZone)===localDay?'Today':cachedFormatter(scrollDateFormatters,timeZone,{month:'short',day:'numeric'}).format(time);
  const clock=cachedFormatter(scrollTimeFormatters,timeZone,{hour:'numeric',minute:'2-digit'}).format(time);
  return {full,context,compact:`${date} · ${clock}`};
}
