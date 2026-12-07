import {footballPlayType} from './play-replay.mjs';
// Shared badge/rotation gate. Only the displayed snapshot's explicit current
// field state is evidence; neither replay endpoints nor raw-feed situations are.
export function currentOffenseRedZone(game,feed={},now=Date.now()){
  if(!['NFL','NCAAF'].includes(game?.league)||game.status!=='inprogress'||game.sample||game.displayFrozen||feed.stale||game.statsStale||game.scoreboardStale)return null;
  if(/HALFTIME|END_PERIOD|END_OF_PERIOD|SUSPENDED|DELAYED/i.test(game.scheduleStatus||'')||/^(?:halftime|end of (?:quarter|period|half)|suspended|delayed)/i.test(game.statusLabel||''))return null;
  const delay=typeof game.displayDelaySeconds==='number'&&Number.isFinite(game.displayDelaySeconds)?Math.min(120,Math.max(0,game.displayDelaySeconds)):0;
  const clock=now-delay*1000;
  const fresh=stamp=>{const age=clock-Date.parse(stamp||'');return Number.isFinite(age)&&age>=0&&age<90000;};
  if(!fresh(game.scoreboardFetchedAt||feed.fetchedAt)||!fresh(game.statsFetchedAt))return null;
  const state=game.liveDetails?.fieldState,p=state?.spot,teams=game.teams||[];
  if(!game.id||String(state?.gameId||'')!==String(game.id)||state.phase!=='scrimmage'||!Number.isInteger(state.down)||state.down<1||state.down>4)return null;
  if(!p||typeof p.x!=='number'||!Number.isFinite(p.x)||p.x<=0||p.x>=100)return null;
  const owners=teams.filter(team=>team?.id===p.teamId);
  if(teams.length!==2||owners.length!==1)return null;
  const yardsToEndzone=teams[0].id===p.teamId?100-p.x:p.x;
  return yardsToEndzone>0&&yardsToEndzone<=20?{yardsToEndzone,possessionTeamId:p.teamId}:null;
}

