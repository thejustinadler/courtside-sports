import {acquirePositionSeasonLeaders,positionProjectionKey} from './position-season-leaders.mjs';
import {matchupLeaderUrl} from './team-season-leaders.mjs';
export const PLAYER_SOURCE_MAX_AGE_MS=900000;
const SUMMARY_MAX_AGE_MS=45000,CUTOFF_MS=60000;
const uncertain=value=>/suspend|postpon|cancel|delay|abandon|tbd|to be determined/i.test(String(value||''));
const identity=g=>JSON.stringify([g.id,g.eventId,g.competitionId,g.league,g.season,g.startsAt,(g.teams||[]).map(t=>String(t?.id))]);
const eligible=(g,now)=>g?.status==='scheduled'&&!g.timeTbd&&!uncertain(`${g.scheduleStatus||''} ${g.statusLabel||''}`)&&!g.sample&&!g.scoreboardStale&&!g.statsStale&&!g.preview?.stale&&Number.isFinite(Date.parse(g.startsAt))&&Date.parse(g.startsAt)>now+CUTOFF_MS;
// Player-only policy: verified pregame matchup + season/team/athlete endpoints.
// Other games may be live. League standings/ticker acquisition is unchanged.
export class PlayerPreviewService {
 constructor({resource,now=()=>Date.now(),budgetMs=12000}){this.resource=resource;this.now=now;this.budgetMs=budgetMs;this.latest=new Map();this.snapshots=new Map();this.notes=new Map();this.pending=null;this.lastNow=null;}
 async get(items,{enabled=true,waitForRefresh=true}={}){
  const now=this.now();if(this.lastNow!==null&&now<this.lastNow){this.snapshots.clear();this.notes.clear();}this.lastNow=now;
  this.latest=new Map(enabled?items.map(item=>[item.game.id,{game:structuredClone(item.game),identity:identity(item.game)}]):[]);
  for(const id of this.snapshots.keys())if(!this.latest.has(id))this.snapshots.delete(id);
  for(const id of this.notes.keys())if(!this.latest.has(id))this.notes.delete(id);
  if(enabled&&!this.pending)this.pending=this.refresh().catch(()=>{}).finally(()=>{this.pending=null;});
  if(waitForRefresh&&this.pending)await this.pending;
  return items.map(item=>{const game=item.game,saved=this.snapshots.get(game.id),current=this.latest.get(game.id),age=this.now()-Date.parse(saved?.fetchedAt);
   if(saved&&current?.identity===identity(game)&&saved.identity===current.identity&&age>=0&&age<=PLAYER_SOURCE_MAX_AGE_MS){const {identity:_,projectionKey:__,...data}=saved;return {...structuredClone(data),status:eligible(game,this.now())?'ready':'held'};}
   return {id:item.id,kind:'matchup-leaders',league:game.league,gameId:game.id,eventId:String(game.eventId),source:{name:'ESPN',url:matchupLeaderUrl(game)},status:'unavailable',fetchedAt:null,categories:[],note:this.notes.get(game.id)||'Waiting for verified pregame season-player statistics.'};
  });
 }
 async refresh(){
  const deadline=Date.now()+this.budgetMs;
  for(const [gameId,entry] of this.latest){
   const game=entry.game,key=entry.identity,stillSafe=()=>this.latest.get(gameId)?.identity===key&&eligible(this.latest.get(gameId)?.game,this.now());
   if(!stillSafe()||Date.now()>=deadline)continue;
   const projectionKey=positionProjectionKey(game,this.now());
   const saved=this.snapshots.get(gameId);if(saved?.identity===key&&saved.projectionKey===projectionKey&&this.now()-Date.parse(saved.fetchedAt)<=PLAYER_SOURCE_MAX_AGE_MS)continue;
   const url=matchupLeaderUrl(game);
   try{
    const summary=await this.resource(url,30000,{deadline}),stamp=Date.parse(summary?.fetchedAt);
    if(summary?.error||summary?.stale||!Number.isFinite(stamp)||stamp>this.now()||this.now()-stamp>SUMMARY_MAX_AGE_MS||!stillSafe())throw Error('Fresh pregame matchup confirmation is unavailable.');
    const type=summary.data?.header?.competitions?.[0]?.status?.type;
    if(uncertain(`${type?.name||''} ${type?.description||''} ${type?.detail||''}`))throw Error('Pregame matchup status is uncertain.');
    if(Date.parse(summary.data?.header?.competitions?.[0]?.date)!==Date.parse(game.startsAt))throw Error('Pregame kickoff identity does not match.');
    const data=await acquirePositionSeasonLeaders(summary.data,game,{resource:this.resource,season:game.season,since:this.now()-PLAYER_SOURCE_MAX_AGE_MS,now:this.now,deadline,url,fetchedAt:summary.fetchedAt,stillSafe,sourceMaxAgeMs:PLAYER_SOURCE_MAX_AGE_MS,sourceTtlMs:PLAYER_SOURCE_MAX_AGE_MS});
    if(!stillSafe()||this.now()-Date.parse(data.fetchedAt)>PLAYER_SOURCE_MAX_AGE_MS)throw Error('Selected matchup changed or reached its pregame cutoff.');
    data.safeAt=new Date(this.now()).toISOString();data.note=data.categories.some(c=>c.projections?.some(Boolean))?'Projected starters when verified, otherwise season statistical leaders; not confirmed starters. Source statistics may be up to 15 minutes old.':'Season statistical leaders, not confirmed starters. Verified for this scheduled matchup; source statistics may be up to 15 minutes old.';
    this.snapshots.set(gameId,{...data,identity:key,projectionKey});this.notes.delete(gameId);
   }catch(error){this.notes.set(gameId,String(error?.message||'Player preview unavailable.').slice(0,180));}
  }
 }
}
