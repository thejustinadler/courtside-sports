import {ODDS_MAX_AGE_MS} from './odds.mjs';
import {ufcBoutIdentity} from './ufc-winner.mjs';
const MAX_AGE=48*60*60*1000,MAX_ROWS=128;
const time=value=>typeof value==='string'&&/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value)?Date.parse(value):NaN;
const slot=g=>/^\d+$/.test(g?.eventId||'')&&/^\d+$/.test(g?.competitionId||'')?`${g.eventId}:${g.competitionId}`:null;
function pair(odds,game){
 const ids=game?.teams?.map(t=>t.id)||[];
 return odds?.market==='moneyline'&&odds.format==='american'&&odds.source==='ESPN'&&typeof odds.provider?.name==='string'&&odds.provider.name.length>0&&odds.provider.name.length<=80&&ids.length===2&&new Set(ids).size===2&&odds.outcomes?.length===2&&ids.every(id=>odds.outcomes.filter(o=>o.competitorId===id&&Number.isSafeInteger(o.price)&&Math.abs(o.price)>=100&&o.display===(o.price>0?`+${o.price}`:String(o.price))).length===1);
}
// A conservative receipt: a source-confirmed scheduled pair fetched before the
// published segment start. UFC has no trustworthy individual-bout start time.
function validReceipt(receipt,game,now){
 const identity=ufcBoutIdentity(game),start=time(game?.startsAt),checked=time(receipt?.odds?.checkedAt),confirmed=time(receipt?.confirmedAt),captured=time(receipt?.capturedAt);
 const labelled=receipt?.version===2&&receipt.odds?.provenance==='espn-fightcenter-labelled-prefight'&&receipt.odds.eventId===game.eventId&&receipt.odds.competitionId===game.competitionId&&time(receipt.odds.startsAt)===start&&time(receipt.odds.cardStartsAt)===time(game.cardStartsAt)&&captured>=start&&captured-start<=86400000&&checked===confirmed&&captured-checked<=60000;
 return ((receipt?.version===1&&captured<start)||labelled)&&identity&&receipt.identity===identity&&receipt.gameId===game.id&&time(receipt.startsAt)===start&&pair(receipt.odds,game)&&[start,checked,confirmed,captured,now].every(Number.isFinite)&&checked<=confirmed&&confirmed<=captured&&now>=captured&&now-checked<=MAX_AGE&&captured-checked<=ODDS_MAX_AGE_MS;
}
export function liveUfcPreFightOdds(game,now=Date.now()){
 const r=game?.livePreFightOdds,frozen=time(r?.frozenAt);
 if(game?.league!=='UFC'||game.status!=='inprogress'||game.timeTbd||!validReceipt(r,game,now)||!Number.isFinite(frozen)||frozen<time(r.capturedAt)||frozen>now||time(r.startsAt)-time(r.odds.checkedAt)>ODDS_MAX_AGE_MS)return null;
 return r.odds;
}
// Derived receipts use the existing normalized scheduled odds only. No fetch,
// disk persistence, localStorage, provider selection or current/live odds here.
export class UfcPreFightOdds {
 constructor(){this.rows=new Map();this.lastNow=null;}
 attach(games,now){
  if(!Number.isFinite(now))return;if(this.lastNow!==null&&now<this.lastNow)this.rows.clear();this.lastNow=now;
  for(const g of games){
   if(g.league!=='UFC')continue;delete g.livePreFightOdds;
   const key=slot(g),identity=ufcBoutIdentity(g);if(!key)continue;
   const board=time(g.scoreboardFetchedAt),start=time(g.startsAt);let row=this.rows.get(key);
   // A late response cannot roll identities, start times or the freeze back.
   if(row&&Number.isFinite(board)&&board<row.lastBoard)continue;
   if(!row){row={identity,start,lastBoard:-Infinity,blocked:false,receipt:null,lastSeen:now};this.rows.set(key,row);}
   if(row.identity!==identity||row.start!==start){if(row.blocked||g.status!=='scheduled')row.replaced=true;row.receipt=null;row.identity=identity;row.start=start;}
   if(Number.isFinite(board))row.lastBoard=Math.max(row.lastBoard,board);row.lastSeen=now;
   // Remember that a slot has started even if we never saw any pre-fight odds.
   // A later scheduled regression or replacement cannot bootstrap live odds.
   if(g.status!=='scheduled'||now>=start)row.blocked=true;
   if(!identity||g.sample){row.receipt=null;continue;}
   const old=row.receipt;
   if(old&&row.blocked&&!old.frozenAt)old.frozenAt=new Date(now).toISOString();
   const checked=time(g.odds?.checkedAt);
   if(!row.blocked&&g.status==='scheduled'&&!g.scoreboardStale&&!g.selectedSnapshot&&!g.timeTbd&&!/POSTPON|CANCEL|SUSPEND|DELAY/i.test(g.scheduleStatus||'')&&now<start&&board<=now&&now-board<=90000&&checked<=board&&pair(g.odds,g)){
    const next={version:1,identity,gameId:g.id,startsAt:g.startsAt,confirmedAt:g.scoreboardFetchedAt,capturedAt:new Date(now).toISOString(),odds:structuredClone(g.odds)};
    if(validReceipt(next,g,now)&&(!old||checked>time(old.odds.checkedAt)))row.receipt=next;
   }
   if(row.receipt&&g.status==='inprogress'){
    g.livePreFightOdds=structuredClone(row.receipt);
    if(!liveUfcPreFightOdds(g,now))delete g.livePreFightOdds;
   }
  }
  for(const[key,row]of this.rows)if(now-row.lastSeen>MAX_AGE)this.rows.delete(key);
  while(this.rows.size>MAX_ROWS)this.rows.delete(this.rows.keys().next().value);
 }
 // Only a usable frozen receipt wins; an aged-out pre-start snapshot is a cache miss.
 needsFallback(game,now){
  const row=this.rows.get(slot(game)),board=time(game?.scoreboardFetchedAt),start=time(game?.startsAt);
  return Boolean(row&&!row.replaced&&row.identity===ufcBoutIdentity(game)&&!liveUfcPreFightOdds({...game,livePreFightOdds:row.receipt},now)&&game.status==='inprogress'&&!game.scoreboardStale&&!game.selectedSnapshot&&!game.sample&&!game.timeTbd&&Number.isFinite(board)&&board<=now&&now-board<=90000&&start<=now&&now-start<=86400000);
 }
 acceptFallback(game,odds,now){
  if(!this.needsFallback(game,now))return false;
  const row=this.rows.get(slot(game)),stamp=new Date(now).toISOString(),receipt={version:2,identity:row.identity,gameId:game.id,startsAt:game.startsAt,confirmedAt:odds?.checkedAt,capturedAt:stamp,frozenAt:stamp,odds:structuredClone(odds)};
  if(!validReceipt(receipt,game,now))return false;
  row.receipt=receipt;game.livePreFightOdds=structuredClone(receipt);return true;
 }
}
