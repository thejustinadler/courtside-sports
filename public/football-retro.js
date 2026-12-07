import {footballKick,FOOTBALL_KICK_MS} from '../lib/football-retro.mjs';
const context=g=>g?.id?JSON.stringify([g.league,g.id,g.startsAt||'',(g.teams||[]).map(t=>String(t.id)).sort()]):null;
const stamp=p=>Date.parse(p?.sourceTimestamp||'');
const advances=(a,b)=>Number.isSafeInteger(a?.sourceSequence)&&Number.isSafeInteger(b?.sourceSequence)?b.sourceSequence>a.sourceSequence:Number.isFinite(stamp(a))&&Number.isFinite(stamp(b))&&stamp(b)>stamp(a);
// No independent feed, storage or frame loop. Initial/reconnected/rotated views
// prime history; only a new explicitly ordered play on a continuously visible
// delayed game can animate. Ordinary DOM refresh preserves elapsed phase.
export class FootballKickPlayer{
 constructor({now=()=>performance.now()}={}){this.now=now;this.seen=new Set();this.watermarks=new Map();this.last=null;this.active=null;this.node=null;this.nodes=[];}
 cancel(){for(const n of this.nodes){n.classList.remove('football-kick-running');n.classList.remove('football-kick-holding');}this.node=null;this.nodes=[];this.active=null;}
 stop(){this.cancel();this.last=null;}
 sync(root,game,{fresh=false,enabled=true,visible=true,reducedMotion=false,blocked=false}={}){
  const now=this.now(),ctx=context(game),plays=game?.liveDetails?.plays??game?.plays??[],head=plays[0],event=footballKick(game),previous=this.last;
  const allowed=Boolean(event&&fresh&&enabled&&visible&&!reducedMotion&&!blocked);
  const continuous=previous?.ctx===ctx&&now>=previous.at&&now-previous.at<=15000&&previous.allowed;
  const unseen=event&&!this.seen.has(event.key);
  const high=this.watermarks.get(ctx);
  const advance=continuous&&head?.id!==previous.play?.id&&advances(previous.play,head)&&(!high||advances(high,head));
  if(ctx){const sequence=Number.isSafeInteger(head?.sourceSequence)?Math.max(high?.sourceSequence??head.sourceSequence,head.sourceSequence):high?.sourceSequence;
   const time=Number.isFinite(stamp(head))?Math.max(Number.isFinite(stamp(high))?stamp(high):stamp(head),stamp(head)):stamp(high);
   this.watermarks.set(ctx,{sourceSequence:sequence,sourceTimestamp:Number.isFinite(time)?new Date(time).toISOString():null});
   while(this.watermarks.size>64)this.watermarks.delete(this.watermarks.keys().next().value);
  }
  for(const p of plays)if(ctx&&p?.id)this.seen.add(JSON.stringify([game.league,game.id,game.startsAt||'',(game.teams||[]).map(t=>String(t.id)).sort(),String(p.id)]));
  while(this.seen.size>512)this.seen.delete(this.seen.values().next().value);
  // Unknown or ordinary plays still establish an order baseline; no inferred
  // kick is needed to recognize a later, explicitly supplied punt/kickoff.
  this.last={ctx,at:now,play:head,allowed:Boolean(ctx&&fresh&&enabled&&visible&&!reducedMotion&&!blocked&&!game?.statsStale&&!game?.scoreboardStale&&!game?.displayFrozen&&game?.status==='inprogress')};
  if(!allowed||this.active?.key!==event?.key)this.cancel();
  if(allowed&&advance&&unseen)this.active={key:event.key,started:now};
  if(!this.active)return;
  const elapsed=now-this.active.started;
  const holding=elapsed>=FOOTBALL_KICK_MS;
  const node=root?.querySelector?.('[data-football-kick]');
  if(!node||node.dataset.footballKick!==this.active.key){this.cancel();return;}
  const nodes=root?.querySelectorAll?[...root.querySelectorAll('[data-football-kick]')].filter(n=>n.dataset.footballKick===this.active.key):[node];
  if(node!==this.node||nodes.length!==this.nodes.length||nodes.some((n,i)=>n!==this.nodes[i])||holding!==Boolean(this.active.holding)){for(const n of this.nodes){n.classList.remove('football-kick-running');n.classList.remove('football-kick-holding');}this.node=node;this.nodes=nodes;this.active.holding=holding;for(const n of nodes){
   if(holding){if(n.matches?.('.surface-retro-kick'))n.classList.add('football-kick-holding');}
   else{n.style.setProperty('--kick-elapsed',`-${Math.round(elapsed)}ms`);n.classList.add('football-kick-running');}
  }}
 }
}
