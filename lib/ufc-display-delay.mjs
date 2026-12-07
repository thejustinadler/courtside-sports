import {cardId} from './card-selection.mjs';
const keyOf=g=>cardId(g)||g.id;
const clean=game=>{const g=structuredClone(game);delete g.featuredForCard;delete g.cardSelection;return g;};
const MAX_BYTES=8*1024*1024;
// Delay coherent card batches: a newer bout/result must not reveal a transition
// before the prior bout's delayed clock, statistics and result reach the display.
export class UfcDisplayDelay {
 constructor(){this.cards=new Map();this.released=new Map();this.lastNow=null;}
 project(games,seconds,now,eligible){
  const delay=Math.max(0,Math.min(120,seconds??0))*1000,groups=new Map();
  for(const g of games)if(g.league==='UFC'&&!g.sample){const key=keyOf(g);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(g);}
  if(this.lastNow!==null&&now<this.lastNow)this.cards.clear();this.lastNow=now;
  for(const key of this.released.keys())if(!groups.has(key)||!groups.get(key).some(eligible))this.released.delete(key);
  const output=[],buffering=[],shells=[];
  const remember=(key,rows,at)=>{if(!rows.some(eligible))return;const copy=rows.map(clean),size=JSON.stringify(copy).length*4;if(size>MAX_BYTES/2)return;this.released.set(key,{games:copy,at,size});let total=[...this.released.values()].reduce((n,r)=>n+r.size,0);for(const [k,r]of this.released){if(this.released.size<=32&&total<=MAX_BYTES)break;total-=r.size;this.released.delete(k);}};
  for(const [key,raw]of groups){
   if(delay===0){output.push(...raw.map(g=>structuredClone(g)));remember(key,raw,now);this.cards.delete(key);continue;}
   let record=this.cards.get(key);const held=this.released.get(key);
   // An entirely upcoming card remains immediate and uses no history budget.
   if(raw.every(g=>g.status==='scheduled')&&!record&&!held?.games.some(g=>g.status!=='scheduled')){output.push(...raw.map(clean));remember(key,raw,now);continue;}
   if(!record){record={samples:[],activeIds:new Set(),lastSeen:now};this.cards.set(key,record);}
   for(const g of raw)if(g.status!=='scheduled')record.activeIds.add(g.id);
   record.lastSeen=now;const copy=raw.map(clean),signature=JSON.stringify(copy),last=record.samples.at(-1);
   if(last?.signature!==signature&&signature.length*4<=MAX_BYTES/2)record.samples.push({at:now,signature,games:copy});
   while(record.samples.length>1&&record.samples[1].at<now-180000)record.samples.shift();
   if(record.samples.length>64)record.samples.splice(0,record.samples.length-64);
   const sample=record.samples.findLast(s=>s.at<=now-delay),released=sample&&(!held||sample.at>=held.at)?sample:null;
   let safe=released?.games||held?.games||[];
   const frozen=!released&&Boolean(held);
   safe=safe.map(g=>({...clean(g),displayDelaySeconds:delay/1000,...(frozen?{displayFrozen:true}:{})}));
   // Refresh an unstarted bout's profile/odds immediately, while all state,
   // completion and card-selection metadata remain behind the same barrier.
   for(const g of raw)if(g.status==='scheduled'&&!record.activeIds.has(g.id)){
    const fresh=clean(g),i=safe.findIndex(x=>x.id===g.id),prior=safe[i];
    // Profiles/prices can refresh only for the same already-released pair.
    // Membership, replacements, corner order, card order and status must cross
    // the whole-card delay barrier before they can select the next preview.
    if(prior?.status==='scheduled'&&JSON.stringify(prior.teams?.map(t=>t.id))===JSON.stringify(fresh.teams?.map(t=>t.id))){
      for(const field of ['scoreboardFetchedAt','startsAt','cardStartsAt','segmentStartsAt','ufcSegmentLabel','sourceDate','status','statusLabel','scheduleStatus','completionConfirmed','cardCompletion','ufcBoutOrder','ufcPreviewOrder','ufcSourceOrder','displayDelaySeconds','displayFrozen']){
        if(Object.hasOwn(prior,field))fresh[field]=structuredClone(prior[field]);else delete fresh[field];
      }
      safe[i]=fresh;
    }
   }
   output.push(...safe);
   if(released)remember(key,released.games,released.at);
   else{
    buffering.push(key,...raw.map(g=>g.id));
    const g=raw.find(eligible);if(g&&!safe.some(eligible))shells.push({id:g.id,league:'UFC',eventId:g.eventId,featuredForCard:cardId(g)||undefined,startsAt:g.startsAt,teams:(g.teams||[]).map(t=>Object.fromEntries(['id','name','code','color','image','logo','homeAway'].filter(k=>t[k]!==undefined).map(k=>[k,structuredClone(t[k])])))});
   }
  }
  for(const [key,r]of this.cards)if(!groups.has(key)&&r.lastSeen<now-180000)this.cards.delete(key);
  let size=[...this.cards.values()].reduce((n,r)=>n+r.samples.reduce((m,s)=>m+s.signature.length*4,0),0);
  for(const [key,r]of this.cards){if(this.cards.size<=32&&size<=MAX_BYTES)break;size-=r.samples.reduce((n,s)=>n+s.signature.length*4,0);this.cards.delete(key);}
  return {games:output,buffering:[...new Set(buffering)],shells};
 }
}