// Presentation-only history of the displayed NFL snapshot. This never changes
// game state, Red Zone priority, play events, or any server/cache data.
export const NFL_FIELD_HOLD_MS=90000;
const fieldStamp=v=>Date.parse(v||'');
const ownerOf=(id,g)=>typeof id==='string'&&g.teams?.filter(t=>t.id===id).length===1?id:null;
const validSpot=(s,g)=>s&&s.gameId===g.id&&s.spot&&typeof s.spot.x==='number'&&Number.isFinite(s.spot.x)&&s.spot.x>0&&s.spot.x<100&&ownerOf(s.spot.teamId,g);
const fieldKey=g=>JSON.stringify([g.id,g.eventId??null,g.competitionId??null,g.startsAt??null,g.teams?.map(t=>t.id),g.displayDelaySeconds??0]);
const quarter=g=>/^Q([1-9]\d*)$/.exec(g?.period||'')?.[1]*1||null;
export class NflFieldHolder{
 constructor(){this.reset();}
 reset(){this.key=null;this.last=null;this.lastClock=null;}
 observe(game,{now=Date.now(),fresh=true,visible=true}={}){
  if(game?.league!=='NFL'){this.reset();return undefined;}
  const state=game.liveDetails?.fieldState,key=fieldKey(game),delay=Number.isFinite(game.displayDelaySeconds)?Math.max(0,Math.min(120,game.displayDelaySeconds))*1000:0,clock=now-delay;
  if(key!==this.key||this.lastClock!==null&&clock<this.lastClock)this.reset();this.key=key;this.lastClock=clock;
  const blank=()=>({...state,gameId:game.id,spot:null,down:null,distance:null,phase:'unknown',label:'Waiting for a confirmed ball spot',suppressReplay:true});
  const ageOk=stamp=>{const age=clock-fieldStamp(stamp);return Number.isFinite(age)&&age>=0&&age<NFL_FIELD_HOLD_MS;};
  const live=game.status==='inprogress'&&game.id&&game.teams?.length===2&&game.teams[0].id!==game.teams[1].id;
  if(!live||!fresh||!visible||game.displayFrozen||game.statsStale||game.scoreboardStale||!ageOk(game.scoreboardFetchedAt)||!ageOk(game.statsFetchedAt)){this.last=null;return state;}
  const status=[game.scheduleStatus,game.statusLabel].join(' '),q=quarter(game),quarterPause=/END_PERIOD|END_OF_PERIOD|end of (?:quarter|period)/i.test(status)&&[1,3].includes(q);
  if(/half.?time|intermission|suspend|delay|end of (?:half|game)/i.test(status)||state?.phase==='break'&&!quarterPause){this.last=null;return state;}
  const details=game.liveDetails||{},play=details.plays?.[0]||game.plays?.[0],kind=footballPlayType(play),board=game.scoringSituation;
  const boardOwner=board?.fetchedAt===game.scoreboardFetchedAt&&!board.stale&&ageOk(board.fetchedAt)?ownerOf(board.possessionTeamId,game):null;
  const endOwner=ownerOf(details.situation?.possessionTeamId,game),owners=[boardOwner,endOwner].filter(Boolean);
  const unsafePlay=Boolean(play?.scoringType||/touchdown|safety/i.test(play?.type||'')||kind==='kick'||kind==='turnover'||kind==='no-play'&&!quarterPause&&!/^two[ -]minute warning$/i.test(play?.type||''));
  if(state&&String(state.gameId)!==game.id){this.last=null;return blank();}
  const previous=this.last;
  if(previous&&JSON.stringify(game.teams.map(t=>t.score))!==previous.scores&&JSON.stringify(state)===JSON.stringify(previous.state)){this.last=null;return blank();}
  // Even a complete old summary endpoint loses to a newer explicit possession.
  if(validSpot(state,game)&&boardOwner&&boardOwner!==state.spot.teamId){this.last=null;return blank();}
  if(validSpot(state,game)&&!quarterPause){
   this.last=state.phase==='scrimmage'&&q?{state:structuredClone(state),stamp:Math.min(fieldStamp(game.scoreboardFetchedAt),fieldStamp(game.statsFetchedAt)),period:q,scores:JSON.stringify(game.teams.map(t=>t.score)),playId:state.sourcePlayId}:null;
   return state;
  }
  if(!previous)return state;
  const samePeriod=q===previous.period,adjacentQuarter=(previous.period===1&&q===2)||(previous.period===3&&q===4);
  if(unsafePlay||state?.phase==='special-teams'||!samePeriod&&!adjacentQuarter||JSON.stringify(game.teams.map(t=>t.score))!==previous.scores||owners.some(o=>o!==previous.state.spot.teamId)||clock-previous.stamp>=NFL_FIELD_HOLD_MS||clock<previous.stamp){this.last=null;return blank();}
  // Keep spot/down/distance as one old report. A new first down or unknown
  // possession may keep the labelled last spot, but never the old series line.
  const situation=game.footballSituation,boardDown=situation?.fetchedAt===game.scoreboardFetchedAt&&situation.gameId===game.id&&situation.competitionId===game.competitionId?situation.down:null;
  const newSeries=play?.id!==previous.playId&&(details.situation?.down===1||boardDown===1);
  const target=s=>validSpot(s,game)&&Number.isInteger(s.down)&&s.down>=1&&s.down<=4&&typeof s.distance==='number'&&Number.isFinite(s.distance)?s.spot.x+(s.spot.teamId===game.teams[0].id?1:-1)*s.distance:null;
  const currentTarget=boardDown!==null?target(situation):null,oldTarget=target(previous.state),contradictoryTarget=currentTarget!==null&&oldTarget!==null&&currentTarget!==oldTarget;
  if(newSeries||contradictoryTarget)previous.state={...previous.state,down:null,distance:null,phase:'unknown'};
  const ownConfirmed=owners.length>0&&previous.state.phase==='scrimmage';
  return {...structuredClone(previous.state),...(ownConfirmed?{}:{down:null,distance:null,phase:'unknown'}),held:true,allowQuarterHold:quarterPause,suppressReplay:true,label:ownConfirmed?'Last reported ball spot · awaiting field update':'Last reported ball spot · series unconfirmed'};
 }
}
