import {NHL_LINEUP_SOURCE,NHL_LINEUP_TTL,NFL_LINEUP_TTL,LINEUP_ROSTER_TTL,lineupRosterUrl,nflDepthUrl,projectNflLineup,projectNhlLineup,readNhlLineupArticle,
  COLLEGE_DEPTH_INDEX,COLLEGE_DEPTH_TTL,COLLEGE_BOX_TTL,COLLEGE_SCHEDULE_TTL,expansionLineupGame,nbaDepthUrl,projectNbaLineup,
  collegeHoopsScheduleUrl,collegeHoopsBoxUrl,lastCollegeHoopsGame,projectCollegeHoopsLineup,
  readCollegeDepthIndex,collegeDepthTarget,readCollegeDepthChart,projectCollegeFootballLineup} from './projected-lineups.mjs';
import {BoxingMoneylineFeed} from './boxing-moneyline.mjs';
import {BoxingCardIntake,readBoxingGames} from './boxing-curated.mjs';
import {basketballLive,basketballPeriod,basketballPreview,isBasketball} from './basketball.mjs';
import {ufcRankingProfile} from './ufc-matchup-ranks.mjs';
import {normalizeFootballTimeouts} from './football-timeouts.mjs';
import {controllerUfcWindow} from './controller-games.mjs';
import {normalizeCelebrationPalette,normalizeMarchMadnessSeeds} from './team-final.mjs';
import teamCatalog from './team-catalog.json' with {type:'json'};
import {TeamPreGameOdds,teamPreGameQuote} from './team-prefight-odds.mjs';
import {FootballScorerLookup,FOOTBALL_SCORER_BUDGET_MS,FOOTBALL_SCORER_MAX_PER_UPDATE} from './football-scorer.mjs';
import {UfcPreFightOdds} from './ufc-prefight-odds.mjs';
import {ufcPhase,UfcStartGuard} from './ufc-phase.mjs';
import {ufcPrefightPageUrl,readUfcPrefightPage,fightcenterPreFightOdds,UFC_PREFIGHT_PAGE_TTL} from './ufc-prefight-source.mjs';
import {normalizeUfcResult,ufcResultAwaitingMethod,ufcResultRecovery} from './ufc-winner.mjs';
import {normalizePreviewVenue} from './preview-background.mjs';
import {favoriteLeagues} from './favorites.mjs';
import {officialFightTimeTarget,readOfficialFightTime,UFC_FIGHT_TIME_TTL} from './ufc-official-fight-time.mjs';
import {fighterRecordUrl,fighterHistoryUrl,readFighterHistory} from './ufc-career.mjs';
import {normalizeTeamOdds,normalizeUFCOdds} from './odds.mjs';
import {SelectionPool,FAVORITE_LOOKAHEAD_DAYS} from './selection-pool.mjs';
import {manualIds} from './rotation.mjs';
import {previewSeason,teamPreviewUrl,teamMatchupPreview,fighterMatchupPreview} from './preview-data.mjs';
import {CardSelection,ownsSelection} from './card-selection.mjs';
import {normalizeBroadcasts} from './broadcasts.mjs';
import {emptyLiveDetails,normalizeLiveDetails,normalizeFootballSituation} from './live-data.mjs';
import {selectGame} from './model.mjs';
import {scheduleWindow,upcomingGames,upcomingWindow,mergeScheduleWindows} from './schedule.mjs';
import {normalizeBasketballConference,normalizeCollegeConference,safeHeadshot,safeTeamLogo,safeTeamColor} from './images.mjs';
export {safeHeadshot,safeTeamLogo} from './images.mjs';
export const ESPN_PATHS={NFL:'football/nfl',NHL:'hockey/nhl',NCAAF:'football/college-football',UFC:'mma/ufc',NBA:'basketball/nba',NCAAB:'basketball/mens-college-basketball'};
export const LIVE_CACHE_MS=5000, ACTIVE_CACHE_MS=30000, SCHEDULE_CACHE_MS=900000;
const site='https://site.api.espn.com/apis/site/v2/sports/';
const core='https://sports.core.api.espn.com/v2/sports/';
const shiftDate=(date,offset)=>{const value=new Date(date+'T12:00:00Z');value.setUTCDate(value.getUTCDate()+offset);return value.toISOString().slice(0,10);};
export function scoreboardRequests(league,window,nowMillis=Date.now()){
  const path=ESPN_PATHS[league];if(!path)throw new Error('Unsupported league.');
  const dates=[shiftDate(window.startDate,-1),...window.days,shiftDate(window.endDate,1)];
  const compact=date=>date.replaceAll('-',''), extra=league==='NCAAF'?'&groups=80':league==='NCAAB'?'&groups=50':'';
  if(league==='UFC')return [{league,date:null,ttl:ACTIVE_CACHE_MS,url:`${site}${path}/scoreboard?dates=${compact(dates[0])}-${compact(dates.at(-1))}&limit=1000`}];
  // The team-sport endpoints reject our multi-day ranges with HTTP 400.
  // Single-day requests are supported. Padding handles provider/local time zones.
  const today=new Date(nowMillis).toISOString().slice(0,10);
  return dates.map(date=>({league,date,ttl:date>=shiftDate(today,-1)&&date<=shiftDate(today,1)?ACTIVE_CACHE_MS:SCHEDULE_CACHE_MS,url:`${site}${path}/scoreboard?dates=${compact(date)}&limit=1000${extra}`}));
}
async function mapLimited(items,limit,worker){
  const results=new Array(items.length);let index=0;
  await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{for(;;){const i=index++;if(i>=items.length)return;results[i]=await worker(items[i]);}}));
  return results;
}
const number=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))?null:Number(v);
const numericId=v=>/^\d+$/.test(String(v))?String(v):null;
export function normalizeScoringSituation(s,teams,fetchedAt){
  if(!s||typeof s!=='object')return null;
  const owner=String(s.possession?.id??s.possession??'');
  if(!teams.some(t=>t.id===owner))return null;
  let yards=typeof s.yardsToEndzone==='number'&&Number.isFinite(s.yardsToEndzone)?s.yardsToEndzone:null;
  // possessionText is explicit field-side evidence, unlike yardLine.
  if(yards===null&&typeof s.possessionText==='string'){
    const match=s.possessionText.trim().match(/^([A-Z0-9]{2,5})\s+(\d{1,2})$/i);
    const side=match&&teams.find(t=>t.code.toUpperCase()===match[1].toUpperCase());
    if(side&&Number(match[2])<=50)yards=side.id===owner?100-Number(match[2]):Number(match[2]);
  }
  if(yards!==null&&(yards<0||yards>100))return null;
  if(s.isRedZone===false&&yards!==null&&yards>0&&yards<=20)return null;
  return {possessionTeamId:owner,yardsToEndzone:yards,isRedZone:s.isRedZone===true,fetchedAt};
}
// Retain explicit completion evidence separately from presentation status.
// A UFC card must be final at both event and every reported bout level. Missing
// or malformed bouts fail closed; start/endDate and round clocks are not endings.
const terminalCancellation=type=>/cancel|abandon/i.test(`${type?.name||''} ${type?.description||''}`);
const confirmedFinal=type=>type?.state==='post'&&type?.completed===true&&!/cancel|postpon|suspend|abandon|delay/i.test(`${type?.name||''} ${type?.description||''}`);
function cardCompletion(event){
  const rows=event.competitions,ids=Array.isArray(rows)?rows.map(c=>numericId(c?.id)):[];
  const valid=ids.length>0&&ids.length<=100&&ids.every(Boolean)&&new Set(ids).size===ids.length&&rows.every(c=>c?.competitors?.length===2);
  const types=valid?rows.map(c=>c.status?.type):[];
  return {boutIds:valid?ids:[],incomplete:!valid,confirmed:valid&&confirmedFinal(event.status?.type)&&types.some(confirmedFinal)&&types.every(type=>confirmedFinal(type)||terminalCancellation(type))};
}
// Team naming metadata is identity-bound and only consumed by the live header.
// The existing directory is a fallback; no arbitrary name splitting or request.
export function normalizeHeaderTeamName(team,league,competitorId){
 const clean=v=>typeof v==='string'&&v.trim().length<=100?v.trim().replace(/\s+/g,' '):'';
 const name=clean(team?.displayName),tid=String(competitorId||'');
 if(!['NFL','NHL','NCAAF','NBA','NCAAB'].includes(league)||!/^\d+$/.test(tid)||String(team?.id)!==tid||!name)return null;
 const valid=(location,nickname)=>location&&nickname&&location.toLowerCase()!==nickname.toLowerCase()&&`${location} ${nickname}`.toLowerCase()===name.toLowerCase();
 const location=clean(team.location),nickname=clean(team.name);
 if(valid(location,nickname))return {teamId:tid,league,fullName:name,location,nickname,source:'espn-scoreboard'};
 const rows=teamCatalog.teams.filter(t=>t.provider==='espn'&&t.league===league&&t.id===tid&&clean(t.name).toLowerCase()===name.toLowerCase());
 if(rows.length===1&&valid(clean(rows[0].location),clean(rows[0].nickname)))return {teamId:tid,league,fullName:name,location:clean(rows[0].location),nickname:clean(rows[0].nickname),source:'espn-catalog'};
 return null;
}
export function normalizeScoreboard(raw,league,fetchedAt,now=Date.now()){
  if(isBasketball(league)&&!raw?.leagues?.some(x=>x?.abbreviation===(league==='NBA'?'NBA':'NCAAM')))throw Error('Unverified basketball scoreboard league.');
  const games=[];
  for(const event of raw.events||[])for(const c of event.competitions||[]){
    if(!numericId(event.id)||!numericId(c.id)||c.competitors?.length!==2)continue;
    const status=c.status||event.status||{}, type=status.type||{};
    const order=[...c.competitors].sort((a,b)=>league==='UFC'?(a.order||0)-(b.order||0):(a.homeAway==='away'?-1:b.homeAway==='away'?1:0));
    const teams=order.map((x,i)=>({id:String(x.id),homeAway:['home','away'].includes(x.homeAway)?x.homeAway:null,name:league==='UFC'?(x.athlete?.displayName||x.athlete?.fullName||'Unknown fighter'):(x.team?.displayName||x.team?.name||'Unknown team'),...(league!=='UFC'?{headerName:normalizeHeaderTeamName(x.team,league,x.id),celebrationPalette:normalizeCelebrationPalette(x.team,league,x.id)}:{}),code:league==='UFC'?(x.athlete?.shortName||x.athlete?.displayName||'?'):(x.team?.abbreviation||'?'),score:league==='UFC'?null:number(x.score),color:safeTeamColor(x.team?.color,i===0?'#7ba8ff':'#f97478'),winner:Boolean(x.winner),record:x.records?.find(r=>r.type==='total')?.summary||'',...(league==='NCAAB'&&Number.isInteger(x.curatedRank?.current)&&x.curatedRank.current>=1&&x.curatedRank.current<=25?{rank:x.curatedRank.current}:{}),image:safeHeadshot(x.athlete?.headshot?.href),logo:league==='UFC'?null:[x.team?.logo,...(Array.isArray(x.team?.logos)?x.team.logos:[]).map(l=>l?.href)].map(safeTeamLogo).find(Boolean)||null}));
    if(league==='NCAAF')for(let i=0;i<teams.length;i++){const c=normalizeCollegeConference(order[i].team,order[i].id,event.season);if(c)teams[i].footballConference=c;}
    if(league==='NCAAB')for(let i=0;i<teams.length;i++){const mark=normalizeBasketballConference(order[i].team,teams[i].id);if(mark)teams[i].basketballConference=mark;}
    const phase=league==='UFC'?ufcPhase(status):null;
    const state=phase?.status||(type.completed||type.state==='post'?'final':type.state==='in'?'inprogress':'scheduled');
    if(state==='scheduled')for(const team of teams){team.score=null;if(league==='UFC'){team.winner=false;if(phase.proof==='unconfirmed')team.record='';}}
    const clock=typeof status.displayClock==='string'&&/^\d{1,3}:\d{2}$/.test(status.displayClock)&&state!=='scheduled'?status.displayClock:null;
    const period=number(status.period);
    games.push({id:`espn-${league}-${c.id}`,eventId:String(event.id),competitionId:String(c.id),league,title:league==='UFC'?teams.map(t=>t.name).join(' vs. '):(event.name||teams.map(t=>t.name).join(' vs. ')),cardTitle:event.name,status:state,completionConfirmed:confirmedFinal(type),statusLabel:type.description||'Status unavailable',startsAt:c.date||event.date||null,cardStartsAt:event.date||null,...(league==='UFC'?{ufcSourceOrder:event.competitions.indexOf(c),segmentStartsAt:c.date||null,cardCompletion:cardCompletion(event)}:{}),sourceDate:(c.date||event.date||'').slice(0,10)||null,timeTbd:c.timeValid===false||type.name==='STATUS_TIME_TBD',scheduleStatus:type.name||'',venue:c.venue?.fullName||event.venues?.[0]?.fullName||'Venue not supplied',...(c.neutralSite===true&&['NFL','NCAAF'].includes(league)?{neutralSite:true}:{}),venueIdentity:normalizePreviewVenue(c,event,{gameId:`espn-${league}-${c.id}`,fetchedAt}),teams,scoringSituation:league==='NFL'?normalizeScoringSituation(c.situation,teams,fetchedAt):null,broadcasts:normalizeBroadcasts(c),clock,clockKind:league==='UFC'?(state==='final'?'finish elapsed':'source snapshot'):'source snapshot',period:isBasketball(league)?basketballPeriod(league,period):period&&period>0?`${league==='UFC'?'R':league==='NHL'?'P':'Q'}${period}`:null,detail:league==='UFC'?[c.type?.abbreviation,type.detail].filter(Boolean).join(' · '):(c.situation?.downDistanceText||type.detail||''),stats:[],plays:[],sample:false,provider:'ESPN',scoreboardFetchedAt:fetchedAt,clockNote:league==='UFC'?(state==='final'?'Elapsed finish time in final round':state==='inprogress'?'ESPN clock snapshot · not interpolated':'Clock starts when the source reports a live bout'):'ESPN clock snapshot · not interpolated',capabilities:{stats:false,plays:false},sourceUrl:`${site}${ESPN_PATHS[league]}/scoreboard`});
    if(league==='NFL'&&Number.isInteger(event.week?.number))games.at(-1).nflWeek=event.week.number;
    if(['NFL','NHL','NCAAF','NBA','NCAAB'].includes(league)&&Number.isInteger(event.season?.year)&&[1,2,3].includes(event.season?.type))games.at(-1).season={year:event.season.year,type:event.season.type};
    if(['NFL','NCAAF'].includes(league)){const game=games.at(-1);game.footballTimeouts=normalizeFootballTimeouts(c.situation,game);game.footballSituation=normalizeFootballSituation(c.situation,teams,{gameId:game.id,competitionId:game.competitionId,fetchedAt,period});}
    if(league==='NCAAB'){const seeds=normalizeMarchMadnessSeeds(event,c);if(seeds)games.at(-1).marchMadnessSeeds=seeds;}
    if(phase)games.at(-1).ufcPhase=phase.proof;
    if(league!=='UFC'){games.at(-1).odds=normalizeTeamOdds(c,games.at(-1),{checkedAt:fetchedAt,now});games.at(-1).teamPreGameQuote=teamPreGameQuote(c,games.at(-1),{checkedAt:fetchedAt,now});}
  }
  return games;
}
export function flattenStats(raw){const found={};for(const cat of raw?.splits?.categories||[])for(const stat of cat.stats||[])if(typeof stat.name==='string')found[stat.name]=number(stat.value);return found;}
export function significantAreas(raw){
  const values=flattenStats(raw),result={};
  for(const area of ['Head','Body','Leg']){const parts=['Distance','Clinch','Ground'].map(p=>values[`sig${p}${area}StrikesLanded`]);result[area.toLowerCase()]=parts.every(v=>Number.isSafeInteger(v)&&v>=0)?parts.reduce((a,b)=>a+b,0):null;}
  return result;
}
// Artwork is source supplied, pinned to ESPN's full-body stance directory.
export function fighterStanceImage(athlete,side){
  const image=(Array.isArray(athlete?.images)?athlete.images:[]).find(image=>Array.isArray(image?.rel)&&image.rel.includes(`${side}Stance`));
  const safe=safeHeadshot(image?.href);
  if(!safe)return null;
  return /^\/i\/headshots\/mma\/players\/stance\/(?:left|right)\/[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp)$/i.test(new URL(safe).pathname)?safe:null;
}
export function fightcenterStances(raw,game){
  const competitions=Object.values(raw?.cards||{}).flatMap(card=>Array.isArray(card?.competitions)?card.competitions:[]);
  const bout=competitions.find(c=>String(c?.id)===game.competitionId);
  return game.teams.map((team,i)=>{
    const competitor=bout?.competitors?.find(c=>String(c?.id??c?.athlete?.id)===team.id);
    return fighterStanceImage(competitor?.athlete,i===0?'left':'right');
  });
}
// One event-level response supplies every fighter portrait and the source's
// main-event-first billing. Identity/time checks keep optional metadata from
// replacing scoreboard status, results, timing or a changed opponent.
export function enrichUfcCard(games,raw){
  const rows=games.filter(game=>game.league==='UFC');
  if(!rows.length||!numericId(raw?.event?.id)||rows.some(game=>game.eventId!==String(raw.event.id)))return;
  const definitions=[['main','Main Card'],['prelims1','Prelims'],['prelims2','Early Prelims']],billing=[],seen=new Set();let duplicate=false;
  for(const [key,label] of definitions){
    const card=raw?.cards?.[key];
    if(!card||card.cardSegment!==key||!Array.isArray(card.competitions))continue;
    for(const competition of card.competitions.slice(0,64)){
      const id=numericId(competition?.id);if(!id)continue;
      if(seen.has(id)){duplicate=true;continue;}seen.add(id);billing.push({id,label,competition});
    }
  }
  const verified=new Map();
  for(const game of rows){
    const item=billing.find(item=>item.id===game.competitionId),competitors=item?.competition?.competitors;
    if(!item||!Array.isArray(competitors)||competitors.length!==2||game.teams?.length!==2)continue;
    const matched=game.teams.map(team=>competitors.filter(c=>numericId(c?.id)===team.id&&numericId(c?.athlete?.id)===team.id));
    if(new Set(game.teams.map(team=>team.id)).size!==2||matched.some(values=>values.length!==1))continue;
    game.teams.forEach((team,i)=>{team.image=safeHeadshot(matched[i][0].athlete?.headshot?.href)||team.image;});
    const date=item.competition.date;
    if(!game.timeTbd&&game.timeValid!==false&&item.competition.timeValid!==false&&typeof date==='string'&&/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(date)&&Number.isFinite(Date.parse(date))&&Date.parse(date)===Date.parse(game.startsAt)){game.segmentStartsAt=date;game.ufcSegmentLabel=item.label;}
    verified.set(game.id,item);
  }
  // Use one coherent order for the entire card. A partial or mismatched
  // response must not mix billing indexes with scoreboard array positions.
  if(!duplicate&&verified.size===rows.length){
    for(const game of rows){const index=billing.indexOf(verified.get(game.id));game.ufcPreviewOrder=index;game.ufcBoutOrder=billing.length-1-index;}
  }
}
// Exact competition total split only. Duplicate fields are ambiguous, never
// last-write-wins. Per-round/career splits cannot become cumulative bout heat.
export function ufcBoutCounts(raw){
 const split=raw?.splits;
 if(String(split?.id)!=='0'||split?.type!=='total'||split?.abbreviation!=='TOT')return {};
 const result={},seen=new Set();
 for(const category of split.categories||[])for(const stat of category.stats||[]){
  if(typeof stat.name!=='string')continue;
  const value=typeof stat.value==='number'&&Number.isSafeInteger(stat.value)&&stat.value>=0?stat.value:null;
  result[stat.name]=seen.has(stat.name)?null:value;seen.add(stat.name);
 }
 return result;
}
export function ufcBoutStrikeRegions(rawStats,teams){
 const areas=rawStats.map(raw=>{
  const values=ufcBoutCounts(raw),result={};
  for(const region of ['Head','Body','Leg']){const parts=['Distance','Clinch','Ground'].map(position=>values[`sig${position}${region}StrikesLanded`]);result[region.toLowerCase()]=parts.every(v=>Number.isSafeInteger(v)&&v>=0)?parts.reduce((a,b)=>a+b,0):null;}
  const known=Object.values(result),sig=values.sigStrikesLanded;
  if(Number.isSafeInteger(sig)&&(known.some(v=>v!==null&&v>sig)||known.every(v=>v!==null)&&known.reduce((a,b)=>a+b,0)!==sig))return {head:null,body:null,leg:null};
  return result;
 });
 return teams.map((team,i)=>({fighterId:team.id,...Object.fromEntries(['head','body','leg'].map(region=>[region,areas[1-i]?.[region]??null]))}));
}
export function ufcTotalStrikes(rawStats){
 return {label:'Strikes',sourceField:'totalStrikesLanded',scope:'bout',values:rawStats.map(raw=>{
  const counts=ufcBoutCounts(raw),value=counts.totalStrikesLanded,sig=counts.sigStrikesLanded;
  return Number.isSafeInteger(value)&&value>=0&&!(Number.isSafeInteger(sig)&&value<sig)?String(value):'—';
 })};
}
export function ufcStrikeRegions(rawStats,teams){
  const areas=rawStats.map(significantAreas);
  return teams.map((team,i)=>({fighterId:team.id,...Object.fromEntries(['head','body','leg'].map(region=>{
    const value=areas[1-i]?.[region];return [region,Number.isSafeInteger(value)&&value>=0?value:null];
  }))}));
}
export function ufcStats(rawStats){
  const totals=rawStats.map(flattenStats),areas=rawStats.map(significantAreas);
  const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  const format=v=>v===null||v===undefined?'—':String(v);
  // Retain source-backed received-area rows for the strike surface. The game
  // comparison chooses the aggregate rows below, never inferred damage.
  const stats=['head','body','leg'].map(a=>({label:`Sig. ${a} strikes received`,values:[format(areas[1]?.[a]),format(areas[0]?.[a])],derived:true}));
  if(stats.every(s=>s.values.every(v=>v==='—')))stats.length=0;
  for(const [key,label] of [['sigStrikesLanded','Significant strikes landed'],['takedownsLanded','Takedowns landed'],['timeInControl','Control time'],['knockDowns','Knockdowns']]){
    const values=totals.map(row=>{const value=count(row[key]);return value===null?'—':key==='timeInControl'?`${Math.floor(value/60)}:${String(value%60).padStart(2,'0')}`:String(value);});
    if(values.some(v=>v!=='—'))stats.push({label,values});
  }
  return stats;
}
const pregameDetails=(game)=>({...(game?{liveDetails:emptyLiveDetails(game)}:{}),stats:[],plays:[],statsNote:'Game statistics will appear after the game starts.',playsNote:'Play-by-play will appear after the game starts.'});
export function extractSummary(raw,game,now=Date.now()){
  // Pregame summary boxscores can contain season totals, not game totals.
  // A summary still marked pregame must also be suppressed if the scoreboard
  // has just switched to live but the detail endpoint has not caught up yet.
  const competitions=Array.isArray(raw.header?.competitions)?raw.header.competitions:[];
  const summaryCompetition=competitions.find(c=>String(c?.id)===game.competitionId||String(c?.id)===game.eventId)||competitions[0];
  if(game.status==='scheduled')return pregameDetails(game);
  if(summaryCompetition?.status?.type?.state==='pre')return {...pregameDetails(game),statsNote:'The detail feed still reports pregame. Game statistics are not available yet.',playsNote:'The detail feed still reports pregame. Play-by-play is not available yet.'};
  if(isBasketball(game.league))return basketballLive(raw,game);
  const teams=Array.isArray(raw.boxscore?.teams)?raw.boxscore.teams:[];
  const source=(id,names)=>{
    const matches=teams.filter(t=>String(t?.team?.id)===String(id));
    if(matches.length!==1||!Array.isArray(matches[0].statistics))return null;
    const rows=matches[0].statistics.filter(s=>names.includes(s?.name));
    return rows.length===1?rows[0]:null;
  };
  const integer=(value,{negative=false}={})=>{
    const text=String(value??'').trim();return (negative?/^-?\d{1,5}$/:/^\d{1,5}$/).test(text)?text:null;
  };
  const display=(stat,kind)=>{
    const value=stat?.displayValue;
    if(kind==='ratio'){const match=/^(\d{1,3})[-/](\d{1,3})$/.exec(String(value??''));return match&&Number(match[1])<=Number(match[2])?`${match[1]}/${match[2]}`:null;}
    if(kind==='time')return /^\d{1,3}:[0-5]\d$/.test(String(value??''))?String(value):null;
    if(kind==='percent'){const text=String(value??'').trim().replace(/%$/,'');return /^\d{1,3}(?:\.\d+)?$/.test(text)&&Number(text)<=100?text+'%':null;}
    return integer(value,{negative:kind==='yards'});
  };
  const definitions=game.league==='NHL'?[
    {names:['shotsTotal','shotsOnGoal','shots'],label:'Shots on goal'},
    {names:['powerPlayGoals'],label:'Power plays',kind:'powerplay'},
    {names:['faceoffPercent'],label:'Faceoff win %',kind:'percent'},
    {names:['hits'],label:'Hits'},
    {names:['blockedShots'],label:'Blocked shots'}
  ]:[
    {names:['totalYards'],kind:'yards'},
    {names:['thirdDownEff'],label:'Third downs',kind:'ratio'},
    {names:['turnovers'],label:'Turnovers'},
    {names:['possessionTime'],label:'Possession',kind:'time'},
    {names:['firstDowns'],label:'First downs'}
  ];
  const stats=[];
  for(const definition of definitions){
    const found=game.teams.map(t=>source(t.id,definition.names));
    let values=found.map((stat,i)=>{
      if(definition.kind!=='powerplay')return display(stat,definition.kind)??'—';
      const made=integer(stat?.displayValue),attempts=integer(source(game.teams[i].id,['powerPlayOpportunities'])?.displayValue);
      // A major power play may yield multiple goals. Do not invent an upper
      // bound of 100 percent or mistake missing opportunities for zero.
      return made!==null&&attempts!==null&&(Number(attempts)>0||Number(made)===0)?`${made}/${attempts}`:'—';
    });
    let label=definition.label||found.find(Boolean)?.label||definition.names[0];
    if(definition.kind==='powerplay'&&values.every(v=>v==='—')){values=found.map(stat=>integer(stat?.displayValue)??'—');label='Power play goals';}
    if(values.some(v=>v!=='—'))stats.push({label,values});
  }
  const liveDetails=normalizeLiveDetails(raw,game,{now});
  return {stats,plays:liveDetails.plays.slice(0,3),liveDetails};
}
// Honor the provider cache's remaining freshness; polling cannot accelerate it.
export function upstreamFreshnessMs(headers){
  const control=headers?.get('cache-control')||'';
  if(/(?:^|,)\s*(?:no-cache|no-store)\b/i.test(control))return 0;
  const match=control.match(/(?:^|,)\s*max-age\s*=\s*"?(\d+)"?/i);
  const age=Number(headers?.get('age')||0);
  return match?Math.max(0,Number(match[1])*1000-(Number.isFinite(age)&&age>0?age*1000:0)):0;
}
export class ESPNFeed {
  constructor({fetcher=fetch,now=()=>Date.now(),date,dataDir,privatePbcPortraits=false,boxingPortraitCache,boxingOddsApiKey,boxingOddsRegion,updateBudgetMs=25000,requestBudgetMs=35000}={}){this.fetcher=fetcher;this.now=now;this.date=date;this.dataDir=dataDir;this.privatePbcPortraits=privatePbcPortraits;this.boxingPortraitCache=boxingPortraitCache;this.boxingIntake=new BoxingCardIntake({fetcher,now,dataDir});this.boxingMoneyline=new BoxingMoneylineFeed({apiKey:boxingOddsApiKey,region:boxingOddsRegion,fetcher,now});this.cache=new Map();this.footballScorers=new FootballScorerLookup();this.ufcPreFightOdds=new UfcPreFightOdds();this.teamPreGameOdds=new TeamPreGameOdds();this.ufcStartGuard=new UfcStartGuard();this.pending=new Map();this.blockedHosts=new Set();this.hostBackoff=new Map();this.cycles=0;this.pinned=null;this.cardSelector=new CardSelection();this.selectionGeneration=0;this.selectionId=undefined;this.selectionPool=new SelectionPool();this.redzoneLiveIds=new Set();this.redzoneFinals=new Map();this.ufcRevealLive=new Set();this.ufcRevealFinals=new Map();this.allNflAlertLive=new Set();this.allNflAlertFinals=new Map();this.updateBudgetMs=updateBudgetMs;this.requestBudgetMs=requestBudgetMs;}
  async resource(url,ttl=30000,{validate,deadline=Infinity,read,accept='application/json'}={}){
    const host=new URL(url).hostname,previous=this.cache.get(url),now=this.now();
    if(previous&&(now-previous.attemptedMs<(previous.error?ACTIVE_CACHE_MS:ttl)||(!previous.error&&now<(previous.providerFreshUntil||0))))return {...previous,stale:Boolean(previous.error)||now-previous.fetchedMs>Math.max(90000,ttl*2)};
    if(Date.now()>=deadline)return {...previous,stale:true,error:'Update time limit reached; request deferred until next refresh.',failureKind:'deferred',failureObservedAt:now};
    if(this.pending.has(url)){
      const pending=this.pending.get(url);if(!Number.isFinite(deadline))return pending;
      let timer;try{return await Promise.race([pending,new Promise(resolve=>{timer=setTimeout(()=>resolve({...previous,stale:true,error:'Update time limit reached; shared request is still pending.',failureKind:'deferred',failureObservedAt:now}),Math.max(1,deadline-Date.now()));})]);}finally{clearTimeout(timer);}
    }
    const task=(async()=>{
      let error,failureKind='transient';try{
        if(this.blockedHosts.has(host)){failureKind='blocked';throw new Error('Access denied previously; automatic requests stopped. Review before restarting.');}
        if((this.hostBackoff.get(host)||0)>now){failureKind='rate-limited';throw new Error('Provider rate limit; waiting before another request.');}
        const r=await this.fetcher(url,{signal:AbortSignal.timeout(Math.max(1,Math.min(8000,deadline-Date.now()))),redirect:'error',headers:{Accept:accept}});
        if(r.status===401||r.status===403){failureKind='blocked';this.blockedHosts.add(host);throw new Error(`HTTP ${r.status}; automatic requests stopped. No fallback host used.`);}
        if(r.status===429){failureKind='rate-limited';const value=r.headers?.get('retry-after')||'',seconds=/^\d+$/.test(value)?Number(value):null,until=seconds!==null?now+seconds*1000:Date.parse(value);this.hostBackoff.set(host,Math.max(now+60000,Number.isFinite(until)?until:now+60000));throw new Error('HTTP 429; provider rate limit.');}
        if(!r.ok){failureKind=[408,425,500,502,503,504].includes(r.status)?'transient':'permanent';throw new Error(`HTTP ${r.status}`);}
        failureKind='invalid';
        const data=read?await read(r):await r.json();if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Unexpected response format');
        if(validate&&!validate(data))throw new Error('Malformed scoreboard data');
        const result={data,fetchedMs:this.now(),fetchedAt:new Date(this.now()).toISOString(),attemptedMs:now,stale:false,error:null,cacheControl:r.headers?.get('cache-control')||null,providerFreshUntil:this.now()+upstreamFreshnessMs(r.headers)};this.cache.set(url,result);return result;
      }catch(e){error=e.name==='TimeoutError'?'Request timed out':e.message;}
      const result={...previous,attemptedMs:now,stale:true,error,failureKind};this.cache.set(url,result);return result;
    })().finally(()=>this.pending.delete(url));this.pending.set(url,task);return task;
  }
  setSelection(id){
    if(this.selectionId!==id){this.selectionId=id;this.selectionGeneration++;if(!ownsSelection(this.pinned,id))this.pinned=null;}
  }
  async get(config){
    if(config.gameScroll)config={...config,liveLeagues:config.gameScroll.liveLeagues,upcomingLeagues:config.gameScroll.upcomingLeagues};
    config={...config,date:'',displayView:'game',lookaheadDays:7,upcomingFavoritesOnly:false};
    const poolKey=JSON.stringify([manualIds(config),config.mode,config.favorites??[]]);
    if(poolKey!==this.poolKey){this.poolKey=poolKey;this.poolGeneration=(this.poolGeneration||0)+1;}
    const poolGeneration=this.poolGeneration;
    this.selectionPool.prepare(config);
    const poolSnapshot=[...this.selectionPool.snapshots].map(([id,game])=>({id,game:structuredClone(game)}));
    this.setSelection(config.selectedId);
    const generation=this.selectionGeneration,pinned=ownsSelection(this.pinned,config.selectedId)?structuredClone(this.pinned):null;
    const started=Date.now(),requestDeadline=started+this.requestBudgetMs;
    const date='';
    const window=scheduleWindow({...config,date},this.now());
    const favoriteSources=new Set(favoriteLeagues(config));
    const leagues=Object.keys(ESPN_PATHS).filter(league=>(config.bottomPanel==='fantasy'&&league==='NFL')||(config.marchMadness===true&&config.showCelebrations!==false&&league==='NCAAB')||config.leagues.includes(league)||(config.liveLeagues||[]).includes(league)||(config.upcomingLeagues||[]).includes(league)||((config.mode==='redzone'||(config.allNflTouchdownAlerts===true&&config.showCelebrations!==false))&&league==='NFL')||(config.mode!=='redzone'&&favoriteSources.has(league)));
    const favoriteWindow=scheduleWindow({...config,lookaheadDays:FAVORITE_LOOKAHEAD_DAYS},this.now());
    const perLeague=leagues.map(league=>{
      let coverage=league==='UFC'?mergeScheduleWindows(window,controllerUfcWindow(config,this.now())):(config.upcomingLeagues||[]).includes(league)?mergeScheduleWindows(window,upcomingWindow(league,this.now())):window;
      if(config.mode!=='redzone'&&favoriteSources.has(league))coverage=mergeScheduleWindows(coverage,favoriteWindow);
      return scoreboardRequests(league,coverage,this.now()).sort((a,b)=>(a.ttl===ACTIVE_CACHE_MS?0:1)-(b.ttl===ACTIVE_CACHE_MS?0:1));
    }),requests=[];
    // Interleave leagues. Never-attempted dates come first on later polls, then
    // oldest attempts, so a slow failing league cannot starve the rest forever.
    for(let i=0;i<Math.max(...perLeague.map(rows=>rows.length));i++)for(const rows of perLeague)if(rows[i])requests.push(rows[i]);
    // One selected game's source date can live outside the current schedule.
    // Keep a single snapshot, not an unbounded history of previous selections.
    const snapshots=[...this.selectionPool.snapshots.values(),...(pinned?[pinned]:[])];
    for(const pin of snapshots){
      if(!pin?.sourceDate||!/^\d{4}-\d{2}-\d{2}$/.test(pin.sourceDate))continue;
      if(leagues.includes(pin.league)&&pin.sourceDate>=window.startDate&&pin.sourceDate<=window.endDate)continue;
      const pinWindow={startDate:pin.sourceDate,endDate:pin.sourceDate,days:[pin.sourceDate]};
      if(pin.league==='BOXING')continue;
      const pinRequest=scoreboardRequests(pin.league,pinWindow,this.now()).find(r=>r.date===pin.sourceDate||r.date===null);
      if(pinRequest&&!requests.some(r=>r.url===pinRequest.url))requests.unshift({...pinRequest,ttl:ACTIVE_CACHE_MS,pinned:true});
    }
    requests.sort((a,b)=>{const aa=this.cache.get(a.url),bb=this.cache.get(b.url);return (aa?1:0)-(bb?1:0)||(aa?.attemptedMs||0)-(bb?.attemptedMs||0);});
    // Limit one client's cold-start burst and bound slow/offline updates. Deferred
    // dates remain explicit and can fill on the next poll; they are not cached empty.
    const deadline=started+this.updateBudgetMs;
    const responses=await mapLimited(requests,4,async request=>{
      const cached=this.cache.get(request.url);
      const hasLive=cached?.data?.events?.some(event=>event.competitions?.some(c=>c.status?.type?.state==='in'));
      const ttl=hasLive?LIVE_CACHE_MS:request.ttl;
      const freshCache=cached&&!cached.error&&(this.now()-cached.attemptedMs<ttl||this.now()<(cached.providerFreshUntil||0));
      const validate=data=>{if(!Array.isArray(data.events))return false;try{normalizeScoreboard(data,request.league,null);return true;}catch{return false;}};
      const response=Date.now()>deadline&&!freshCache?{...cached,stale:true,error:'Update time limit reached; date deferred until next refresh.'}:await this.resource(request.url,ttl,{validate,deadline:requestDeadline});
      let games=[],error=response.error||null,valid=Array.isArray(response.data?.events);
      if(valid){try{games=normalizeScoreboard(response.data,request.league,response.fetchedAt,this.now()).map(game=>({...game,scoreboardStale:response.stale,scoreboardRefreshSeconds:ttl/1000}));}catch{valid=false;error=error||'Malformed scoreboard data';}}
      if(!valid)error=error||'Unexpected scoreboard format';
      return {...request,ttl,...response,error,valid,games};
    });
    const boards=[...new Set([...leagues,...responses.map(r=>r.league)])].map(league=>{
      const rows=responses.filter(row=>row.league===league),games=new Map();
      for(const row of rows)for(const game of row.games){const old=games.get(game.id);if(!old||game.scoreboardFetchedAt>old.scoreboardFetchedAt||(game.scoreboardFetchedAt===old.scoreboardFetchedAt&&old.scoreboardStale&&!game.scoreboardStale))games.set(game.id,game);}
      const errors=rows.filter(row=>row.error).map(row=>`${row.date||'range'}: ${row.error}`),fresh=rows.filter(row=>row.valid&&!row.stale);
      return {league,games:[...games.values()],fetchedAt:rows.map(row=>row.fetchedAt).filter(Boolean).sort().at(-1)||null,stale:fresh.length===0,error:errors.length?errors.join(' · '):null,cacheControl:[...new Set(rows.map(row=>row.cacheControl).filter(Boolean))].join(', ')||null,requestMode:league==='UFC'?'range':'daily',requestedDates:rows.length,successfulDates:fresh.length};
    });
    if(config.leagues.includes('BOXING')||(config.upcomingLeagues||[]).includes('BOXING')||manualIds(config).some(id=>id.startsWith('boxing-card:'))){
      const curated=await readBoxingGames(this.dataDir,this.now(),{privatePbcPortraits:this.privatePbcPortraits});
      const imported=await this.boxingIntake.get();
      const boxingGames=[...curated.games,...imported.games];
      this.boxingMoneyline.apply(boxingGames);
      this.boxingPortraitCache?.apply(boxingGames);
      const fetchedAt=[curated.fetchedAt,imported.fetchedAt].filter(Boolean).sort().at(-1)||null;
      boards.push({league:'BOXING',games:boxingGames,fetchedAt,stale:!fetchedAt,error:curated.error||imported.error,requestMode:'curated-and-promoter',requestedDates:0,successfulDates:0});
    }
    const games=[...new Map(boards.flatMap(b=>b.games).map(g=>[g.id,g])).values()],errors=boards.filter(b=>b.error).map(b=>`${b.league}: ${b.error}`);
    this.ufcStartGuard.apply(games,this.now());
    // Optional card metadata never blocks live-score delivery. A cold response
    // warms the shared cache and is consumed on the next normal five-second poll.
    const ufcEventIds=[...new Set(games.filter(g=>g.league==='UFC'&&g.status!=='final'&&!g.scoreboardStale).map(g=>g.eventId))].slice(0,4);
    for(const eventId of ufcEventIds){
      const url=`https://site.web.api.espn.com/apis/common/v3/sports/mma/ufc/fightcenter/${eventId}`,cached=this.cache.get(url);
      if(cached?.data&&!cached.error&&this.now()-cached.fetchedMs<=SCHEDULE_CACHE_MS*2)enrichUfcCard(games.filter(g=>g.league==='UFC'&&g.eventId===eventId),cached.data);
      void this.resource(url,SCHEDULE_CACHE_MS,{deadline:Math.min(requestDeadline,Date.now()+2000)});
    }
    let selected=(generation===this.selectionGeneration?this.cardSelector:new CardSelection()).select(games,config.selectedId,this.now(),pinned);
    if(selected&&!games.includes(selected)){const index=games.findIndex(g=>g.id===selected.id);if(index>=0)games[index]=selected;else games.push(selected);}
    if(!selected&&pinned){
      selected=structuredClone(pinned);
      selected.scoreboardStale=true;selected.selectedSnapshot=true;
      selected.selectionNote='Selected game is not in the latest source response. Showing its last known snapshot.';
      games.push(selected);
    }
    const selectionStatus=!config.selectedId?'unselected':!selected?'unavailable':selected.scoreboardStale?'stale':'available';
    if(selected&&generation===this.selectionGeneration&&this.selectionId===config.selectedId)this.pinned=structuredClone(selected);
    const pool=poolGeneration===this.poolGeneration?this.selectionPool:new SelectionPool();
    if(pool!==this.selectionPool)pool.restore(poolSnapshot,manualIds(config));
    const rotation=pool.resolve(games,config,this.now());
    const targetIds=new Set(rotation.entries.map(e=>e.gameId).filter(Boolean));
    if(!targetIds.size&&!['redzone','favorites'].includes(config.mode)&&selected)targetIds.add(selected.id);
    if(poolGeneration===this.poolGeneration){
      if(config.mode==='redzone'){
        for(const game of games)if(this.redzoneLiveIds.has(game.id)&&game.status==='final')this.redzoneFinals.set(game.id,this.now()+90000);
        this.redzoneLiveIds=new Set(rotation.entries.map(e=>e.gameId).filter(id=>games.some(g=>g.id===id&&g.status==='inprogress')));
        for(const [id,until]of this.redzoneFinals){if(until<=this.now()||!games.some(g=>g.id===id&&g.status==='final'))this.redzoneFinals.delete(id);else targetIds.add(id);}
      }else{this.redzoneLiveIds.clear();this.redzoneFinals.clear();}
    }
    // Alert enrichment never changes the selection pool. Current scoreboard
    // IDs only, bounded to the NFL slate; no old pinned/history replay fetches.
    if((config.allNflTouchdownAlerts===true&&config.showCelebrations!==false)){
      const now=this.now();
      const candidates=games.filter(g=>g.league==='NFL'&&!g.sample&&!g.scoreboardStale&&/^espn-NFL-\d+$/.test(g.id)&&Number.isFinite(Date.parse(g.startsAt))&&Date.parse(g.startsAt)>=now-86400000&&Date.parse(g.startsAt)<=now+14400000);
      for(const game of candidates)if(this.allNflAlertLive.has(game.id)&&game.status==='final'&&!this.allNflAlertFinals.has(game.id))this.allNflAlertFinals.set(game.id,now+90000);
      this.allNflAlertLive=new Set(candidates.filter(g=>g.status==='inprogress').slice(0,16).map(g=>g.id));
      for(const [id,until] of this.allNflAlertFinals)if(until<=now||!candidates.some(g=>g.id===id))this.allNflAlertFinals.delete(id);
      for(const id of [...this.allNflAlertLive,...this.allNflAlertFinals.keys()].slice(0,16))targetIds.add(id);
    }else{this.allNflAlertLive.clear();this.allNflAlertFinals.clear();}
    // Retain details for a just-watched UFC final without changing pool slots.
    // The client still requires a continuously visible, eligible live transition.
    if(config.showCelebrations!==false){
      for(const game of games)if(this.ufcRevealLive.has(game.id)&&game.status==='final'&&!this.ufcRevealFinals.has(game.id))this.ufcRevealFinals.set(game.id,this.now()+90000);
      this.ufcRevealLive=new Set(games.filter(g=>g.league==='UFC'&&g.status==='inprogress'&&targetIds.has(g.id)).slice(0,16).map(g=>g.id));
      for(const [id,until]of this.ufcRevealFinals)if(until<=this.now()||!games.some(g=>g.id===id&&g.status==='final'))this.ufcRevealFinals.delete(id);else targetIds.add(id);
    }else{this.ufcRevealLive.clear();this.ufcRevealFinals.clear();}
    const selectedUfcCards=new Set(manualIds(config).filter(id=>id.startsWith('ufc-card:')));
    const cachedPreviewResource=(url,ttl)=>{
      const value=url&&this.cache.get(url),now=this.now();
      if(!value?.data||value.error||!Number.isFinite(value.attemptedMs)||!Number.isFinite(value.fetchedMs)||value.attemptedMs>now||value.fetchedMs>now)return {};
      // Same cache-hit window as resource(); no new request or renewed age.
      if(!(now-value.attemptedMs<ttl||now<(value.providerFreshUntil||0)))return {};
      return {...value,stale:Boolean(value.stale)||now-value.fetchedMs>Math.max(90000,ttl*2)};
    };
    const athleteUrl=t=>numericId(t.id)?`${core}mma/athletes/${t.id}`:null;
    const officialCached=(team,profile)=>{
      const target=officialFightTimeTarget(team,profile?.data);
      return target?cachedPreviewResource(target.url,UFC_FIGHT_TIME_TTL):{};
    };
    const detailTargets=games.filter(g=>targetIds.has(g.id));
    let expansionRequests=8; // Optional pregame enrichments must not crowd out live coverage.
    const scorerBudget={remaining:config.showCelebrations===false?0:FOOTBALL_SCORER_MAX_PER_UPDATE,deadline:Math.min(requestDeadline,Date.now()+FOOTBALL_SCORER_BUDGET_MS)};
    // At most 32 manual slots or the NFL live slate; three detail jobs at a time.
    // Live details target five seconds, subject to upstream cache/backoff and deadline.
    await mapLimited(detailTargets,3,async selected=>{ 
      const detailErrors=[],detailTtl=selected.status==='inprogress'?LIVE_CACHE_MS:ACTIVE_CACHE_MS;
      if(selected.league==='BOXING')return;
      if(selected.league==='UFC'){
        const profileResource=(url,ttl,options)=>{
          if(selected.ufcPhase!=='unconfirmed')return this.resource(url,ttl,options);
          return {}; // Ambiguous state may only reuse an exact held pre-fight preview.
        };
        const profiles=await Promise.all(selected.teams.map(async(t)=>{if(!numericId(t.id))return {};const a=await profileResource(`${core}mma/athletes/${t.id}`,86400000,{deadline:requestDeadline});t.image=safeHeadshot(a.data?.headshot?.href)||t.image;const rankProfile=ufcRankingProfile(t,a,this.now());if(rankProfile)t.ufcRankingProfile=rankProfile;if(selected.status==='inprogress'&&String(a.data?.id)===String(t.id)&&!a.stale&&typeof a.data?.citizenship==='string'){t.country=a.data.citizenship;t.countrySource='espn-citizenship';}if(a.error)detailErrors.push(`Fighter profile: ${a.error}`);return a;}));
        // Artwork is optional: start a bounded, deduplicated cache fill, never
        // await it on the critical profile/statistics path. The next poll can
        // pick up a late image; silhouettes are preferable to delayed stats.
        const artworkUrl=`https://site.web.api.espn.com/apis/common/v3/sports/mma/ufc/fightcenter/${selected.eventId}`;
        if(selected.status==='final'&&config.showCelebrations!==false){
          const result=await this.resource(artworkUrl,LIVE_CACHE_MS,{deadline:Math.min(requestDeadline,Date.now()+2000)});
          selected.ufcResult=normalizeUfcResult(result.data,selected,{fetchedAt:result.fetchedAt,now:this.now(),stale:result.stale||Boolean(result.error)});
          selected.ufcResultPending=!selected.ufcResult&&ufcResultAwaitingMethod(result.data,selected,{fetchedAt:result.fetchedAt,now:this.now(),stale:result.stale||Boolean(result.error)});
          if(selected.ufcResultPending)selected.ufcResultCheckedAt=result.fetchedAt;
          selected.ufcResultRecovery=!selected.ufcResult&&!selected.ufcResultPending?ufcResultRecovery(result,selected,{now:this.now()}):null;
        }else void this.resource(artworkUrl,SCHEDULE_CACHE_MS,{deadline:Math.min(requestDeadline,Date.now()+2000)});
        selected.ufcStrikeRegions=ufcStrikeRegions([],selected.teams);
        if(selected.status==='scheduled'){
          Object.assign(selected,pregameDetails(selected),{statsFetchedAt:null,statsStale:false,capabilities:{stats:false,plays:false}});
          const careers=await Promise.all(selected.teams.map(t=>{const url=fighterRecordUrl(t.id);return url?profileResource(url,SCHEDULE_CACHE_MS,{deadline:requestDeadline}):{};}));
          const histories=await Promise.all(selected.teams.map((t,i)=>{const url=fighterHistoryUrl(profiles[i]?.data,t.id);return url?profileResource(url,SCHEDULE_CACHE_MS,{deadline:requestDeadline,read:readFighterHistory}):{};}));
          selected.preview=fighterMatchupPreview(selected,profiles,careers,histories,selected.teams.map((t,i)=>officialCached(t,profiles[i])));
          if(selected.ufcPhase==='unconfirmed')this.ufcStartGuard.restorePreview(selected);
          else this.ufcStartGuard.capturePreview(selected);
          for(const resource of [...careers,...histories])if(resource.error)detailErrors.push(`Career record: ${resource.error}`);
        }else delete selected.preview;
        if(selected.status!=='scheduled'){
          const results=await Promise.all(selected.teams.map(t=>this.resource(`${core}mma/leagues/ufc/events/${selected.eventId}/competitions/${selected.competitionId}/competitors/${numericId(t.id)||'0'}/statistics`,detailTtl,{deadline:requestDeadline})));
          selected.ufcStrikeRegions=(selected.status==='inprogress'?ufcBoutStrikeRegions:ufcStrikeRegions)(results.map(r=>r.data),selected.teams);
          selected.stats=ufcStats(results.map(r=>r.data));if(selected.status==='inprogress')selected.stats.unshift(ufcTotalStrikes(results.map(r=>r.data)));selected.statsFetchedAt=results.every(r=>r.fetchedAt)?results.map(r=>r.fetchedAt).sort()[0]:null;
          selected.statsStale=results.some(r=>r.stale);for(const r of results)if(r.error)detailErrors.push(`Bout statistics: ${r.error}`);
          selected.capabilities.stats=selected.stats.length>0;
        }
        const stances=fightcenterStances(this.cache.get(artworkUrl)?.data,selected);
        selected.teams.forEach((team,i)=>{team.stanceImage=stances[i]||fighterStanceImage(profiles[i]?.data,i===0?'left':'right');});
        selected.artworkUnavailable=selected.teams.some(team=>!team.stanceImage);
        selected.liveDetails=normalizeLiveDetails({},selected);
        selected.playsNote='ESPN UFC play-by-play is not available in this adapter. These are significant-strike totals, not a strike-by-strike log.';
        selected.statsNote=selected.status==='scheduled'?'Bout statistics are not available before the fight.':'Received counts are the opponent’s landed significant head/body/leg strikes, summed across distance, clinch and ground. Missing data is —, not zero.';
      }else if(selected.status==='scheduled'){
        Object.assign(selected,pregameDetails(selected),{statsFetchedAt:null,statsStale:false,capabilities:{stats:false,plays:false}});
        const result=await this.resource(`${site}${ESPN_PATHS[selected.league]}/summary?event=${selected.eventId}`,ACTIVE_CACHE_MS,{deadline:requestDeadline});
        const season=previewSeason(result.data,selected);
        const seasons=isBasketball(selected.league)?[]:await Promise.all(selected.teams.map(t=>{const url=teamPreviewUrl(ESPN_PATHS[selected.league],t.id,season);return url?this.resource(url,SCHEDULE_CACHE_MS,{deadline:requestDeadline}):{};}));
        selected.preview=isBasketball(selected.league)?basketballPreview(result.data,selected,season,result):teamMatchupPreview(selected,season,seasons,result);
        if(result.stale)selected.preview.stale=true;
        // Preview projections enrich warm selected matchups only. A cold
        // source never delays scores, rotations or preview basics.
        if(!selected.scoreboardStale&&!selected.selectedSnapshot&&!selected.timeTbd){
          const lineupNow=this.now(),until=Date.parse(selected.startsAt)-lineupNow;
          const deadline=Math.min(requestDeadline,Date.now()+3500);
          const newLeague=['NBA','NCAAF','NCAAB'].includes(selected.league);
          const quiet=(url,ttl,options={})=>{
            const resource=cachedPreviewResource(url,ttl);
            if(url&&!resource.data){
              if(!newLeague)void this.resource(url,ttl,{deadline,...options});
              else if(expansionRequests>0&&!this.pending.has(url)&&
                (!this.cache.get(url)?.error||lineupNow-this.cache.get(url).attemptedMs>60000)){
                expansionRequests--;
                void this.resource(url,ttl,{deadline,...options});
              }
            }
            return resource;
          };
          const optionalRosters=lineup=>{
            if(!lineup||!Number.isSafeInteger(season?.year)||result.stale||result.error)return null;
            return selected.teams.map(team=>{
              const url=lineupRosterUrl(selected.league,team.id);
              return quiet(url,LINEUP_ROSTER_TTL);
            });
          };
          if(selected.league==='NHL'&&until>0&&until<=30*3600000){
            const cached=cachedPreviewResource(NHL_LINEUP_SOURCE,NHL_LINEUP_TTL);
            const lineup=projectNhlLineup(selected,cached,lineupNow),rosters=optionalRosters(lineup);
            selected.projectedLineup=rosters?.some(r=>r.data)?projectNhlLineup(selected,cached,lineupNow,{rosters,seasonYear:season.year}):lineup;
            if(!cached.data)void this.resource(NHL_LINEUP_SOURCE,NHL_LINEUP_TTL,{deadline,read:readNhlLineupArticle,accept:'text/html'});
          }else if(selected.league==='NFL'&&until>0&&until<=7*24*3600000&&season&&!result.stale&&!result.error){
            const urls=selected.teams.map(t=>nflDepthUrl(t.id));
            if(urls.every(Boolean)){
              const projected=urls.map(url=>cachedPreviewResource(url,NFL_LINEUP_TTL));
              const options={summary:result.data,season,now:lineupNow};
              const lineup=projectNflLineup(selected,projected,options),rosters=optionalRosters(lineup);
              selected.projectedLineup=rosters?.some(r=>r.data)?projectNflLineup(selected,projected,{...options,rosters}):lineup;
              urls.forEach((url,i)=>{if(!projected[i].data)void this.resource(url,NFL_LINEUP_TTL,{deadline});});
            }
          }else if(!result.stale&&!result.error&&expansionLineupGame(selected,season,result.data,lineupNow)){
            const opts={summary:result.data,season,now:lineupNow};
            if(selected.league==='NBA'){
              const depths=selected.teams.map(t=>quiet(nbaDepthUrl(t.id),NFL_LINEUP_TTL));
              const lineup=projectNbaLineup(selected,depths,opts),rosters=optionalRosters(lineup);
              selected.projectedLineup=rosters?.some(r=>r.data)?projectNbaLineup(selected,depths,{...opts,rosters}):lineup;
            }else if(selected.league==='NCAAB'){
              const schedules=selected.teams.map(t=>quiet(collegeHoopsScheduleUrl(t.id,season.year),COLLEGE_SCHEDULE_TTL));
              const boxes=selected.teams.map((t,i)=>quiet(collegeHoopsBoxUrl(lastCollegeHoopsGame(t,selected,season,schedules[i],lineupNow)?.id),COLLEGE_BOX_TTL));
              selected.projectedLineup=projectCollegeHoopsLineup(selected,schedules,boxes,opts);
            }else if(selected.league==='NCAAF'){
              const index=quiet(COLLEGE_DEPTH_INDEX,COLLEGE_DEPTH_TTL,{read:readCollegeDepthIndex,accept:'text/html'});
              const targets=selected.teams.map(t=>collegeDepthTarget(t,season,index,lineupNow));
              if(targets.every(Boolean)){
                const charts=targets.map(t=>quiet(t.url,COLLEGE_DEPTH_TTL,{read:readCollegeDepthChart,accept:'text/html'}));
                const rosters=optionalRosters(true);
                selected.projectedLineup=projectCollegeFootballLineup(selected,index,charts,{...opts,rosters});
              }
            }
          }
        }
        for(const r of [result,...seasons])if(r.error)detailErrors.push(`Matchup preview: ${r.error}`);
      }else{
        delete selected.preview;
        const result=await this.resource(`${site}${ESPN_PATHS[selected.league]}/summary?event=${selected.eventId}`,detailTtl,{deadline:requestDeadline});
        if(result.data){
          const source=!result.error&&!result.stale?await this.footballScorers.enrich(result.data,selected,{resource:(...args)=>this.resource(...args),now:this.now(),budget:scorerBudget}):result.data;
          Object.assign(selected,extractSummary(source,selected,this.now()));
        }
        selected.statsFetchedAt=result.fetchedAt||null;selected.statsStale=result.stale;selected.capabilities={stats:selected.stats.length>0,plays:selected.plays.length>0};
        if(result.error)detailErrors.push(`Game details: ${result.error}`);
      }
      if(selected.phaseUncertain)selected.statsStale=true;
      selected.detailErrors=detailErrors;errors.push(...detailErrors);
      if(selected.league==='NFL'&&!selected.scoringSituation){
        const play=selected.liveDetails?.plays?.[0],end=play?.end;
        const age=this.now()-play?.sourceTimestamp;
        if(end&&play?.scoringType===null&&selected.liveDetails?.situation?.down>0&&Number.isFinite(age)&&age>=0&&age<90000){
          selected.scoringSituation={possessionTeamId:end.teamId,yardsToEndzone:end.teamId===selected.teams[0].id?100-end.x:end.x,fetchedAt:selected.statsFetchedAt,stale:selected.statsStale};
        }
      }
    });
    // The display may still be finishing a bout after the server card clock
    // advances. Rebuild its preview from warm resources, never fetch extra
    // athletes or carry a previous bout object across changed identities.
    for(const game of games){
      if(game.league!=='UFC'||game.status!=='scheduled'||targetIds.has(game.id)||!selectedUfcCards.has(`ufc-card:${game.eventId}`))continue;
      if(game.ufcPhase==='unconfirmed'){this.ufcStartGuard.restorePreview(game);continue;}
      const profiles=game.teams.map(t=>numericId(t.id)?cachedPreviewResource(`${core}mma/athletes/${t.id}`,86400000):{});
      game.teams.forEach((team,i)=>{if(String(profiles[i]?.data?.id)===String(team.id))team.image=safeHeadshot(profiles[i].data.headshot?.href)||team.image;const rankProfile=ufcRankingProfile(team,profiles[i],this.now());if(rankProfile)team.ufcRankingProfile=rankProfile;});
      const careers=game.teams.map(t=>cachedPreviewResource(fighterRecordUrl(t.id),SCHEDULE_CACHE_MS));
      const histories=game.teams.map((t,i)=>cachedPreviewResource(fighterHistoryUrl(profiles[i]?.data,t.id),SCHEDULE_CACHE_MS));
      if([...profiles,...careers].some(r=>r.data))game.preview=fighterMatchupPreview(game,profiles,careers,histories,game.teams.map((t,i)=>officialCached(t,profiles[i])));
      this.ufcStartGuard.capturePreview(game);
    }
    // UFC scoreboards omit moneylines. Fetch only known upcoming bout IDs,
    // never follow arbitrary source refs; bounded concurrency and shared deadline.
    await mapLimited(games.filter(g=>g.league==='UFC'&&g.status==='scheduled'&&g.ufcPhase!=='unconfirmed'&&!g.scoreboardStale).slice(0,64),3,async game=>{
      const result=await this.resource(`${core}mma/leagues/ufc/events/${game.eventId}/competitions/${game.competitionId}/odds`,SCHEDULE_CACHE_MS,{deadline:requestDeadline});
      game.odds=normalizeUFCOdds(result.data,game,{checkedAt:result.fetchedAt,now:this.now(),stale:result.stale});
    });
    this.ufcPreFightOdds.attach(games,this.now());
    this.teamPreGameOdds.attach(games,this.now());
    // Cache first. At most two selected live cards warm a shared page request;
    // never block score delivery, bypass host denials, or fetch generic live odds.
    const fallbackTargets=detailTargets.filter(g=>this.ufcPreFightOdds.needsFallback(g,this.now()));
    const fallbackEvents=[...new Set(fallbackTargets.map(g=>g.eventId))].slice(0,2);
    for(const eventId of fallbackEvents){
      const url=ufcPrefightPageUrl(eventId);if(!url)continue;
      const page=this.cache.get(url),detail=this.cache.get(`https://site.web.api.espn.com/apis/common/v3/sports/mma/ufc/fightcenter/${eventId}`);
      if(page?.data&&!page.error&&!detail?.error)for(const game of fallbackTargets.filter(g=>g.eventId===eventId)){
        const odds=fightcenterPreFightOdds(page.data,detail?.data,game,{checkedAt:page.fetchedAt,detailCheckedAt:detail?.fetchedAt,now:this.now(),stale:page.stale||detail?.stale});
        if(odds)this.ufcPreFightOdds.acceptFallback(game,odds,this.now());
      }
      if(fallbackTargets.some(g=>g.eventId===eventId&&this.ufcPreFightOdds.needsFallback(g,this.now())))void this.resource(url,UFC_PREFIGHT_PAGE_TTL,{deadline:Math.min(requestDeadline,Date.now()+2000),read:readUfcPrefightPage});
    }
    // Warm the entire selected upcoming card independently of the TV cursor.
    // One small batch may run in the background; stalled providers never hold
    // the current scoreboard response or spawn more overlapping warm batches.
    const fighters=new Map();
    for(const game of games){
      if(game.league!=='UFC'||game.status!=='scheduled'||game.scoreboardStale||game.ufcPhase==='unconfirmed'
        ||(!selectedUfcCards.has(`ufc-card:${game.eventId}`)&&!targetIds.has(game.id)))continue;
      for(const team of game.teams)if(athleteUrl(team)&&fighters.size<64)fighters.set(String(team.id),team);
    }
    const due=(url,ttl)=>{
      if(!url||this.pending.has(url))return false;
      const old=this.cache.get(url),now=this.now();
      return !old||now-old.attemptedMs>=(old.error?Math.min(ttl,300000):ttl)
        &&(old.error||now>=(old.providerFreshUntil||0));
    };
    if(!this.ufcPreviewWarm&&fighters.size){
      const warm=[...fighters.values()].map(team=>{
        const profile=athleteUrl(team),known=cachedPreviewResource(profile,86400000);
        const record=fighterRecordUrl(team.id),history=fighterHistoryUrl(known.data,team.id);
        const official=officialFightTimeTarget(team,known.data);
        return {team,profile,record,missing:due(profile,86400000)||due(record,SCHEDULE_CACHE_MS)||due(history,SCHEDULE_CACHE_MS),
          officialDue:official&&!this.blockedHosts.has('www.ufc.com')&&due(official.url,UFC_FIGHT_TIME_TTL)};
      }).filter(row=>row.missing||row.officialDue).sort((a,b)=>Number(b.missing)-Number(a.missing)).slice(0,3);
      if(warm.length){
        const deadline=Date.now()+10000;
        this.ufcPreviewWarm=mapLimited(warm,3,async ({team,profile,record})=>{
          const [found]=await Promise.all([
            due(profile,86400000)?this.resource(profile,86400000,{deadline}):cachedPreviewResource(profile,86400000),
            due(record,SCHEDULE_CACHE_MS)?this.resource(record,SCHEDULE_CACHE_MS,{deadline}):null,
          ]);
          const history=fighterHistoryUrl(found?.data,team.id),official=officialFightTimeTarget(team,found?.data);
          await Promise.all([
            due(history,SCHEDULE_CACHE_MS)?this.resource(history,SCHEDULE_CACHE_MS,{deadline,read:readFighterHistory}):null,
            official&&!this.blockedHosts.has('www.ufc.com')&&due(official.url,UFC_FIGHT_TIME_TTL)?
              this.resource(official.url,UFC_FIGHT_TIME_TTL,{deadline,accept:'text/html',read:r=>readOfficialFightTime(r,official)}):null,
          ]);
        }).catch(()=>{}).finally(()=>{this.ufcPreviewWarm=null;});
      }
    }
    const successful=boards.filter(b=>b.fetchedAt&&!b.stale),latest=boards.map(b=>b.fetchedAt).filter(Boolean).sort().at(-1)||null;
    // Bound memory to recently used responses, without continuously refetching athlete images.
    if(++this.cycles%100===0){for(const [key,value]of this.cache)if(this.now()-value.attemptedMs>172800000)this.cache.delete(key);}
    return {provider:'espn',games,rotation,upcoming:upcomingGames(games,config,this.now()),scheduleWindow:window,selectedId:selected?.id||null,requestedSelectedId:config.selectedId||null,selectionStatus,selectionMessage:selectionStatus==='unavailable'?'The selected game is unavailable. Choose another game to change the TV.':selectionStatus==='unselected'?'Choose a featured game from the remote.':selected?.selectionNote||null,fetchedAt:latest,attemptedAt:new Date(this.now()).toISOString(),date:date||null,stale:successful.length===0,limited:true,status:successful.length===0?'unavailable':errors.length?'partial':'snapshot',errors,pollSeconds:5,schedulePollSeconds:SCHEDULE_CACHE_MS/1000,sourceDatePinned:Boolean(date),message:'ESPN community-endpoint wrapper · live games target updates every 5 seconds, subject to provider caching; other active dates every 30 seconds and team schedules every 15 minutes. Single-day team requests build the selected window. Upstream delay and complete coverage are not guaranteed. Clocks are source snapshots, never simulated.',sources:boards.map(b=>({league:b.league,fetchedAt:b.fetchedAt||null,stale:b.stale,error:b.error,cacheControl:b.cacheControl,requestMode:b.requestMode,requestedDates:b.requestedDates,successfulDates:b.successfulDates,gamesCount:b.games.length,upcomingCount:upcomingGames(b.games,config,this.now()).length}))};
  }
}
