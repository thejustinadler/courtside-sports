import {ufcBoutIdentity} from './ufc-winner.mjs';
// STATUS_PRE_FIGHT is state:"in" before a round exists. Broad card activity
// alone is not a start signal for this exact bout.
export function ufcPhase(status={}){
 const type=status.type||{},p=status.period,round=typeof p==='number'&&Number.isInteger(p)&&p>=1&&p<=5;
 if(type.completed===true||type.state==='post')return {status:'final',proof:'final'};
 const pre=type.name==='STATUS_PRE_FIGHT'||/pre[ -]?fight|walkout|introductions/i.test(`${type.description||''} ${type.detail||''}`);
 const emptyRound=p===0||p===null||p===undefined;
 const emptyClock=status.displayClock===undefined||status.displayClock===null||['','-','0:00'].includes(status.displayClock);
 if((type.state==='pre'||type.name==='STATUS_PRE_FIGHT')&&emptyRound&&emptyClock)return {status:'scheduled',proof:'prefight'};
 if(type.state==='in'&&round&&!pre)return {status:'inprogress',proof:'round'};
 return {status:'scheduled',proof:'unconfirmed'};
}
export class UfcStartGuard{
 constructor(){this.started=new Map();this.previews=new Map();this.lastNow=null;}
 key(g){const identity=ufcBoutIdentity(g);return identity&&`${identity}:${g.startsAt}`;}
 capturePreview(g){const key=this.key(g);if(key&&g.ufcPhase==='prefight'&&g.status==='scheduled'&&!g.scoreboardStale&&g.preview){this.previews.set(key,{preview:structuredClone(g.preview),records:g.teams.map(t=>({id:t.id,record:t.record})),at:this.lastNow});while(this.previews.size>128)this.previews.delete(this.previews.keys().next().value);}}
 restorePreview(g){const saved=this.previews.get(this.key(g));if(!saved)return;g.preview=structuredClone(saved.preview);for(const t of g.teams)t.record=saved.records.find(x=>x.id===t.id)?.record||'';}
 apply(games,now){
  if(this.lastNow!==null&&now<this.lastNow){this.started.clear();this.previews.clear();}this.lastNow=now;
  for(const g of games){
   if(g.league!=='UFC')continue;const identity=ufcBoutIdentity(g),key=identity&&`${identity}:${g.startsAt}`;if(!key)continue;
   if(!g.scoreboardStale&&(g.ufcPhase==='round'||g.status==='final')){this.started.set(key,now);this.previews.delete(key);}
   else if(this.started.has(key)&&g.status==='scheduled'){
    g.status='inprogress';g.ufcPhase='unconfirmed';g.scoreboardStale=true;g.statsStale=true;g.phaseUncertain=true;
   }
  }
  for(const[key,at]of this.started)if(now-at>172800000)this.started.delete(key);
  for(const[key,row]of this.previews)if(now-row.at>86400000)this.previews.delete(key);
  while(this.started.size>128)this.started.delete(this.started.keys().next().value);
 }
}
