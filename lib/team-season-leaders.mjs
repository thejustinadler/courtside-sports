import {validPositionSeasonLeaders} from './position-season-leaders.mjs';
export {validPositionSeasonLeaders,normalizePositionSeasonLeaders,acquirePositionSeasonLeaders,POSITION_PANELS,positionSourceUrls} from './position-season-leaders.mjs';
import {safeHeadshot} from './images.mjs';

export const TEAM_LEADER_CATEGORIES=Object.freeze({NFL:{passingYards:'Passing yards',rushingYards:'Rushing yards',receivingYards:'Receiving yards'},NHL:{points:'Points',goals:'Goals',assists:'Assists'}});
export const TEAM_LEADER_MAX_AGE_MS=172800000;
const id=value=>/^\d{1,12}$/.test(String(value||''))?String(value):null;
const list=value=>Array.isArray(value)?value:[];
const name=value=>typeof value==='string'&&value.trim()&&value.length<=120?value.trim():null;
const phase=type=>({1:'Preseason',2:'Regular Season',3:'Postseason'}[type]);
export function matchupLeaderUrl(game){
 const path={NFL:'football/nfl',NHL:'hockey/nhl',NCAAF:'football/college-football'}[game?.league];
 return path&&id(game.eventId)?`https://site.api.espn.com/apis/site/v2/sports/${path}/summary?event=${game.eventId}`:null;
}
// Only the pregame summary's team-scoped leader groups are season leaders.
// Live/final summary leaders are game totals and must never enter this contract.
export function normalizeTeamSeasonLeaders(raw,game,{season,fetchedAt,url=matchupLeaderUrl(game)}={}){
 const header=raw?.header,competitions=list(header?.competitions),competition=competitions[0],teams=list(game?.teams),ids=teams.map(t=>id(t.id));
 if(!TEAM_LEADER_CATEGORIES[game?.league]||game.status!=='scheduled'||!url||url!==matchupLeaderUrl(game)||String(header?.id)!==String(game.eventId)||header?.league?.abbreviation!==game.league||competitions.length!==1||String(competition?.id)!==String(game.competitionId)||competition?.status?.type?.state!=='pre'||competition.status.type.completed!==false||ids.length!==2||ids.some(t=>!t)||ids[0]===ids[1])throw Error('Unverified pregame leader matchup.');
 const competitorIds=list(competition.competitors).map(c=>id(c.team?.id));
 if(competitorIds.length!==2||new Set(competitorIds).size!==2||!ids.every(t=>competitorIds.includes(t)))throw Error('Leader teams do not match the event.');
 if(!Number.isInteger(season?.year)||!phase(season?.type)||header.season?.year!==season.year||header.season?.type!==season.type||game.season?.year!==season.year||game.season?.type!==season.type)throw Error('Leader season does not match the selected game and league safety feed.');
 const groups=list(raw.leaders),categories=[];
 for(const [category,label]of Object.entries(TEAM_LEADER_CATEGORIES[game.league])){
  const rows=ids.map(teamId=>{
   const matches=groups.filter(g=>id(g?.team?.id)===teamId);if(matches.length!==1)return null;
   const categories=list(matches[0].leaders).filter(c=>c?.name===category);if(categories.length!==1)return null;
   const leaders=list(categories[0].leaders),first=leaders[0];
   // Provider order identifies the leader. Never rank a partial roster or use
   // a league top-ten list to infer a team's leader. Reject conflicting ties.
   if(!first||!id(first.athlete?.id)||!name(first.athlete?.displayName)||!Number.isSafeInteger(first.value)||first.value<0||leaders.some(row=>row?.value!==first.value||!id(row.athlete?.id)||!name(row.athlete?.displayName)||row.athlete?.team?.id&&id(row.athlete.team.id)!==teamId)||new Set(leaders.map(row=>row.athlete?.id)).size!==leaders.length||first.athlete?.team?.id&&id(first.athlete.team.id)!==teamId)return null;
   return {teamId,athleteId:id(first.athlete.id),name:name(first.athlete.displayName),value:first.value,displayValue:first.value.toLocaleString('en-US'),image:safeHeadshot(first.athlete.headshot?.href)||null,tied:leaders.length>1};
  });
  if(rows.every(Boolean))categories.push({id:category,label,rows});
 }
 if(!categories.length)throw Error('No complete team-leader category was supplied.');
 return {id:`matchup-leaders:${game.id}`,kind:'matchup-leaders',gameId:game.id,eventId:String(game.eventId),league:game.league,teamIds:ids,season:{year:season.year,type:season.type,label:`${game.league==='NHL'?`${season.year-1}–${String(season.year).slice(-2)}`:season.year} ${phase(season.type)}`},categories,source:{name:'ESPN',url},fetchedAt,status:'ready',note:'Team season leaders from the pregame matchup, acquired during a verified quiet league window.'};
}
export function validTeamSeasonLeaders(game,{now=Date.now()}={}){
 const data=game?.seasonLeaders,delay=game?.status==='scheduled'?0:Math.min(120,Math.max(0,game?.displayDelaySeconds||0))*1000,clock=now-delay;
 if(!Number.isFinite(now)||!data||game.sample||game.displayFrozen||game.scoreboardStale||game.statsStale||game.preview?.stale||!['ready','held'].includes(data.status)||data.kind!=='matchup-leaders'||data.gameId!==game.id||data.league!==game.league||data.eventId!==String(game.eventId)||!TEAM_LEADER_CATEGORIES[game.league]||game.season?.year!==data.season?.year||game.season?.type!==data.season?.type||data.source?.name!=='ESPN'||data.source?.url!==matchupLeaderUrl(game))return null;
 const fetched=Date.parse(data.fetchedAt),safe=Date.parse(data.safeAt);
 if(!Number.isFinite(fetched)||!Number.isFinite(safe)||fetched>safe||safe>clock||clock-fetched>TEAM_LEADER_MAX_AGE_MS)return null;
 const ids=list(game.teams).map(t=>String(t.id));
 if(ids.length!==2||ids[0]===ids[1]||JSON.stringify(ids)!==JSON.stringify(data.teamIds))return null;
 const categories=list(data.categories).filter(c=>TEAM_LEADER_CATEGORIES[game.league][c?.id]===c.label&&list(c.rows).length===2&&c.rows.every((r,i)=>r.teamId===ids[i]&&id(r.athleteId)&&name(r.name)&&Number.isSafeInteger(r.value)&&r.value>=0&&r.displayValue===r.value.toLocaleString('en-US')));
 return categories.length?{...data,categories}:null;
}
export function attachTeamSeasonLeaders(feed,{now=Date.now()}={}){
 for(const game of feed.games||[]){
  delete game.seasonLeaders;
  const data=(feed.content?.matchupLeaders||[]).find(row=>row.gameId===game.id);
  if(data&&(data.schema==='position-season-v1'?validPositionSeasonLeaders({...game,seasonLeaders:data},{now}):validTeamSeasonLeaders({...game,seasonLeaders:data},{now})))game.seasonLeaders=structuredClone(data);
 }
}
