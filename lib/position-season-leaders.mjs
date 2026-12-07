import {safeHeadshot} from './images.mjs';
import {watchStarterIds} from './projected-lineups.mjs';
const paths={NFL:['football','nfl'],NCAAF:['football','college-football'],NHL:['hockey','nhl']};
const list=x=>Array.isArray(x)?x:[];
const id=x=>/^\d{1,12}$/.test(String(x??''))?String(x):null;
const name=x=>typeof x==='string'&&x.trim()&&x.length<=120?x.trim():null;
const phase=x=>({1:'Preseason',2:'Regular Season',3:'Postseason'}[x]);
const field=(group,id,label,format='count')=>({group,id,label,format});
const football=[
 {id:'qb',label:'Quarterback',positions:['QB'],rank:'passingYards',group:'passing',selection:'Passing yards leader',stats:[field('passing','passingYards','Passing yards'),field('passing','passingTouchdowns','Passing TD'),field('passing','interceptions','Interceptions'),field('passing','completionPct','Completion %','pct'),field('passing','QBRating','Passer rating','decimal')]},
 {id:'rb',label:'Running back',positions:['RB'],rank:'rushingYards',group:'rushing',selection:'Rushing yards leader',stats:[field('rushing','rushingYards','Rushing yards'),field('rushing','rushingTouchdowns','Rushing TD'),field('rushing','rushingAttempts','Carries'),field('rushing','yardsPerRushAttempt','Yards / carry','decimal')]},
 {id:'wr',label:'Wide receiver',positions:['WR'],rank:'receivingYards',group:'receiving',selection:'Receiving yards leader',stats:[field('receiving','receivingYards','Receiving yards'),field('receiving','receptions','Receptions'),field('receiving','receivingTouchdowns','Receiving TD'),field('receiving','yardsPerReception','Yards / catch','decimal')]}
];
// NFL-only additions use exact ESPN team-season category/name pairs.
// College football retains its existing, separately scoped set of metrics.
const nflExtras={
 qb:[field('rushing','rushingYards','Rushing yards')],
 rb:[field('receiving','receivingYards','Receiving yards'),field('receiving','receptions','Receptions')],
 wr:[field('receiving','receivingTargets','Targets'),field('receiving','receivingYardsAfterCatch','Yards after catch')]
};
const nfl=football.map(panel=>({...panel,stats:[...panel.stats,...nflExtras[panel.id]]}));
const skater=[field('offensive','points','Points'),field('offensive','goals','Goals'),field('offensive','assists','Assists')];
export const POSITION_PANELS={NFL:nfl,NCAAF:football,NHL:[
 {id:'forward',label:'Forward',positions:['C','LW','RW','F'],rank:'points',group:'offensive',selection:'Forward points leader',stats:[...skater,field('offensive','shotsTotal','Shots')]},
 {id:'defense',label:'Defenseman',positions:['D'],rank:'points',group:'offensive',selection:'Defense points leader',stats:[...skater,field('defensive','blockedShots','Blocks'),field('general','timeOnIcePerGame','Avg. ice time','time')]},
 {id:'goalie',label:'Goalie',positions:['G'],rank:'gameStarted',group:'general',selection:'Most starts · ice time tiebreak',stats:[field('general','wins','Wins'),field('defensive','savePct','Save %','save'),field('defensive','avgGoalsAgainst','Goals against avg.','gaa'),field('defensive','shutouts','Shutouts')]}
]};
export function positionSourceUrls(game,teamId,athleteId){
 const p=paths[game?.league],s=game?.season;if(!p||!Number.isInteger(s?.year)||s.year<2000||s.year>2100||!phase(s.type)||!id(teamId))return null;
 const base=`https://sports.core.api.espn.com/v2/sports/${p[0]}/leagues/${p[1]}/seasons/${s.year}`,team=`${base}/types/${s.type}/teams/${teamId}`;
 return {base,team:`${base}/teams/${teamId}`,leaders:`${team}/leaders?limit=1000`,roster:`https://site.api.espn.com/apis/site/v2/sports/${p.join('/')}/teams/${teamId}/roster?season=${s.year}`,...(id(athleteId)?{profile:`${base}/athletes/${athleteId}`,statistics:`${team}/athletes/${athleteId}/statistics/0`}:{})};
}
function sameRef(ref,expected){try{const u=new URL(ref),v=new URL(expected);return ['http:','https:'].includes(u.protocol)&&u.hostname===v.hostname&&!u.port&&!u.username&&!u.password&&!u.hash&&u.pathname===v.pathname&&[...u.searchParams].every(([k,v])=>['lang','region','limit'].includes(k)&&/^[a-z0-9-]+$/i.test(v));}catch{return false;}}
function athleteId(ref,base){try{const u=new URL(ref),v=new URL(base),m=u.pathname.match(/\/athletes\/(\d{1,12})$/);return m&&sameRef(ref,`${v.href}/athletes/${m[1]}`)?m[1]:null;}catch{return null;}}
export function verifyPositionMatchup(raw,game,season){
 const h=raw?.header,c=list(h?.competitions),ids=list(game?.teams).map(t=>id(t?.id));
 if(!paths[game?.league]||game.status!=='scheduled'||!id(game.eventId)||String(h?.id)!==String(game.eventId)||h?.league?.abbreviation!==game.league||c.length!==1||String(c[0]?.id)!==String(game.competitionId)||c[0]?.status?.type?.state!=='pre'||c[0]?.status?.type?.completed!==false||ids.length!==2||ids.some(x=>!x)||ids[0]===ids[1]||!Number.isInteger(season?.year)||!phase(season?.type)||h.season?.year!==season.year||h.season?.type!==season.type||game.season?.year!==season.year||game.season?.type!==season.type)throw Error('Unverified positional season matchup.');
 // The current college picker/catalog covers FBS. Unknown divisions cannot
 // borrow FBS safety evidence. Conference IDs verified in ESPN standings.
 if(game.league==='NCAAF'&&c[0].competitors.some(x=>!['151','1','4','5','12','18','15','17','9','8','37','167','168'].includes(String(x.team?.groups?.id))))throw Error('College division safety coverage is unverified.');
 const opponents=list(c[0].competitors).map(x=>id(x.team?.id));if(opponents.length!==2||new Set(opponents).size!==2||!ids.every(x=>opponents.includes(x)))throw Error('Positional leader teams do not match.');
 return ids;
}
function ranking(raw,game,teamId,panel){
 const urls=positionSourceUrls(game,teamId);if(!sameRef(raw?.$ref,urls.leaders))return null;
 const groups=list(raw.categories).filter(c=>c?.name===panel.rank);if(groups.length!==1)return null;
 const rows=list(groups[0].leaders),seen=new Set();let previous=Infinity;
 if(!rows.length||rows.length>=1000)return null;
 for(const row of rows){const aid=athleteId(row?.athlete?.$ref,urls.base),u=positionSourceUrls(game,teamId,aid);if(!aid||seen.has(aid)||typeof row.value!=='number'||!Number.isSafeInteger(row.value)||row.value>previous||!sameRef(row.team?.$ref,urls.team)||!sameRef(row.statistics?.$ref,u.statistics))return null;seen.add(aid);previous=row.value;}
 return rows.map(r=>({...r,athleteId:athleteId(r.athlete.$ref,urls.base)}));
}
function profile(raw,game,teamId,aid){const u=positionSourceUrls(game,teamId,aid);if(!raw||id(raw.id)!==aid||!sameRef(raw.$ref,u.profile)||!name(raw.displayName)||!name(raw.position?.abbreviation))return null;return {athleteId:aid,name:name(raw.displayName),position:raw.position.abbreviation,image:safeHeadshot(raw.headshot?.href)||null,currentTeam:sameRef(raw.team?.$ref,u.team)};}
function statValue(raw,game,teamId,aid,group,key){
 const u=positionSourceUrls(game,teamId,aid);if(!sameRef(raw?.$ref,u.statistics)||!sameRef(raw.season?.$ref,u.base)||!sameRef(raw.athlete?.$ref,u.profile)||String(raw.splits?.id)!=='0')return null;
 const groups=list(raw.splits?.categories).filter(c=>c?.name===group);if(groups.length!==1)return null;
 const found=list(groups[0].stats).filter(s=>s?.name===key);return found.length===1&&typeof found[0].value==='number'&&Number.isFinite(found[0].value)?found[0].value:null;
}
function validValue(v,s){return typeof v==='number'&&Number.isFinite(v)&&(s.format!=='count'||Number.isSafeInteger(v))&&(v>=0||/Yards$|yardsPer/.test(s.id)||s.id==='receivingYardsAfterCatch'||s.id==='QBRating')&&(s.format!=='pct'||v<=100)&&(s.format!=='save'||v<=1);}
function display(v,s){if(v===null)return null;if(s.format==='time'){const n=Math.floor(v);return `${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`;}if(s.format==='save')return v.toFixed(3).replace(/^0\./,'.');if(s.format==='pct')return v.toFixed(1)+'%';if(s.format==='decimal'||s.format==='gaa')return v.toFixed(s.format==='gaa'?2:1);return v.toLocaleString('en-US');}
function goalieCandidates(bundle,game,teamId){
 const r=bundle.roster;if(r?.status!=='success'||id(r.team?.id)!==teamId||r.season?.year!==game.season.year||r.season?.type!==game.season.type||!Array.isArray(r.athletes)||r.athletes.some(g=>!Array.isArray(g.items)))return null;
 const all=r.athletes.flatMap(g=>list(g.items));if(!all.length||all.some(a=>!id(a.id)||!name(a.position?.abbreviation))||new Set(all.map(a=>id(a.id))).size!==all.length)return null;
 const goalies=all.filter(a=>a.position.abbreviation==='G');if(!goalies.length||goalies.length>12)return null;
 return goalies.map(a=>String(a.id));
}
function selectRow(bundle,game,teamId,panel){
 let candidates=[];
 if(panel.id==='goalie'){
  const ids=goalieCandidates(bundle,game,teamId);if(!ids)return null;
  for(const aid of ids){const p=profile(bundle.profiles?.[aid],game,teamId,aid),raw=bundle.statistics?.[aid],value=statValue(raw,game,teamId,aid,'general','gameStarted'),ice=statValue(raw,game,teamId,aid,'general','timeOnIce');if(!p||!p.currentTeam||p.position!=='G'||!Number.isSafeInteger(value)||value<0||!Number.isFinite(ice)||ice<0)return null;candidates.push({...p,value,ice});}
  candidates.sort((a,b)=>b.value-a.value||b.ice-a.ice||a.athleteId.localeCompare(b.athleteId));
 }else{
  const ranked=ranking(bundle.leaders,game,teamId,panel);if(!ranked)return null;
  for(const r of ranked){if(candidates.length&&r.value<candidates[0].value)break;const p=profile(bundle.profiles?.[r.athleteId],game,teamId,r.athleteId);if(!p)return null;if(p.currentTeam&&panel.positions.includes(p.position))candidates.push({...p,value:r.value});}
 }
 const winner=candidates[0];if(!winner||winner.value<=0)return null;
 return playerRow(bundle,game,teamId,panel,winner,candidates);
}
function playerRow(bundle,game,teamId,panel,winner,candidates){
 const raw=bundle.statistics?.[winner.athleteId],value=statValue(raw,game,teamId,winner.athleteId,panel.group,panel.rank);if(value!==winner.value)return null;
 const stats=panel.stats.map(s=>{const n=statValue(raw,game,teamId,winner.athleteId,s.group,s.id),value=validValue(n,s)?n:null;return {id:s.id,label:s.label,value,displayValue:display(value,s)};});
 // Missing secondary stats stay explicitly unavailable, never coerced to zero.
 return {teamId,athleteId:winner.athleteId,name:winner.name,position:winner.position,image:winner.image,value,displayValue:value.toLocaleString('en-US'),selection:{stat:panel.rank,label:panel.selection,value},tied:candidates.filter(c=>c.value===value&&(panel.id!=='goalie'||c.ice===winner.ice)).length>1,stats,source:{profile:positionSourceUrls(game,teamId,winner.athleteId).profile,statistics:positionSourceUrls(game,teamId,winner.athleteId).statistics}};
}
function selectProjection(bundle,game,teamId,panel,eligible){
 if(!eligible.length)return null;
 const candidates=eligible.map(aid=>{
  const p=profile(bundle.profiles?.[aid],game,teamId,aid);
  const value=statValue(bundle.statistics?.[aid],game,teamId,aid,panel.group,panel.rank);
  return p?.currentTeam&&panel.positions.includes(p.position)&&validValue(value,{id:panel.rank,format:'count'})?{...p,value}:null;
 });
 if(candidates.some(c=>!c))return null;
 candidates.sort((a,b)=>b.value-a.value||a.athleteId.localeCompare(b.athleteId));
 if(candidates[0].value<=0)return null;
 const row=playerRow(bundle,game,teamId,panel,candidates[0],candidates);
 return row?{...row,eligible:[...eligible].sort()}:null;
}
export function positionProjectionKey(game,now){
 return JSON.stringify((POSITION_PANELS[game.league]||[]).map(p=>[0,1].map(i=>watchStarterIds(game,p.id,i,now).sort())));
}
export function normalizePositionSeasonLeaders(raw,game,{season,fetchedAt,url,now}={}){
 const ids=verifyPositionMatchup(raw?.summary,game,season),categories=[];
 if(url!==`https://site.api.espn.com/apis/site/v2/sports/${paths[game.league].join('/')}/summary?event=${game.eventId}`)throw Error('Unverified positional source URL.');
 for(const panel of POSITION_PANELS[game.league]){
  const rows=[],projections=[];
  for(const [i,teamId] of ids.entries()){
   const bundles=list(raw.teams).filter(t=>t?.teamId===teamId),bundle=bundles.length===1?bundles[0]:null;
   rows.push(bundle?selectRow(bundle,game,teamId,panel):null);
   projections.push(bundle&&Number.isFinite(now)?selectProjection(bundle,game,teamId,panel,watchStarterIds(game,panel.id,i,now)):null);
  }
  const effective=rows.map((row,i)=>projections[i]||row);
  if(effective.every(Boolean)&&effective[0].athleteId!==effective[1].athleteId)categories.push({id:panel.id,label:panel.label,rows,...(projections.some(Boolean)?{projections}:{})});
 }
 if(!categories.length)throw Error('No verified positional season panels are available.');
 return {id:`matchup-leaders:${game.id}`,kind:'matchup-leaders',schema:'position-season-v1',gameId:game.id,eventId:String(game.eventId),league:game.league,teamIds:ids,season:{year:season.year,type:season.type,label:`${game.league==='NHL'?`${season.year-1}–${String(season.year).slice(-2)}`:season.year} ${phase(season.type)}`},categories,source:{name:'ESPN',url},fetchedAt,status:'ready',note:'Position leaders by season statistics for this team, not confirmed starters. Acquired during a verified quiet league window.'};
}
export function validPositionSeasonLeaders(game,{now=Date.now()}={}){
 const d=game?.seasonLeaders,panels=POSITION_PANELS[game?.league],ids=list(game?.teams).map(t=>String(t?.id)),clock=now-(game?.status==='scheduled'?0:Math.min(120,Math.max(0,game?.displayDelaySeconds||0))*1000),f=Date.parse(d?.fetchedAt),s=Date.parse(d?.safeAt),path=paths[game?.league];
 if(!panels||!Number.isFinite(now)||game.sample||game.displayFrozen||game.scoreboardStale||game.statsStale||game.preview?.stale||d?.schema!=='position-season-v1'||d.kind!=='matchup-leaders'||!['ready','held'].includes(d.status)||d.gameId!==game.id||d.eventId!==String(game.eventId)||d.league!==game.league||d.season?.year!==game.season?.year||d.season?.type!==game.season?.type||!phase(d.season?.type)||d.source?.name!=='ESPN'||d.source.url!==`https://site.api.espn.com/apis/site/v2/sports/${path.join('/')}/summary?event=${game.eventId}`||!Number.isFinite(f)||!Number.isFinite(s)||f>s||s>clock||clock-f>172800000||ids.length!==2||ids.some(x=>!id(x))||ids[0]===ids[1]||JSON.stringify(ids)!==JSON.stringify(d.teamIds))return null;
 const categories=list(d.categories).filter(c=>{
  const p=panels.find(p=>p.id===c?.id);
  return p&&c.label===p.label&&list(d.categories).filter(x=>x?.id===c.id).length===1&&positionWatchRows(c,game,{now}).length===2;
 });
 return categories.length?{...d,categories}:null;
}
// A projected choice is valid only while its exact verified pool remains.
export function positionWatchRows(c,game,{now=Date.now()}={}){
 const p=POSITION_PANELS[game.league]?.find(p=>p.id===c.id);
 if(!p||list(c.rows).length!==2)return [];
 const rows=c.rows.map((fallback,i)=>{
  const candidate=c.projections?.[i],eligible=watchStarterIds(game,p.id,i,now).sort();
  if(eligible.length&&rowOK(candidate,i,p,game)&&eligible.includes(candidate.athleteId)&&JSON.stringify(eligible)===JSON.stringify(candidate.eligible))
   return {...candidate,watchProvenance:'Projected starter'};
  return rowOK(fallback,i,p,game)?{...fallback,watchProvenance:null}:null;
 });
 return rows.every(Boolean)&&rows[0].athleteId!==rows[1].athleteId?rows:[];
}
function rowOK(r,i,p,game){
 const teamId=String(game.teams?.[i]?.id||''),u=positionSourceUrls(game,teamId,r?.athleteId);
 return r&&u&&r.teamId===teamId&&id(r.athleteId)&&name(r.name)&&p.positions.includes(r.position)&&(!r.image||safeHeadshot(r.image)===r.image)&&Number.isSafeInteger(r.value)&&r.value>0&&r.displayValue===r.value.toLocaleString('en-US')&&r.selection?.stat===p.rank&&r.selection?.label===p.selection&&r.selection?.value===r.value&&r.source?.profile===u.profile&&r.source?.statistics===u.statistics&&list(r.stats).length===p.stats.length&&p.stats.every((def,j)=>{
  const st=r.stats[j];return st?.id===def.id&&st.label===def.label&&(st.value===null?st.displayValue===null:validValue(st.value,def)&&st.displayValue===display(st.value,def));
 });
}
// Every request shares the existing provider deadline/backoff. Never follow an
// untrusted $ref: requests use locally constructed, exact season/team paths.
export async function acquirePositionSeasonLeaders(summary,game,{resource,season,since,now,deadline,url,fetchedAt,stillSafe,sourceMaxAgeMs=45000,sourceTtlMs=30000}){
 const ids=verifyPositionMatchup(summary,game,season),raw={summary,teams:[]},times=[Date.parse(fetchedAt)],failed=new Set(),blockedHosts=new Set();let count=0;
 const read=async (target,limit=deadline)=>{
  const host=new URL(target).hostname;
  if(failed.has(target)||blockedHosts.has(host)||++count>64||Date.now()>=limit||!stillSafe())throw Error('Positional source budget or safety window expired.');
  try{const r=await resource(target,sourceTtlMs,{deadline:limit}),t=Date.parse(r?.fetchedAt);
   if(r?.error)throw Error(r.error);
   if(r?.stale||!Number.isFinite(t)||t<since||t>now()||now()-t>sourceMaxAgeMs||!stillSafe())throw Error('Fresh positional source proof is unavailable.');
   times.push(t);return r.data;
  }catch(error){failed.add(target);if(/\b(?:401|403)\b|access denied|host blocked/i.test(error?.message||''))blockedHosts.add(host);throw error;}
 };
 await Promise.all(ids.map(async teamId=>{
  const u=positionSourceUrls(game,teamId),bundle={teamId,profiles:{},statistics:{}};raw.teams.push(bundle);
  try{bundle.leaders=await read(u.leaders);}catch{}
  const getProfile=async aid=>bundle.profiles[aid]??=(await read(positionSourceUrls(game,teamId,aid).profile));
  for(const p of POSITION_PANELS[game.league].filter(p=>p.id!=='goalie')){try{
   const ranked=ranking(bundle.leaders,game,teamId,p);if(!ranked)continue;let chosen=null;
   for(const r of ranked){if(chosen!==null&&r.value<chosen)break;const a=profile(await getProfile(r.athleteId),game,teamId,r.athleteId);if(!a)break;if(a.currentTeam&&p.positions.includes(a.position)){chosen=r.value;bundle.statistics[r.athleteId]??=await read(positionSourceUrls(game,teamId,r.athleteId).statistics);}}
  }catch{}}
  if(game.league==='NHL'){try{
   bundle.roster=await read(u.roster);for(const aid of goalieCandidates(bundle,game,teamId)||[]){await getProfile(aid);bundle.statistics[aid]??=await read(positionSourceUrls(game,teamId,aid).statistics);}
  }catch{}}
 }));
 // Protect the fallback first. Additional starter-only lookups use the same
 // two lanes, 64-request ceiling, and an optional 1.5-second subdeadline.
 const starterDeadline=Math.min(deadline,Date.now()+1500);
 await Promise.all(raw.teams.map(async bundle=>{
  const {teamId}=bundle,side=ids.indexOf(teamId);
  for(const p of POSITION_PANELS[game.league]){
   for(const aid of watchStarterIds(game,p.id,side,now())){
    if(Date.now()>=starterDeadline||!stillSafe())return;
    try{
     const u=positionSourceUrls(game,teamId,aid);
     bundle.profiles[aid]??=await read(u.profile,starterDeadline);
     const a=profile(bundle.profiles[aid],game,teamId,aid);
     if(a?.currentTeam&&p.positions.includes(a.position))bundle.statistics[aid]??=await read(u.statistics,starterDeadline);
    }catch{}
   }
  }
 }));
 if(!stillSafe())throw Error('League safety changed during player requests.');
 return normalizePositionSeasonLeaders(raw,game,{season,url,fetchedAt:new Date(Math.min(...times)).toISOString(),now:now()});
}
