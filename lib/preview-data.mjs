import {officialFightTimeTarget} from './ufc-official-fight-time.mjs';
import {careerWinComparison} from './ufc-career.mjs';
// Pregame data has a separate contract: never copy these season/profile values
// into game.stats, liveDetails, or a live boxscore.
const text=value=>typeof value==='string'&&value.trim()?value.trim().slice(0,160):null;
const rows=value=>Array.isArray(value)?value:[];
const numeric=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
export function previewSeason(summary,game){
  const competition=rows(summary?.header?.competitions).find(c=>String(c?.id)===String(game.competitionId));
  const season=summary?.header?.season;
  // Use the selected event's explicit season, never the wall-clock year.
  if(!competition||competition.status?.type?.state!=='pre'||!Number.isInteger(season?.year)||![1,2,3].includes(season?.type))return null;
  return {year:season.year,type:season.type};
}
export function teamPreviewUrl(path,teamId,season){
  if(!/^(hockey\/nhl|football\/(nfl|college-football))$/.test(path)||!/^\d+$/.test(String(teamId))||!season)return null;
  return `https://site.api.espn.com/apis/site/v2/sports/${path}/teams/${teamId}/statistics?season=${season.year}&seasontype=${season.type}`;
}
function validSeason(data,team,season){
  // `season` in this endpoint is the provider's current season. Only
  // `requestedSeason` identifies the statistics returned for this request.
  return Boolean(season&&String(data?.team?.id)===String(team.id)&&data?.requestedSeason?.year===season.year&&data?.requestedSeason?.type===season.type&&Array.isArray(data?.results?.stats?.categories));
}
const numericDisplay=(value,{percent=false}={})=>{
 const shown=text(value);if(!shown||!/^\d+(?:\.\d+)?$/.test(shown))return null;
 const number=Number(shown);return Number.isFinite(number)&&number>=0&&(!percent||number<=100)?shown:null;
};
function stat(data,category,name,{percent=false}={}){
 const categories=rows(data?.results?.stats?.categories).filter(c=>c?.name===category);
 const matches=categories.length===1?rows(categories[0].stats).filter(s=>s?.name===name):[];
 const item=matches.length===1?matches[0]:null;
 return numeric(item?.value)!==null&&item.value>=0&&(!percent||item.value<=100)?numericDisplay(item.displayValue,{percent}):null;
}
export function verifiedPreviewSummary(summary,game,season){
 const header=summary?.header,competitions=rows(header?.competitions),competition=competitions[0],ids=rows(game?.teams).map(t=>String(t.id));
 if(game?.status!=='scheduled'||!['NFL','NHL'].includes(game.league)||String(header?.id)!==String(game.eventId)||header?.league?.abbreviation!==game.league||competitions.length!==1||String(competition?.id)!==String(game.competitionId)||competition?.status?.type?.state!=='pre'||competition.status.type.completed!==false||!Number.isInteger(season?.year)||![1,2,3].includes(season.type)||header.season?.year!==season.year||header.season?.type!==season.type||game.season&&(game.season.year!==season.year||game.season.type!==season.type)||ids.length!==2||new Set(ids).size!==2||ids.some(id=>!/^\d+$/.test(id)))return null;
 const competitors=rows(competition.competitors).map(c=>String(c?.team?.id)),teams=rows(summary?.boxscore?.teams);
 if(competitors.length!==2||new Set(competitors).size!==2||!ids.every(id=>competitors.includes(id))||teams.length!==2||!ids.every(id=>teams.filter(t=>String(t?.team?.id)===id).length===1))return null;
 return ids.map(id=>teams.find(t=>String(t.team.id)===id));
}
function summaryStat(team,name,{percent=false}={}){
 const matches=rows(team?.statistics).filter(s=>s?.name===name);
 return matches.length===1?numericDisplay(matches[0].displayValue,{percent}):null;
}
export function teamMatchupPreview(game,season,resources=[],summaryResource={}){
 const sameGameSeason=!game.season||game.season.year===season?.year&&game.season.type===season?.type;
 const data=game.teams.map((team,i)=>sameGameSeason&&validSeason(resources[i]?.data,team,season)?resources[i].data:null);
 const summary=verifiedPreviewSummary(summaryResource.data,game,season);
 const metadata=data.find(Boolean)?.requestedSeason;
 const seasonLabel=metadata?`${text(metadata.displayName)||season.year} ${text(metadata.name)||'season'}`:season?`${game.league==='NHL'?`${season.year-1}-${String(season.year).slice(-2)}`:season.year} ${({1:'Preseason',2:'Regular Season',3:'Postseason'})[season.type]}`:null;
 const teamRow=(label,category,name,options)=>({label,values:data.map(d=>stat(d,category,name,options))});
 const summaryRow=(label,name,options)=>({label,values:game.teams.map((_,i)=>summaryStat(summary?.[i],name,options))});
 // NHL team-statistics rates aggregate athlete values (including goalie save%).
 // Use the explicitly labeled team rates from the matching pregame summary.
 // No verified team save-percentage field is supplied there: omit that pair.
 const comparisons=game.league==='NHL'?[
  summaryRow('Goals / game','avgGoals'),
  summaryRow('Goals-against average','avgGoalsAgainst'),
  summaryRow('Shots / game','avgShots'),
  summaryRow('Power-play %','powerPlayPct',{percent:true}),
  summaryRow('Penalty-kill %','penaltyKillPct',{percent:true}),
  summaryRow('Shots allowed / game','avgShotsAgainst'),
 ]:[
  teamRow('Points / game','scoring','totalPointsPerGame'),
  teamRow('Passing yards / game','passing','passingYardsPerGame'),
  teamRow('Rushing yards / game','rushing','rushingYardsPerGame'),
  teamRow('Third-down conversion %','miscellaneous','thirdDownConvPct',{percent:true}),
  ...(game.league==='NFL'?[
   summary?teamRow('Red-zone TD %','miscellaneous','redzoneTouchdownPct',{percent:true}):{label:'Red-zone TD %',values:[null,null]},
   summaryRow('Points allowed / game','totalPointsPerGameAllowed'),
   summaryRow('Yards allowed / game','yardsPerGameAllowed'),
  ]:[]),
 ];
 return {title:'Matchup Preview',kind:'season',seasonLabel,scope:'Season statistics',
  rows:[{label:'Record',values:game.teams.map(t=>text(t.record))},...comparisons].filter(row=>row.values.length===2&&row.values.every(value=>value!==null)),
  note:'Records are reported by the matchup feed. Comparisons are season statistics, not game totals. Pairs unavailable for either team are omitted.',
  fetchedAt:[...resources,summaryResource].map(r=>r?.fetchedAt).filter(Boolean).sort()[0]||null,
  stale:Boolean(game.scoreboardStale)||resources.some(r=>r?.stale)||data.some(d=>!d)||Boolean(summaryResource.stale)};
}
export function fighterMatchupPreview(game,resources=[],careerResources=[],careerHistories=[],officialTimes=[]){
  const data=game.teams.map((t,i)=>String(resources[i]?.data?.id)===String(t.id)?resources[i].data:null);
  return {title:'Matchup Preview',kind:'fighters',seasonLabel:null,scope:'Fighter profiles',
    winTypes:careerWinComparison(game,careerResources,careerHistories),
    fighterProfiles:data.map((d,i)=>({id:String(game.teams[i].id),country:text(d?.citizenship),division:text(d?.weightClass?.text)})),
    tape:[{label:'Age',values:data.map(d=>numeric(d?.age)!==null&&d.age>0?String(d.age):null)},
      {label:'Height',values:data.map(d=>text(d?.displayHeight))},
      {label:'Weight',values:data.map(d=>text(d?.displayWeight))},
      {label:'Reach',values:data.map(d=>text(d?.displayReach))},
      {label:'Avg. fight time',source:'ufc-official-athlete',values:data.map((d,i)=>{
        const target=officialFightTimeTarget(game.teams[i],d),item=officialTimes[i];
        return target&&!item?.error&&!item?.stale&&item?.data?.id===target.id&&item.data.birthDate===target.birthDate
          &&item.data.source===new URL(target.path,target.url).href?text(item.data.value):null;
      })},
      {label:'Stance',values:data.map(d=>text(d?.stance?.text))}],
    rows:[{label:'Record',values:game.teams.map(t=>text(t.record))},
      {label:'Age',values:data.map(d=>numeric(d?.age)!==null&&d.age>0?String(d.age):null)},
      {label:'Height',values:data.map(d=>text(d?.displayHeight))},
      {label:'Reach',values:data.map(d=>text(d?.displayReach))},
      {label:'Stance',values:data.map(d=>text(d?.stance?.text))}],
    note:'Records are reported by the matchup feed. Age, height, reach and stance are athlete-profile values, not bout statistics. Average fight time, when shown, is from the official UFC athlete profile. Unavailable values are not zero.',
    fetchedAt:resources.map(r=>r?.fetchedAt).filter(Boolean).sort()[0]||null,
    stale:Boolean(game.scoreboardStale)||resources.some(r=>r?.stale)||data.some(d=>!d)};
}
