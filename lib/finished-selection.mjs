import {manualIds} from './rotation.mjs';
import {isCardId,cardId} from './card-selection.mjs';

export const FINISHED_HOLD_MS=5*60*1000;
const abnormal=game=>/cancel|postpon|suspend|abandon|delay/i.test(`${game?.scheduleStatus||''} ${game?.statusLabel||''}`);
const fresh=(game,now,delayed=false)=>{
  if(!game||game.sample||game.scoreboardStale||game.selectedSnapshot||game.displayFrozen)return false;
  const stamp=Date.parse(game.scoreboardFetchedAt||'');
  const allowance=90000+(delayed?Math.max(0,Math.min(120,game.displayDelaySeconds||0))*1000:0);
  return Number.isFinite(stamp)&&stamp<=now&&now-stamp<=allowance;
};
const final=game=>game.status==='final'&&game.completionConfirmed===true&&!abnormal(game);
const roster=game=>Array.isArray(game?.cardCompletion?.boutIds)?game.cardCompletion.boutIds:[];
const sameRoster=(a,b)=>a.length===b.length&&a.every(id=>b.includes(id));

// Local observation timestamps, never provider end times or inferred durations.
// Fresh delayed snapshots establish the five-minute timer. Fresh raw evidence
// must still confirm completion before a saved selection can be removed.
export class FinishedSelection {
  constructor(rows=[]){
    this.rows=new Map();
    if(!Array.isArray(rows)||rows.length>32)return;
    for(const row of rows){
      if(!row||typeof row.id!=='string'||!row.id||row.id.length>100||!(row.finalSeenAt===null||Number.isSafeInteger(row.finalSeenAt)&&row.finalSeenAt>=0)||!Array.isArray(row.boutIds)||row.boutIds.length>100||row.boutIds.some(id=>typeof id!=='string'||!/^\d+$/.test(id)))continue;
      this.rows.set(row.id,{id:row.id,finalSeenAt:row.finalSeenAt,boutIds:[...new Set(row.boutIds)]});
    }
  }
  serialize(){return [...this.rows.values()].map(row=>structuredClone(row));}
  prepare(config){
    const ids=new Set(config.autoRemoveFinished===true?manualIds(config):[]);
    for(const id of this.rows.keys())if(!ids.has(id))this.rows.delete(id);
  }
  observe(safeFeed,rawFeed,config,now){
    this.prepare(config);if(config.autoRemoveFinished!==true||!Number.isSafeInteger(now)||now<0)return [];
    const due=[];
    for(const id of manualIds(config)){
      const row=this.rows.get(id)||{id,finalSeenAt:null,boutIds:[]};this.rows.set(id,row);
      if(row.finalSeenAt>now)row.finalSeenAt=null;
      // Legacy saved UFC bout IDs obey the same whole-event rule as cards.
      const selectedRaw=(rawFeed.games||[]).find(game=>game.id===id);
      const group=isCardId(id)?id:cardId(selectedRaw);
      if(selectedRaw?.league==='UFC'&&!group)continue;
      const raw=(rawFeed.games||[]).filter(game=>group?cardId(game)===group:game.id===id);
      const safe=(safeFeed.games||[]).filter(game=>group?cardId(game)===group:game.id===id);
      let rawFinal=false,safeFinal=false,definiteNotFinal=false;
      if(group){
        // Remember the full known roster, so a truncated later response cannot
        // turn a finished early bout into a finished event. Explicit event-level
        // completion and every reported non-cancelled bout are required too.
        const freshRaw=raw.filter(game=>fresh(game,now));
        for(const game of freshRaw){const ids=roster(game);if(ids.length&&ids.length<=100)row.boutIds=[...new Set([...row.boutIds,...ids])].slice(0,100);}
        const complete=games=>games.length>0&&games.every(game=>game.cardCompletion?.confirmed===true&&sameRoster(roster(game),row.boutIds))&&sameRoster(games.map(game=>game.competitionId),row.boutIds);
        rawFinal=freshRaw.length===raw.length&&complete(raw);
        safeFinal=safe.every(game=>fresh(game,now,true))&&complete(safe);
        definiteNotFinal=freshRaw.some(game=>game.status==='inprogress'||game.status==='scheduled'&&!abnormal(game)||game.cardCompletion?.confirmed===false&&!game.cardCompletion?.incomplete);
      }else{
        rawFinal=raw.length===1&&fresh(raw[0],now)&&final(raw[0]);
        safeFinal=safe.length===1&&fresh(safe[0],now,true)&&final(safe[0]);
        definiteNotFinal=raw.length===1&&fresh(raw[0],now)&&!final(raw[0]);
      }
      if(definiteNotFinal){row.finalSeenAt=null;continue;}
      if(!rawFinal||!safeFinal)continue;
      if(row.finalSeenAt===null)row.finalSeenAt=now;
      if(now-row.finalSeenAt>=FINISHED_HOLD_MS)due.push(id);
    }
    return due;
  }
}
