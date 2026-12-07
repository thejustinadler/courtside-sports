import {ODDS_MAX_AGE_MS,normalizeTeamOdds} from './odds.mjs';
export const LIVE_TEAM_LEAGUES=Object.freeze(['NFL','NHL','NCAAF']);
const MAX_AGE=48*3600000,MAX_ROWS=512;
const time=v=>typeof v==='string'&&/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(v)?Date.parse(v):NaN;
const slot=g=>LIVE_TEAM_LEAGUES.includes(g?.league)&&/^\d+$/.test(g?.eventId||'')&&/^\d+$/.test(g?.competitionId||'')?`${g.league}:${g.eventId}:${g.competitionId}`:null;
export function teamGameIdentity(g){
 const key=slot(g),ids=Array.isArray(g?.teams)?g.teams.map(t=>t?.id):[];
 return key&&g.eventId===g.competitionId&&g.id===`espn-${g.league}-${g.competitionId}`&&ids.length===2&&ids.every(x=>typeof x==='string'&&/^\d+$/.test(x))&&new Set(ids).size===2?`${key}:${ids.slice().sort().join(':')}`:null;
}
const disrupted=g=>/cancel|postpon|suspend|abandon|delay/i.test(`${g?.scheduleStatus||''} ${g?.statusLabel||''}`);
// Reject an explicitly live market before the existing adapter discards source
// flags. The source's own bookmaker label and complete pair remain authoritative.
const inPlay=o=>o&&typeof o==='object'&&(['live','isLive','inPlay','isInPlay','isInGame'].some(k=>o[k]===true)||/\b(?:live|in.?play|in.?game)\b/i.test([o.type,o.marketType,o.period,o.status?.name,typeof o.status==='string'?o.status:''].filter(x=>typeof x==='string').join(' ')));
export function teamPreGameQuote(competition,game,options){
 if(!LIVE_TEAM_LEAGUES.includes(game?.league)||inPlay(competition))return null;
 const odds=(Array.isArray(competition?.odds)?competition.odds:[]).filter(o=>o&&typeof o==='object'&&![o,o.moneyline,o.moneyline?.home,o.moneyline?.away,o.moneyline?.home?.close,o.moneyline?.away?.close,o.homeTeamOdds,o.awayTeamOdds,o.homeTeamOdds?.current,o.awayTeamOdds?.current].some(inPlay));
 return normalizeTeamOdds({...competition,odds},game,options);
}
function pair(odds,g){
 const ids=g.teams.map(t=>t.id);
 return odds?.market==='moneyline'&&odds.format==='american'&&odds.source==='ESPN'&&typeof odds.provider?.name==='string'&&odds.provider.name.trim().length>0&&odds.provider.name.length<=80&&Array.isArray(odds.outcomes)&&odds.outcomes.length===2&&ids.every(id=>odds.outcomes.filter(o=>o?.competitorId===id&&Number.isSafeInteger(o.price)&&Math.abs(o.price)>=100&&o.display===(o.price>0?`+${o.price}`:String(o.price))).length===1);
}
function validReceipt(r,g,now){
 const identity=teamGameIdentity(g),start=time(g?.startsAt),checked=time(r?.odds?.checkedAt),confirmed=time(r?.confirmedAt),captured=time(r?.capturedAt);
 return r?.version===1&&identity&&r.identity===identity&&r.gameId===g.id&&time(r.startsAt)===start&&pair(r.odds,g)&&[start,checked,confirmed,captured,now].every(Number.isFinite)&&checked<=confirmed&&confirmed<=captured&&captured<start&&captured<=now&&now-checked<=MAX_AGE&&captured-checked<=ODDS_MAX_AGE_MS&&start-checked<=ODDS_MAX_AGE_MS;
}
export function liveTeamPreGameOdds(game,now=Date.now()){
 const r=game?.livePreGameOdds,frozen=time(r?.frozenAt);
 if(!LIVE_TEAM_LEAGUES.includes(game?.league)||game.status!=='inprogress'||game.sample||game.timeTbd||game.scoreboardStale||game.selectedSnapshot||disrupted(game)||!validReceipt(r,game,now)||!Number.isFinite(frozen)||frozen<time(r.capturedAt)||frozen>now)return null;
 return r.odds;
}
// Capture only already-normalized ESPN scheduled prices. No requests, alternate
// provider, current/live offer, guessed market close or disk persistence.
export class TeamPreGameOdds{
 constructor(){this.rows=new Map();this.lastNow=null;}
 attach(games,now){
  if(!Number.isFinite(now)||this.lastNow!==null&&now<this.lastNow){
   // Never forget that a game was live simply because the local clock rewound.
   for(const row of this.rows.values())row.receipt=null;
   for(const g of games)if(LIVE_TEAM_LEAGUES.includes(g.league)){delete g.livePreGameOdds;delete g.teamPreGameQuote;}
   return;
  }
  this.lastNow=now;
  for(const g of games){
   if(!LIVE_TEAM_LEAGUES.includes(g.league))continue;delete g.livePreGameOdds;
   const quote=g.teamPreGameQuote;delete g.teamPreGameQuote;
   const key=slot(g),identity=teamGameIdentity(g);if(!key)continue;
   const board=time(g.scoreboardFetchedAt),start=time(g.startsAt);let row=this.rows.get(key);
   if(row&&Number.isFinite(board)&&board<row.lastBoard)continue;
   if(!row){row={identity,start,lastBoard:-Infinity,blocked:false,receipt:null,lastSeen:now};this.rows.set(key,row);}
   if(row.identity!==identity||row.start!==start){row.receipt=null;row.identity=identity;row.start=start;}
   if(Number.isFinite(board))row.lastBoard=Math.max(row.lastBoard,board);row.lastSeen=now;
   if(g.status!=='scheduled'||now>=start)row.blocked=true;
   if(!identity||g.sample||disrupted(g)){row.receipt=null;continue;}
   if(row.receipt&&row.blocked&&!row.receipt.frozenAt)row.receipt.frozenAt=new Date(now).toISOString();
   const checked=time(quote?.checkedAt);
   if(!row.blocked&&g.status==='scheduled'&&!g.scoreboardStale&&!g.selectedSnapshot&&!g.timeTbd&&now<start&&board<=now&&now-board<=90000&&checked===board&&pair(quote,g)){
    const next={version:1,identity,gameId:g.id,startsAt:g.startsAt,confirmedAt:g.scoreboardFetchedAt,capturedAt:new Date(now).toISOString(),odds:structuredClone(quote)};
    if(validReceipt(next,g,now)&&(!row.receipt||checked>time(row.receipt.odds.checkedAt)))row.receipt=next;
   }
   if(row.receipt&&g.status==='inprogress'){g.livePreGameOdds=structuredClone(row.receipt);if(!liveTeamPreGameOdds(g,now))delete g.livePreGameOdds;}
  }
  for(const [key,row]of this.rows)if(now-row.lastSeen>MAX_AGE)this.rows.delete(key);
  while(this.rows.size>MAX_ROWS)this.rows.delete(this.rows.keys().next().value);
 }
}
