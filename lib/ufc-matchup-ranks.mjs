const DAY=24*60*60*1000;
const LABELS={FLW:'Flyweight',BW:'Bantamweight',FTW:'Featherweight',LW:'Lightweight',WW:'Welterweight',MW:'Middleweight',LHW:'Light Heavyweight',HW:'Heavyweight',WSW:"Women's Strawweight",WFLW:"Women's Flyweight",WBW:"Women's Bantamweight"};
const SOURCE='https://www.ufc.com/rankings';
const normal=v=>typeof v==='string'?v.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase():'';
const id=v=>/^\d{1,12}$/.test(String(v??''))?String(v):null;
const validTime=(time,now,maxAge)=>{const at=Date.parse(time);return Number.isFinite(at)&&Number.isFinite(now)&&at<=now&&now-at<=maxAge;};
export function ufcRankingProfile(team,resource,now=Date.now()){
 const p=resource?.data,teamId=id(team?.id),name=normal(team?.name);
 if(!teamId||id(p?.id)!==teamId||!name||![p.displayName,p.fullName].some(s=>normal(s)===name)||resource.error||resource.stale||!validTime(resource.fetchedAt,now,2*DAY))return null;
 const division=Object.keys(LABELS).find(k=>normal(LABELS[k])===normal(p.weightClass?.text));
 return division?{teamId,name:team.name,division,checkedAt:resource.fetchedAt}:null;
}
const eligible=g=>g?.league==='UFC'&&['scheduled','inprogress'].includes(g.status)&&g.provider==='ESPN'&&!g.sample&&!g.scoreboardStale&&!g.selectedSnapshot&&!g.displayFrozen&&!g.phaseUncertain&&!g.timeTbd&&(!g.ufcPhase||['prefight','round'].includes(g.ufcPhase))&&!/cancel|postpon|suspend|abandon/i.test(`${g.scheduleStatus||''} ${g.statusLabel||''}`)&&id(g.eventId)&&id(g.competitionId)&&g.id===`espn-UFC-${g.competitionId}`&&Number.isFinite(Date.parse(g.startsAt))&&g.teams?.length===2&&id(g.teams[0]?.id)&&id(g.teams[1]?.id)&&g.teams[0].id!==g.teams[1].id;
const profile=(team,now)=>{const d=team?.ufcRankingProfile;return d?.teamId===team.id&&d.name===team.name&&Object.hasOwn(LABELS,d.division)&&validTime(d.checkedAt,now,2*DAY)?d:null;};
export const needsUfcMatchupRanks=(games,now=Date.now())=>Array.isArray(games)&&games.some(g=>eligible(g)&&g.teams.some(t=>profile(t,now)));
export function ufcMatchupRankings(games,data,now=Date.now()){
 if(data?.kind!=='rankings'||data.category!=='rankingsMedia'||data.league!=='UFC'||data.status!=='ready'||data.source?.url!==SOURCE||data.refreshStatus==='failed'||!validTime(data.observedAt,now,7*DAY)||!Array.isArray(data.groups))return {};
 const groups=data.groups.filter(g=>Object.hasOwn(LABELS,g?.division)&&g.divisionName===LABELS[g.division]&&Array.isArray(g.rows));
 const rows=groups.flatMap(g=>g.rows.map(row=>({row,division:g.division})));
 const result={};
 for(const game of games||[])if(eligible(game)){
  const picks=[];
  for(const team of game.teams){
   const evidence=profile(team,now);if(!evidence)continue;
   const named=rows.filter(x=>normal(x.row?.name)===normal(team.name));
   // ESPN's matched ID/profile and a unique canonical UFC athlete row must
   // agree on the exact full name and active division. No surname/fuzzy join.
   if(new Set(named.map(x=>x.row.athleteId)).size!==1)continue;
   const inDivision=named.filter(x=>x.division===evidence.division);if(inDivision.length!==1)continue;
   const {row}=inDivision[0],slug=String(row.athleteId).match(/^ufc:([a-z0-9]+(?:-[a-z0-9]+)*)$/)?.[1];
   if(!slug||row.provider!=='ufc'||row.athleteUrl!==`https://www.ufc.com/athlete/${slug}`)continue;
   const champion=row.role==='champion'&&row.rank===null, contender=row.role==='contender'&&Number.isInteger(row.rank)&&row.rank>=1&&row.rank<=15;
   if(champion||contender)picks.push({teamId:team.id,athleteId:row.athleteId,eventId:game.eventId,competitionId:game.competitionId,startsAt:game.startsAt,division:LABELS[evidence.division],role:row.role,rank:row.rank,observedAt:data.observedAt});
  }
  if(picks.length)result[game.id]=picks;
 }
 return result;
}
