import {readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {needsUfcMatchupRanks,ufcMatchupRankings} from './ufc-matchup-ranks.mjs';
import {PlayerPreviewService} from './player-preview-service.mjs';
import {UfcRankingsRefreshService} from './ufc-rankings-refresh.mjs';
import {loadBundledUfcRankings,UFC_RANKING_CATEGORIES} from './ufc-rankings.mjs';
import {matchupLeaderUrl} from './team-season-leaders.mjs';
import {normalizeCollegeStandings} from './college-standings.mjs';
import {isBasketball} from './basketball.mjs';
import {safeHeadshot,safeTeamLogo} from './images.mjs';
import {LeagueSnapshotStore} from './league-snapshot-store.mjs';

// Separate from game rotation: aggregates are never game snapshots. Current
// source aggregates have no completed-through timestamp, so acquire them only
// after an independently checked quiet league window. Hold that safe copy while
// any game may be active. Never promote a cold/current aggregate during play.
export const CONTENT_TTL_MS=900000;
export const CONTENT_QUIET_MS=120000;
const GUARD_TTL_MS=30000, GUARD_MAX_AGE_MS=45000, MAX_HELD_MS=172800000;
const PATHS={NFL:'football/nfl',NHL:'hockey/nhl',NCAAF:'football/college-football',NBA:'basketball/nba',NCAAB:'basketball/mens-college-basketball'};
const MAX_CONTENT_DATASETS=13;
const MATCHUP_PATHS={...PATHS,NCAAF:'football/college-football',NBA:'basketball/nba',NCAAB:'basketball/mens-college-basketball'};
export function matchupSafetyUrls(league,date){return contentUrls(league,date);}
const basketballRates={pointsPerGame:'Points per game',reboundsPerGame:'Rebounds per game',assistsPerGame:'Assists per game'};
const sourceLeague=league=>league==='NCAAB'?'NCAAM':league;
const maxEvents=league=>league==='NCAAB'?150:league==='NCAAF'?24:16;
const CATEGORY_NAMES={NBA:basketballRates,NCAAB:basketballRates,NFL:{passingYards:'Passing yards',rushingYards:'Rushing yards',receivingYards:'Receiving yards'},NHL:{points:'Points',goals:'Goals',assists:'Assists',savePct:'Save percentage'},NCAAF:{passingYards:'Passing yards',rushingYards:'Rushing yards',receivingYards:'Receiving yards'}};
const phaseName=type=>({1:'Preseason',2:'Regular Season',3:'Postseason'}[type]||null);
const text=(value,max=120)=>typeof value==='string'?value.trim().slice(0,max):'';
const numeric=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
const whole=value=>Number.isInteger(value)&&value>=0?value:null;
const dateAt=ms=>new Date(ms).toISOString().slice(0,10);
const shiftDate=(date,days)=>dateAt(Date.parse(date+'T12:00:00Z')+days*86400000);
const idOf=item=>item.kind==='standings'?`standings:${item.league}`:`leaders:${item.league}:${item.category}`;
const rowsOf=data=>data.kind==='standings'?(data.groups||[]).flatMap(group=>group.rows||[]):data.rows||[];
function teamOf(team){
  const id=String(team?.id||''),name=text(team?.displayName||team?.name),code=text(team?.abbreviation,8);
  if(!/^\d{1,12}$/.test(id)||!name||!code)return null;
  return {id,name,code,provider:'espn',logo:safeTeamLogo(team.logos?.find(logo=>logo.rel?.includes('default'))?.href||team.logos?.[0]?.href||team.logo)||null};
}
function seasonOf(raw,{standings=false}={}){
  const year=raw?.year??raw?.season,type=Number(standings?raw?.seasonType:raw?.type?.type??raw?.type?.id);
  if(!Number.isInteger(year)||year<2000||year>2100||!phaseName(type))return null;
  const label=text(standings?raw.seasonDisplayName:raw.displayName,40);
  if(!label)return null;
  return {year,label,type,phase:phaseName(type)};
}
const NHL_DIVISIONS={'32':['7','Atlantic Division','Atlantic'],'33':['7','Metropolitan Division','Metropolitan'],'31':['8','Central Division','Central'],'30':['8','Pacific Division','Pacific']};
// ESPN supplies ordered division tables and unique conference positions. Use
// that source order (including its tiebreaks), never a local points sort or the
// team endpoint's conference standingSummary, which can report tied positions.
function verifiedNhlDivisionOrder(groups,raw){
  if(groups.length!==4||new Set(groups.map(g=>g.id)).size!==4)return false;
  for(const group of groups){const expected=NHL_DIVISIONS[group.id];if(!expected||group.name!==expected[1]||group.rows.length!==8)return false;
    if(group.rows.some((row,i)=>row.divisionId!==group.id||row.conferenceId!==expected[0]||row.rank!==i+1||!Number.isInteger(row.conferenceRank)||row.conferenceRank<1||row.conferenceRank>16||i>0&&row.conferenceRank<=group.rows[i-1].conferenceRank))return false;
  }
  for(const conferenceId of ['7','8']){const rows=groups.flatMap(g=>g.rows).filter(r=>r.conferenceId===conferenceId);if(rows.length!==16||new Set(rows.map(r=>r.conferenceRank)).size!==16)return false;}
  return raw.children.every(c=>c.children.every(d=>d.standings.entries.every(e=>(e.stats||[]).filter(s=>s.name==='playoffSeed').length===1)));
}
export function contentUrls(league,date){
  if(!Object.hasOwn(PATHS,league))return null;
  const path=PATHS[league];
  return {standings:`https://site.api.espn.com/apis/v2/sports/${path}/standings?type=0&level=3`,leaders:`https://site.api.espn.com/apis/site/v3/sports/${path}/leaders?limit=10`,
    boards:league==='NCAAF'?[shiftDate(date,-1),date].flatMap(day=>['80','81'].map(group=>`https://site.api.espn.com/apis/site/v2/sports/${path}/scoreboard?dates=${day.replaceAll('-','')}&groups=${group}&limit=1000`)):[shiftDate(date,-1),date].map(day=>`https://site.api.espn.com/apis/site/v2/sports/${path}/scoreboard?dates=${day.replaceAll('-','')}&limit=1000${league==='NCAAB'?'&groups=50':''}`)};
}
function basketballStandings(raw,league,{fetchedAt,url}){
 const college=league==='NCAAB';
 if(raw?.abbreviation!==(college?'NCAA':'NBA')||!Array.isArray(raw.children))throw Error('Unexpected basketball standings source.');
 const groups=[],ids=new Set();let season=null;
 for(const conf of raw.children){
   const divisions=college?[conf]:conf.children;
   if(!Array.isArray(divisions)||!text(conf.name))throw Error('Missing basketball conference.');
   for(const div of divisions){
     const t=div.standings,s=seasonOf(t,{standings:true});
     if(!Array.isArray(t?.entries)||!s||s.type!==2||s.year!==raw.season?.year||season&&JSON.stringify(s)!==JSON.stringify(season))throw Error('Mixed or incomplete basketball season.');
     season=s;
     const rows=t.entries.map((r,i)=>{
       const team=teamOf(r.team),v=name=>whole(r.stats?.find(x=>x.name===name)?.value);
       const wins=v('wins'),losses=v('losses'),conferenceRank=v('playoffSeed');
       if(!team||ids.has(team.id)||wins===null||losses===null)throw Error('Unverified basketball standings team.');
       ids.add(team.id);return {rank:i+1,conferenceRank,team,values:{wins,losses},conference:text(conf.name),conferenceId:String(conf.id),division:text(div.name),divisionId:String(div.id)};
     });
     if(!rows.length)throw Error('Empty basketball standings group.');
     groups.push({id:String(div.id),name:text(div.name),conference:text(conf.name),division:text(div.name),rows});
   }
 }
 if(college?(groups.length<25||ids.size<300):(groups.length!==6||ids.size!==30))throw Error('Incomplete basketball standings.');
 return {id:'standings:'+league,kind:'standings',league,title:league+' standings',season,source:{name:'ESPN',url},fetchedAt,status:'ready',note:'Regular-season records in ESPN group order.',groups};
}
export function normalizeStandings(raw,league,{fetchedAt=null,url=contentUrls(league,'2026-01-01')?.standings}={}){
  if(isBasketball(league))return basketballStandings(raw,league,{fetchedAt,url});
  if(league==='NCAAF')return normalizeCollegeStandings(raw,{fetchedAt,url,teamOf,seasonOf});
  if(!PATHS[league]||raw?.abbreviation!==league||!Array.isArray(raw.children))throw new Error('Unverified standings league.');
  const groups=[],seen=new Set();let season=null;
  for(const conference of raw.children){
    if(!text(conference.name)||!Array.isArray(conference.children))throw new Error('Standings division grouping is unavailable.');
    for(const division of conference.children){
      const table=division.standings,nextSeason=seasonOf(table,{standings:true});
      if(!nextSeason||nextSeason.type!==2||!text(division.name)||!Array.isArray(table?.entries))throw new Error('Regular-season standings are unavailable.');
      if(season&&JSON.stringify(season)!==JSON.stringify(nextSeason))throw new Error('Mixed standings seasons.');
      season=nextSeason;
      const rows=table.entries.map((entry,index)=>{
        const team=teamOf(entry.team),stats=new Map((entry.stats||[]).map(stat=>[stat.name,stat]));
        if(!team||seen.has(team.id))throw new Error('Unverified or duplicated standings team.');seen.add(team.id);
        const value=name=>numeric(stats.get(name)?.value);
        const values={wins:value('wins'),losses:value('losses')};
        if(league==='NFL'){values.ties=value('ties');values.winPercent=value('winPercent');}
        else{values.overtimeLosses=value('overtimeLosses')??value('otLosses');values.points=value('points');values.gamesPlayed=value('gamesPlayed');}
        if(Object.entries(values).some(([key,n])=>n===null||n<0||key==='winPercent'&&n>1||(key!=='winPercent'&&!Number.isInteger(n))))throw new Error('Incomplete standings record.');
        return {rank:index+1,conferenceRank:whole(value('playoffSeed')),team,values,conference:text(conference.name),conferenceId:String(conference.id),division:text(division.name),divisionId:String(division.id)};
      });
      if(!rows.length)throw new Error('Empty standings division.');
      groups.push({id:String(division.id),name:text(division.name),conference:text(conference.name),division:text(division.name),rows});
    }
  }
  // Both currently supported leagues have 32 clubs. A partial response is not a
  // league table; fail closed until the provider supplies a complete table.
  if(seen.size!==32||groups.length!==(league==='NFL'?8:4)||raw.season?.year!==season?.year)throw new Error('Incomplete or mismatched league standings.');
  return {id:`standings:${league}`,kind:'standings',league,title:`${league} standings`,season,source:{name:'ESPN',url},fetchedAt,status:'ready',note:'Regular-season records. Checked time is local; source does not supply a completed-through timestamp.',groups,...(league==='NHL'?{divisionOrderVerified:verifiedNhlDivisionOrder(groups,raw)}:{})};
}
export function normalizeLeaders(raw,league,category,{fetchedAt=null,url=contentUrls(league,'2026-01-01')?.leaders}={}){
  const title=CATEGORY_NAMES[league]?.[category];
  if(!title)throw new Error('Unsupported leader category.');
  const season=seasonOf(raw?.requestedSeason),sourceCategory=raw?.leaders?.categories?.find(row=>row.name===category);
  if(!season||raw?.league?.abbreviation!==sourceLeague(league)||!sourceCategory||!Array.isArray(sourceCategory.leaders))throw new Error('Unverified leaders league, season or category.');
  const seen=new Set();let previous=Infinity,previousRank=0;
  const rows=sourceCategory.leaders.slice(0,10).map((entry,index)=>{
    const team=teamOf(entry.team),athleteId=String(entry.athlete?.id||''),name=text(entry.athlete?.displayName),value=numeric(entry.value);
    if(!team||!/^\d{1,12}$/.test(athleteId)||!name||seen.has(athleteId)||value===null||value<0||value>previous||category==='savePct'&&(value>1||entry.athlete?.position?.abbreviation!=='G'))throw new Error('Incomplete or unordered leader data.');
    seen.add(athleteId);const rank=value===previous?previousRank:index+1;previous=value;previousRank=rank;
    return {rank,athleteId,name,team,value,...(isBasketball(league)?{image:safeHeadshot(entry.athlete?.headshot?.href)}:{}),displayValue:category==='savePct'?value.toFixed(3).replace(/^0(?=\.)/,''):text(entry.displayValue,24)||String(value)};
  });
  if(!rows.length)throw new Error('No leaders supplied for this category.');
  return {id:`leaders:${league}:${category}`,kind:'leaders',league,category,title:`${league} ${title.toLowerCase()}`,season,source:{name:'ESPN',url},fetchedAt,status:'ready',metricKind:category==='savePct'||isBasketball(league)?'rate':'total',scopeLabel:category==='savePct'?'ESPN leaders · SV%':isBasketball(league)?'Season averages':'Season total',qualification:category==='savePct'?'Eligibility threshold not supplied by ESPN':null,note:category==='savePct'?'ESPN save-percentage leaders. Minimum games/starts/shot threshold is not supplied; this is a rate, not a season total. Checked time is local.':'Season totals reported by ESPN. Checked time is local; source does not supply a completed-through timestamp.',rows};
}

// Two complete daily scoreboards cover games that cross midnight. Missing dates,
// stale responses, unknown status, overdue/near-start schedules or malformed
// competitors make the whole league unsafe. We do not infer an empty slate from
// the configured picker or selected games.
export function checkQuietBoards(results,league,now){
  if(results.length!==(league==='NCAAF'?4:2))return {safe:false,note:'League safety coverage is incomplete.'};
  const evidence=[],dates=[shiftDate(dateAt(now),-1),dateAt(now),shiftDate(dateAt(now),1)];let season=null;
  for(let i=0;i<results.length;i++){
    const result=results[i],raw=result?.data,checked=Date.parse(result?.fetchedAt||'');
    if(result?.error||result?.stale||!Number.isFinite(checked)||checked>now||now-checked>GUARD_MAX_AGE_MS||!Array.isArray(raw?.events)||raw.events.length>maxEvents(league)||league==='NCAAB'&&JSON.stringify(raw.groups)!==JSON.stringify(['50'])||league==='NCAAF'&&JSON.stringify(raw.groups)!==JSON.stringify([i%2?'81':'80'])||!Array.isArray(raw?.leagues)||!raw.leagues.some(row=>row?.abbreviation===sourceLeague(league)))return {safe:false,note:'Waiting for complete, fresh league safety coverage.'};
    const nextSeason=seasonOf(raw.leagues.find(row=>row?.abbreviation===sourceLeague(league))?.season);
    if(!nextSeason||season&&JSON.stringify(season)!==JSON.stringify(nextSeason))return {safe:false,note:'League season safety coverage is unverified.'};
    season=nextSeason;
    for(const event of raw.events){
      if(!Array.isArray(event?.competitions)||event.competitions.length!==1)return {safe:false,note:'Unverified game status in the league safety feed.'};
      const competition=event.competitions[0],type=competition?.status?.type,start=Date.parse(competition?.date||event.date||'');
      if(!event.id||event.season?.year!==season.year||!type||!['pre','in','post'].includes(type.state)||!Array.isArray(competition.competitors)||competition.competitors.length!==2||competition.competitors.some(team=>!/^\d{1,12}$/.test(String(team?.id||'')))||competition.competitors[0].id===competition.competitors[1].id)return {safe:false,note:'Unverified game status in the league safety feed.'};
      // A date response outside the requested adjacent days cannot establish
      // complete coverage (some provider errors return the default scoreboard).
      if(!Number.isFinite(start)||!dates.includes(dateAt(start)))return {safe:false,note:'League safety date coverage is unverified.'};
      if(type.state==='in'||type.state==='pre'&&type.completed!==false||type.state==='post'&&type.completed!==true||type.state==='pre'&&start<=now+CONTENT_QUIET_MS+GUARD_MAX_AGE_MS)return {safe:false,note:'Updates held while a game is live, starting soon, or awaiting a confirmed result.'};
      if(/suspend|postpon|cancel|delay|abandon/i.test(`${type.name||''} ${type.description||''}`))return {safe:false,note:'Updates held while a game status is uncertain.'};
      evidence.push([event.id,type.state,type.completed===true,start,competition.competitors.map(team=>[String(team.id||''),team.score??null]).sort()]);
    }
  }
  return {safe:true,season,signature:JSON.stringify([dateAt(now),season,...evidence.sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]),note:'Fresh league coverage reports no active or imminent games.'};
}

export function normalizeTeamDivision(raw,teamId,{season,fetchedAt,url}={}){
  const team=raw?.team,summary=text(team?.standingSummary,50);
  if(String(team?.id)!==String(teamId)||team?.groups?.isConference!==false||!/^\d+$/.test(String(team?.groups?.id))||!/^(?:1st|2nd|3rd|4th) in (?:AFC|NFC) (?:North|South|East|West)$/.test(summary)||season?.type!==2)throw new Error('Verified NFL division summary is unavailable.');
  return {id:`team-division:NFL:${teamId}`,kind:'team-division',league:'NFL',teamId:String(teamId),summary,season,source:{name:'ESPN',url},fetchedAt,status:'ready',note:'Source division summary acquired during a verified quiet NFL window.'};
}
export function attachTeamDivisions(feed,{now=Date.now()}={}){
  const rows=(feed.content?.teamDivisions||[]).filter(r=>r.kind==='team-division'&&r.league==='NFL'&&['ready','held'].includes(r.status)&&r.summary&&r.safeAt);
  const nhl=feed.content?.nhlHeaderStandings,checked=Date.parse(nhl?.fetchedAt),safe=Date.parse(nhl?.safeAt);
  const nhlSafe=feed.provider==='espn'&&!feed.sourceDatePinned&&!feed.stale&&nhl?.id==='standings:NHL'&&nhl.league==='NHL'&&nhl.kind==='standings'&&nhl.status==='ready'&&nhl.divisionOrderVerified===true&&nhl.source?.name==='ESPN'&&nhl.source.url===contentUrls('NHL','2026-01-01').standings&&Number.isFinite(checked)&&Number.isFinite(safe)&&checked<=safe&&safe<=now&&now-checked<=CONTENT_TTL_MS;
  for(const game of feed.games||[])for(const team of game.teams||[]){
    delete team.divisionStandingSummary;delete team.divisionStandingSource;delete team.nhlDivisionStanding;
    const row=game.league==='NFL'&&rows.find(r=>r.teamId===team.id);
    if(row){team.divisionStandingSummary=row.summary;team.divisionStandingSource={url:row.source.url,fetchedAt:row.fetchedAt,safeAt:row.safeAt,season:row.season,status:row.status};}
    if(!nhlSafe||game.league!=='NHL'||game.status!=='scheduled'||game.sample||game.scoreboardStale||game.statsStale||game.displayFrozen||game.displayBuffering||game.preview?.stale||game.timeTbd||/cancel|postpon|suspend|abandon|delay/i.test(`${game.scheduleStatus||''} ${game.statusLabel||''}`)||!Number.isFinite(Date.parse(game.startsAt))||Date.parse(game.startsAt)<=now+60000||nhl.season?.type!==2||game.season?.type!==2||nhl.season.year!==game.season.year)continue;
    const matches=(nhl.groups||[]).flatMap(g=>g.rows||[]).filter(r=>r.team?.provider==='espn'&&r.team.id===String(team.id));
    if(matches.length!==1)continue;const standing=matches[0],division=NHL_DIVISIONS[standing.divisionId],record=`${standing.values.wins}-${standing.values.losses}-${standing.values.overtimeLosses}`;
    if(!division||standing.conferenceId!==division[0]||standing.division!==division[1]||!Number.isInteger(standing.rank)||standing.rank<1||standing.rank>8||String(team.record||'').trim().replace(/\s*[-–]\s*/g,'-')!==record)continue;
    team.nhlDivisionStanding={teamId:String(team.id),divisionId:standing.divisionId,division:division[2],rank:standing.rank,record,source:{...nhl.source,fetchedAt:nhl.fetchedAt,safeAt:nhl.safeAt,season:nhl.season,status:nhl.status}};
  }
}
// Re-run source normalization and the recorded independent scoreboard checks.
// A ready/held flag or arbitrary provider cache entry is never a restore proof.
const exactKeys=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===[...keys].sort().join(',');
const timestamp=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(Date.parse(value)).toISOString()===value?Date.parse(value):NaN;
// Store only fields consumed by our normalizers/checker, not oversized provider
// metadata. The selected source payload is validated again when reading it.
const pick=(value,keys)=>Object.fromEntries(keys.filter(key=>value?.[key]!==undefined).map(key=>[key,value[key]]));
const sourceSeason=raw=>({...pick(raw,['year','displayName']),type:pick(raw?.type,['type','id'])});
function compactTeam(raw){const team=teamOf(raw);return {id:team.id,displayName:team.name,abbreviation:team.code,logo:team.logo};}
function compactSource(item,raw){
  if(item.kind==='team-division')return {team:pick(raw.team,['id','standingSummary','groups'])};
  if(item.kind==='leaders')return {league:{abbreviation:raw.league.abbreviation},requestedSeason:sourceSeason(raw.requestedSeason),leaders:{categories:raw.leaders.categories.filter(category=>category.name===item.category).map(category=>({name:category.name,leaders:category.leaders.slice(0,10).map(row=>({...pick(row,['value','displayValue']),athlete:{...pick(row.athlete,['id','displayName','headshot']),...(row.athlete.position?{position:pick(row.athlete.position,['abbreviation'])}:{})},team:compactTeam(row.team)}))}))}};
  if(isBasketball(item.league)){const group=node=>({...pick(node,['id','name']),...(node.standings?{standings:{...pick(node.standings,['season','seasonType','seasonDisplayName']),entries:node.standings.entries.map(row=>({team:compactTeam(row.team),stats:row.stats.filter(stat=>['wins','losses','winPercent','playoffSeed','vsconf'].includes(stat.name)||stat.type==='vsconf').map(stat=>pick(stat,['name','value','type','displayValue']))}))}}:{}),...(node.children?{children:node.children.map(group)}:{})});return {abbreviation:raw.abbreviation,season:{year:raw.season.year},children:raw.children.map(group)};}
  if(item.league==='NCAAF'){const group=node=>({...pick(node,['id','name']),...(node.standings?{standings:{...pick(node.standings,['season','seasonType','seasonDisplayName']),entries:node.standings.entries.map(row=>({team:compactTeam(row.team),stats:row.stats.filter(stat=>['total','vsconf'].includes(stat.type)).map(stat=>pick(stat,['type','displayValue']))}))}}:{}),...(node.children?{children:node.children.map(group)}:{})});return {...pick(raw,['id','uid','name']),season:{year:raw.season.year},children:raw.children.map(group)};}
  return {abbreviation:raw.abbreviation,season:{year:raw.season.year},children:raw.children.map(conference=>({...pick(conference,['id','name']),children:conference.children.map(division=>({...pick(division,['id','name']),standings:{...pick(division.standings,['season','seasonType','seasonDisplayName']),entries:division.standings.entries.map(row=>({team:compactTeam(row.team),stats:row.stats.map(stat=>pick(stat,['name','value']))}))}}))}))};
}
function compactBoards(results){
  return results.map(result=>({fetchedAt:result.fetchedAt,stale:result.stale===true,error:result.error||null,data:{...(Array.isArray(result.data.groups)?{groups:result.data.groups}:{}),leagues:result.data.leagues.filter(Boolean).map(league=>({abbreviation:league.abbreviation,season:sourceSeason(league.season)})),events:result.data.events.map(event=>({...pick(event,['id','date']),season:pick(event.season,['year']),competitions:event.competitions.map(game=>({date:game.date,status:{type:pick(game.status.type,['state','completed','name','description'])},competitors:game.competitors.map(team=>pick(team,['id','score']))}))}))}}));
}
function snapshotData(entry,now){
  if(!exactKeys(entry,['provider','policy','item','url','fetchedAt','safeAt','proof','raw'])||entry.provider!=='espn'||entry.policy!=='quiet-window-v1')throw Error('Unverified snapshot provenance.');
  const {item,proof}=entry;
  if(!item||!Object.hasOwn(PATHS,item.league)||!['standings','leaders','team-division'].includes(item.kind))throw Error('Invalid snapshot kind.');
  const keys=['id','kind','league',...(item.kind==='leaders'?['category']:item.kind==='team-division'?['teamId']:[])];
  const id=item.kind==='team-division'?`team-division:NFL:${item.teamId}`:idOf(item);
  if(!exactKeys(item,keys)||item.id!==id||item.kind==='team-division'&&(item.league!=='NFL'||!/^\d{1,12}$/.test(item.teamId))||item.kind==='leaders'&&!Object.hasOwn(CATEGORY_NAMES[item.league],item.category))throw Error('Invalid snapshot identity.');
  const fetched=timestamp(entry.fetchedAt),safe=timestamp(entry.safeAt);
  if(!Number.isFinite(fetched)||!Number.isFinite(safe)||fetched>safe||safe>now||now-fetched>MAX_HELD_MS||safe-fetched>CONTENT_TTL_MS)throw Error('Expired or invalid snapshot time.');
  const url=item.kind==='team-division'?`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${item.teamId}`:contentUrls(item.league,dateAt(safe))[item.kind];
  if(entry.url!==url||!exactKeys(proof,['since','checkedAt','signature','boards'])||!Number.isFinite(proof.since)||!Number.isFinite(proof.checkedAt)||proof.since>fetched||proof.checkedAt<proof.since||safe-proof.since<CONTENT_QUIET_MS||proof.checkedAt>safe||safe-proof.checkedAt>GUARD_MAX_AGE_MS||!Array.isArray(proof.boards))throw Error('Invalid snapshot quiet-window proof.');
  const guard=checkQuietBoards(proof.boards,item.league,safe);
  if(!guard.safe||guard.signature!==proof.signature)throw Error('Snapshot safety evidence is unverified.');
  const options={fetchedAt:entry.fetchedAt,url,season:guard.season};
  const data=item.kind==='standings'?normalizeStandings(entry.raw,item.league,options):item.kind==='leaders'?normalizeLeaders(entry.raw,item.league,item.category,options):normalizeTeamDivision(entry.raw,item.teamId,options);
  if(data.season.year!==guard.season.year||item.kind!=='standings'&&data.season.type!==guard.season.type)throw Error('Snapshot season mismatch.');
  return {...data,safeAt:entry.safeAt};
}
// This check establishes current season identity only, including during play.
// It cannot authorize aggregate acquisition; checkQuietBoards still owns that.
function currentSeason(results,league,now){
  if(results.length!==(league==='NCAAF'?4:2))return null;
  let season=null;
  for(const [index,result] of results.entries()){
    const checked=timestamp(result?.fetchedAt),raw=result?.data;
    if(result?.error||result?.stale||!Number.isFinite(checked)||checked>now||now-checked>GUARD_MAX_AGE_MS||!Array.isArray(raw?.events)||raw.events.length>maxEvents(league)||league==='NCAAB'&&JSON.stringify(raw.groups)!==JSON.stringify(['50'])||league==='NCAAF'&&JSON.stringify(raw.groups)!==JSON.stringify([index%2?'81':'80'])||!Array.isArray(raw?.leagues))return null;
    const next=seasonOf(raw.leagues.find(row=>row?.abbreviation===sourceLeague(league))?.season);
    if(!next||season&&JSON.stringify(next)!==JSON.stringify(season))return null;
    for(const event of raw.events){
      if(event?.season?.year!==next.year||!Array.isArray(event.competitions)||event.competitions.length!==1||!['pre','in','post'].includes(event.competitions[0]?.status?.type?.state))return null;
      const game=event.competitions[0],type=game.status.type,start=Date.parse(game.date||event.date||'');
      if(!event.id||!Array.isArray(game.competitors)||game.competitors.length!==2||game.competitors.some(team=>!/^\d{1,12}$/.test(String(team?.id||'')))||String(game.competitors[0].id)===String(game.competitors[1].id)||type.state==='pre'&&type.completed!==false||type.state==='post'&&type.completed!==true)return null;
      if(!Number.isFinite(start)||![shiftDate(dateAt(now),-1),dateAt(now),shiftDate(dateAt(now),1)].includes(dateAt(start)))return null;
    }
    season=next;
  }
  return season;
}
export class LeagueContent{
  constructor({resource=null,ufcFetcher=null,now=()=>Date.now(),budgetMs=6000,dataDir=null}={}){this.boxingRankings=new BoxingRankings({dataDir,fetcher:ufcFetcher||fetch,now});this.ufcRankings=new UfcRankingsRefreshService({dataDir,fetcher:ufcFetcher,now});this.resource=resource;this.now=now;this.playerPreviews=new PlayerPreviewService({resource:(...args)=>this.resource(...args),now});this.budgetMs=budgetMs;this.safe=new Map();this.leagues=new Map();this.notes=new Map();this.vetoes=new Map();this.pending=null;this.lastNow=null;this.store=new LeagueSnapshotStore(dataDir);this.restored=new Map();this.persisted=new Map();this.loading=null;this.loaded=false;this.storeDirty=false;this.persistenceError=null;}
  async load(){
    if(!this.loading)this.loading=this.store.load(this.now(),snapshotData).then(rows=>{for(const {entry,data} of rows){this.restored.set(data.id,{entry,data});this.persisted.set(data.id,entry);}});
    await this.loading;this.loaded=true;
  }
  accept(item,data,result,url,record,guardResults){
    data.safeAt=new Date(this.now()).toISOString();
    // Matchup leaders are bounded, in-memory pregame snapshots. A restart must
    // establish a fresh quiet window; existing persisted league proofs stay intact.
    if(item.kind==='matchup-leaders'){this.safe.set(item.id,data);this.notes.set(item.id,data.note);return;}
    const identity={id:item.id,kind:item.kind,league:item.league,...(item.kind==='leaders'?{category:item.category}:item.kind==='team-division'?{teamId:item.teamId}:{})};
    const entry={provider:'espn',policy:'quiet-window-v1',item:identity,url,fetchedAt:result.fetchedAt,safeAt:data.safeAt,proof:{since:record.since,checkedAt:record.checkedAt,signature:record.signature,boards:compactBoards(guardResults)},raw:compactSource(item,result.data)};
    // Validate before persisting with the same policy used by the next process.
    snapshotData(entry,this.now());
    this.safe.set(item.id,data);this.restored.delete(item.id);this.persisted.set(item.id,entry);this.storeDirty=true;this.notes.set(item.id,data.note);
  }
  async persist(){
    if(!this.storeDirty)return;
    const now=this.now();
    for(const [id,entry] of this.persisted){try{snapshotData(entry,now);}catch{this.persisted.delete(id);}}
    try{await this.store.save([...this.persisted.values()],now);this.storeDirty=false;this.persistenceError=null;}
    catch(error){this.persistenceError=error.message;}
  }
  restoreSeason(league,season){
    if(!season)return;
    for(const [id,{entry,data}] of this.restored){
      if(data.league!==league)continue;
      this.restored.delete(id);
      if(data.season.year!==season.year||data.kind!=='standings'&&data.season.type!==season.type){this.persisted.delete(id);this.storeDirty=true;continue;}
      try{snapshotData(entry,this.now());this.safe.set(id,data);this.notes.set(id,'Restored a verified safe snapshot after restart.');}
      catch{this.persisted.delete(id);this.storeDirty=true;}
    }
  }
  requested(config){
    if((config?.statsCards?.enabled??config?.tvPlaylist?.enabled)!==true)return [];
    return [...new Map((config.tvPlaylist.items||[]).filter(item=>item.enabled!==false&&Object.hasOwn(PATHS,item.league)&&(item.kind==='standings'||item.kind==='leaders'&&CATEGORY_NAMES[item.league]?.[item.category])).map(item=>[idOf(item),{id:idOf(item),kind:item.kind,league:item.league,category:item.category}])).values()].slice(0,MAX_CONTENT_DATASETS);
  }
  unavailable(item,note){const {game,...identity}=item;return {...identity,...(game?{gameId:game.id,eventId:game.eventId}:{}),title:item.kind==='standings'?`${item.league} standings`:`${item.league} ${CATEGORY_NAMES[item.league]?.[item.category]||'leaders'}`,season:null,source:{name:'ESPN',url:item.kind==='matchup-leaders'?matchupLeaderUrl(item.game):item.kind==='team-division'?`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${item.teamId}`:contentUrls(item.league,dateAt(this.now()))[item.kind]},status:'unavailable',note,fetchedAt:null,groups:[],rows:[]};}
  async get(config,feedState,options={}){
    const content=await this.getEspn(config,feedState,options);
    const cardsOn=(config?.statsCards?.enabled??config?.tvPlaylist?.enabled)===true;
    const categories=cardsOn?[...new Set((config.tvPlaylist?.items||[]).filter(item=>item.enabled!==false&&item.kind==='leaders'&&item.league==='UFC'&&UFC_RANKING_CATEGORIES.includes(item.category)).map(item=>item.category))]:[];
    const supported=feedState?.provider==='espn'&&!feedState.sourceDatePinned,now=this.now();
    const header=supported&&!feedState.stale&&needsUfcMatchupRanks(feedState.games,now);
    if(!cardsOn&&!header)return content;
    if(cardsOn&&config.tvPlaylist?.items?.some(i=>i.enabled!==false&&i.kind==='leaders'&&i.league==='BOXING'&&i.category===BOXING_RANK_CATEGORY))
      content.datasets.push(await this.boxingRankings.get({supported,waitForRefresh:options.waitForRefresh!==false}));
    const requests=[...new Set([...categories,...(header?['rankingsMedia']:[])])];
    let rankings;
    if(!supported)rankings=categories.map(category=>({...loadBundledUfcRankings({category,now}),status:'unavailable',groups:[],rows:[],note:feedState?.sourceDatePinned?'Current UFC rankings are unavailable with a dated game feed.':'Official UFC rankings require the live provider. No factual rows are mixed with sample games.'}));
    else rankings=await this.ufcRankings.get(requests,{waitForRefresh:options.waitForRefresh!==false}).catch(()=>requests.map(category=>({...loadBundledUfcRankings({category,now}),refreshStatus:'failed',note:'Refresh unavailable · saved rankings retained'})));
    const output=cardsOn?{...content,datasets:[...(content.datasets||[]),...rankings.filter(row=>categories.includes(row.category))]}:content;
    if(!header)return output;
    const active=ufcMatchupRankings(feedState.games,rankings.find(row=>row.category==='rankingsMedia'),now);
    return Object.keys(active).length?{...output,ufcMatchupRanks:active}:output;
  }
  async getEspn(config,feedState,{waitForRefresh=true}={}){
    if(this.store.file&&!this.loaded)await this.load();
    const selectedIds=new Set([config.selectedId,...(config.selectedIds||[]),...(feedState?.rotation?.entries||[]).map(e=>e.gameId)].filter(Boolean));
    const headerTeams=[...new Set((feedState?.games||[]).filter(g=>g.league==='NFL'&&!g.sample&&selectedIds.has(g.id)).flatMap(g=>g.teams||[]).map(t=>t.id).filter(id=>/^\d{1,12}$/.test(id)))].slice(0,8);
    const matchups=(feedState?.games||[]).filter(g=>MATCHUP_PATHS[g.league]&&!g.sample&&selectedIds.has(g.id)&&g.season&&matchupLeaderUrl(g)).slice(0,32).map(game=>({id:`matchup-leaders:${game.id}`,kind:'matchup-leaders',league:game.league,game}));
    const playerTask=this.playerPreviews.get(matchups,{enabled:Boolean(this.resource)&&feedState?.provider==='espn'&&!feedState?.sourceDatePinned,waitForRefresh});
    const requested=this.requested(config),requestedIds=new Set(requested.map(item=>item.id));
    const nhlHeader=(feedState?.games||[]).some(g=>g.league==='NHL'&&g.status==='scheduled'&&!g.sample&&selectedIds.has(g.id));
    const items=[...requested,...headerTeams.map(teamId=>({id:`team-division:NFL:${teamId}`,kind:'team-division',league:'NFL',teamId})),...(nhlHeader&&!requestedIds.has('standings:NHL')?[{id:'standings:NHL',kind:'standings',league:'NHL'}]:[])],now=this.now();
    if(!items.length)return {datasets:[],matchupLeaders:await playerTask,policy:'Safe league snapshots; current aggregates are withheld during active or uncertain games.'};
    const visibleItems=items.filter(item=>item.id!=='standings:NHL'||requestedIds.has(item.id));
    if(feedState?.sourceDatePinned)return {datasets:visibleItems.map(item=>this.unavailable(item,'Current league totals are unavailable with a dated game feed.'))};
    if(!this.resource||feedState?.provider!=='espn')return {datasets:visibleItems.map(item=>this.unavailable(item,'League content requires the ESPN provider. No sample rows are substituted.'))};
    if(this.lastNow!==null&&now<this.lastNow){this.safe.clear();this.leagues.clear();this.notes.clear();this.vetoes.clear();this.restored.clear();this.persisted.clear();this.storeDirty=true;}this.lastNow=now;
    for(const league of [...new Set(items.map(item=>item.league))]){
      if((feedState.games||[]).some(game=>game.league===league&&!game.sample&&(game.status==='inprogress'||game.status==='scheduled'&&Number.isFinite(Date.parse(game.startsAt||''))&&Date.parse(game.startsAt)<=now+CONTENT_QUIET_MS+GUARD_MAX_AGE_MS))){
        this.vetoes.set(league,now+90000);
        for(const item of items.filter(item=>item.league===league))this.notes.set(item.id,'Updates held because the game feed reports a live, imminent, or overdue game.');
      }
    }
    // The server opts out of waiting so aggregate work never extends the
    // existing game poll cycle. Coalesce callers, observe every new game-feed
    // veto above, and contain unexpected refresh failures in both modes.
    if(!this.pending)this.pending=this.refresh(items).catch(error=>{
      for(const item of items){this.leagues.delete(item.league);this.notes.set(item.id,`League source unavailable: ${text(error?.message||'Refresh failed.',180)}`);}
    }).finally(async()=>{await this.persist();this.pending=null;});
    if(waitForRefresh)await this.pending;
    const projectedNow=this.now();
    const projected=items.map(item=>{
      const saved=this.safe.get(item.id),note=this.notes.get(item.id)||'Waiting for a verified safe league snapshot.';
      if(!saved||projectedNow<Date.parse(saved.fetchedAt)||projectedNow-Date.parse(saved.fetchedAt)>MAX_HELD_MS)return this.unavailable(item,`${note} No current verified safe snapshot is available. Enabling the scrolling rail cannot create one during live play.`);
      const held=note!==saved.note;
      return {...structuredClone(saved),status:held?'held':'ready',note:held?`${note} Showing the safe snapshot checked ${saved.fetchedAt}.`:saved.note};
    });
    return {datasets:projected.filter(row=>!['team-division','matchup-leaders'].includes(row.kind)&&(row.id!=='standings:NHL'||requestedIds.has(row.id))),matchupLeaders:await playerTask,teamDivisions:projected.filter(row=>row.kind==='team-division'),...(nhlHeader?{nhlHeaderStandings:projected.find(row=>row.id==='standings:NHL')}:{}),policy:'No live aggregates: safe snapshots freeze during active or uncertain games. Cold loads wait for verified quiet coverage.'};
  }
  async refresh(items){
    const deadline=Date.now()+this.budgetMs;
    for(const league of [...new Set(items.map(item=>item.league))]){
      const selected=items.filter(item=>item.league===league),now=this.now(),urls=matchupSafetyUrls(league,dateAt(now));
      const setNote=note=>selected.forEach(item=>this.notes.set(item.id,note));
      const needsRestore=[...this.restored.values()].some(row=>row.data.league===league);
      if((this.vetoes.get(league)||0)>now&&!needsRestore){this.leagues.delete(league);setNote('Updates held because the game feed reports a live, imminent, or overdue game.');continue;}
      if(Date.now()>=deadline){setNote('League content refresh deferred to preserve the game update budget.');continue;}
      const guardResults=[];
      for(let offset=0;offset<urls.boards.length;offset+=2)guardResults.push(...await Promise.all(urls.boards.slice(offset,offset+2).map(url=>this.resource(url,GUARD_TTL_MS,{deadline}).catch(error=>({error:error.message,stale:true})))));
      this.restoreSeason(league,currentSeason(guardResults,league,this.now()));
      const guard=checkQuietBoards(guardResults,league,this.now());
      let record=this.leagues.get(league);
      if((this.vetoes.get(league)||0)>this.now()){this.leagues.delete(league);setNote('Updates held because the game feed reported active play during the safety check.');continue;}
      if(!guard.safe){this.leagues.delete(league);setNote(guard.note);continue;}
      if(!record||record.signature!==guard.signature||now-record.checkedAt>90000){record={signature:guard.signature,since:now,checkedAt:now};this.leagues.set(league,record);}
      record.checkedAt=now;
      if(now-record.since<CONTENT_QUIET_MS){setNote('Verifying a quiet league window for 120 seconds before updating season totals.');continue;}
      // Header metadata uses the same quiet-window proof and bounded background
      // budget. It is never acquired cold during active or uncertain NFL play.
      for(const item of selected.filter(item=>item.kind==='team-division')){
        const saved=this.safe.get(item.id);
        if(saved&&saved.season.year===guard.season.year&&now-Date.parse(saved.fetchedAt)<CONTENT_TTL_MS){this.notes.set(item.id,saved.note);continue;}
        if(guard.season.type!==2||Date.now()>=deadline)continue;
        const url=`https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${item.teamId}`;
        const result=await this.resource(url,CONTENT_TTL_MS,{deadline}).catch(error=>({error:error.message,stale:true}));
        const checked=Date.parse(result.fetchedAt||'');
        if(result.error||result.stale||!Number.isFinite(checked)||checked<record.since||checked>this.now()||this.now()-checked>CONTENT_TTL_MS)continue;
        if((this.vetoes.get(league)||0)>this.now()||!checkQuietBoards(guardResults,league,this.now()).safe){this.leagues.delete(league);setNote('Updates held because league safety coverage changed during the request.');break;}
        try{const data=normalizeTeamDivision(result.data,item.teamId,{season:guard.season,fetchedAt:result.fetchedAt,url});this.accept(item,data,result,url,record,guardResults);}catch(error){this.notes.set(item.id,error.message);}
      }
      for(const kind of ['standings','leaders']){
        const wanted=selected.filter(item=>item.kind===kind);if(!wanted.length)continue;
        if(wanted.every(item=>{const safe=this.safe.get(item.id);return safe&&safe.season.year===guard.season.year&&(kind==='standings'||safe.season.type===guard.season.type)&&now-Date.parse(safe.fetchedAt)<CONTENT_TTL_MS;})){for(const item of wanted)this.notes.set(item.id,this.safe.get(item.id).note);continue;}
        if(Date.now()>=deadline){wanted.forEach(item=>this.notes.set(item.id,'League content refresh deferred to preserve the game update budget.'));continue;}
        const result=await this.resource(urls[kind],CONTENT_TTL_MS,{deadline}).catch(error=>({error:error.message,stale:true}));
        // A cache acquired before this quiet window cannot be newly blessed as
        // safe after a restart/active interval. Wait for its normal TTL, not a
        // cache-busting request or altered provider request schedule.
        const checked=Date.parse(result.fetchedAt||'');
        if(result.error||result.stale||!Number.isFinite(checked)||checked<record.since||checked>this.now()||this.now()-checked>CONTENT_TTL_MS){wanted.forEach(item=>this.notes.set(item.id,result.error?`League source unavailable: ${text(result.error,180)}`:'Waiting for a new aggregate checked inside the verified quiet window.'));continue;}
        // The clock may cross kickoff while the request is in flight. Recheck
        // the same evidence against the finish time before accepting any rows.
        if((this.vetoes.get(league)||0)>this.now()||!checkQuietBoards(guardResults,league,this.now()).safe){this.leagues.delete(league);setNote('Updates held because league safety coverage changed during the request.');continue;}
        for(const item of wanted){try{
          const data=kind==='standings'?normalizeStandings(result.data,league,{fetchedAt:result.fetchedAt,url:urls[kind]}):normalizeLeaders(result.data,league,item.category,{fetchedAt:result.fetchedAt,url:urls[kind]});
          if(!rowsOf(data).length)throw new Error('No verified rows supplied.');
          if(data.season.year!==guard.season.year||kind==='leaders'&&data.season.type!==guard.season.type)throw new Error('Aggregate season does not match the current league safety feed.');
          this.accept(item,data,result,urls[kind],record,guardResults);
        }catch(error){this.notes.set(item.id,`League source unavailable: ${text(error.message,180)}`);}}
      }
    }
  }
}

export const BOXING_RANK_SOURCE='https://tbrb.org/mens-rankings';
export const BOXING_RANK_CATEGORY='rankingsTbrb';
const names='Heavyweight|Cruiserweight|Light Heavyweight|Super Middleweight|Middleweight|Junior Middleweight|Welterweight|Junior Welterweight|Lightweight|Junior Lightweight|Featherweight|Junior Featherweight|Bantamweight|Junior Bantamweight|Flyweight|Junior Flyweight|Strawweight'.split('|');
const entities={amp:'&',quot:'"',apos:"'",nbsp:' ',lsquo:'‘',rsquo:'’',ndash:'–',mdash:'—'};
const plain=s=>s.replace(/<[^>]+>/g,' ').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(m,key)=>key.startsWith('#')?String.fromCodePoint(key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1))):entities[key]??m).replace(/\s+/g,' ').trim();
const bad=()=>{throw Error('Unrecognized or incomplete TBRB rankings');};
function check(raw){
 if(!Array.isArray(raw)||raw.length!==names.length)bad();
 return raw.map((list,i)=>{
  if(!Array.isArray(list)||list.length<10||list.length>11)bad();
  const seen=new Set();
  const rows=list.map(([rank,name,record,nationality],j)=>{
   const champion=rank===0;
   if((champion?j!==0:rank!==j+(list[0][0]===0?0:1))||typeof name!=='string'||name.length>90||!/[\p{L}]/u.test(name)||/[<>&\x00-\x1f]/.test(name)||seen.has(name))bad();
   seen.add(name);
   return {role:champion?'champion':'contender',rank:champion?null:rank,displayRank:champion?'C':String(rank),displayValue:champion?'C':String(rank),name,record:typeof record==='string'&&/^[\d\s()\-]+$/.test(record)?record:null,nationality:typeof nationality==='string'&&/^[A-Z]{2,4}$/.test(nationality)?nationality:null};
  });
  if(rows.at(-1).rank!==10)bad();
  return {id:names[i].toLowerCase().replace(/ /g,'-'),divisionName:names[i],rows};
 });
}
export function parseBoxingRankings(html){
 if(typeof html!=='string'||html.length>1_200_000)bad();
 const headings=[...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)];
 const groups=new Map();
 for(const [i,heading] of headings.entries()){
  const key=plain(heading[1]).split('(')[0].trim().toLowerCase();
  if(!names.some(n=>n.toLowerCase()===key))continue;
  if(groups.has(key))bad();
  const section=html.slice(heading.index+heading[0].length,headings[i+1]?.index??html.length);
  const table=section.match(/<table\b[^>]*class=["'][^"']*\btablepress\b[^"']*["'][^>]*>([\s\S]*?)<\/table>/i)?.[1];
  if(!table||!['Name','Record','Nationality','Last Week'].every(label=>new RegExp('>\\s*'+label+'\\s*<','i').test(table)))bad();
  const tbody=table.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i)?.[1];
  if(!tbody)bad();
  const rows=[...tbody.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].flatMap(([,row],j)=>{
   const cells=[...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>m[1]);
   if(cells.length!==5)bad();
   const [label,name,record,country]=cells.map(plain);
   if(j===0&&/\bcrown-icon\.png/i.test(cells[0])){
    if(/^(open|vacant)\b/i.test(name))return [];
    return [[0,name,record,country]];
   }
   if(!/^(?:[1-9]|10)$/.test(label))bad();
   return [[Number(label),name,record,country]];
  });
  groups.set(key,rows);
 }
 const rows=names.map(n=>groups.get(n.toLowerCase()));
 check(rows);
 return rows;
}
const bundled={"source":"https://tbrb.org/mens-rankings","checkedAt":"2026-12-04T05:53:24.078Z","rows":[[[0,"Oleksandr Usyk","25-0-0 (16)","UKR"],[1,"Daniel Dubois","24-3-0 (23)","ENG"],[2,"Agit Kabayel","28-0-0 (20)","GER"],[3,"Filip Hrgovic","21-1-0 (16)","HRV"],[4,"Tyson Fury","36-2-1 (25)","ENG"],[5,"Frank Sanchez","26-1-0 (19)","CUB"],[6,"Efe Ajagba","21-1-1 (15)","NGA"],[7,"Murat Gassiev","34-2-0 (27)","RUS"],[8,"Moses Itauma","14-1-0 (12)","ENG"],[9,"Deontay Wilder","45-4-1 (43)","USA"],[10,"Justis Huni","13-1-0 (7)","AUS"]],[[0,"Jai Opetaia","31-0-0 (24)","AUS"],[1,"David Benavidez","32-0-0 (26)","USA"],[2,"Gilberto Ramirez","48-2-0 (30)","MEX"],[3,"Robin Sirwan Safar","20-0-0 (13)","SWE"],[4,"Viddal Riley","15-0-0 (7)","ENG"],[5,"Cheavon Clarke","13-2-0 (10)","ENG"],[6,"Noel Gevor Mikaelyan","28-4-0 (12)","ARM"],[7,"Badou Jack","29-4-3 (17)","SWE"],[8,"Leonardo Mosquea","19-0-0 (12)","FRA"],[9,"Chris Billam-Smith","22-3-0 (14)","ENG"],[10,"Yamil Alberto Peralta","18-2-1 (10)","ARG"]],[[0,"Dmitry Bivol","25-1-0 (12)","RUS"],[1,"Willie Hutchinson","21-2-0 (14)","SCO"],[2,"Ali Izmailov","15-0-0 (10)","RUS"],[3,"Radivoje Kalajdzic","31-3-0 (22)","USA"],[4,"Umar Dzambekov","15-0-0 (11)","AUT"],[5,"Lerrone Richards","19-2-0 (4)","ENG"],[6,"Najee Lopez","17-0-0 (14)","PR"],[7,"Albert Ramirez","23-0-0 (19)","VEN"],[8,"Zak Chelli","17-3-1 (9)","ENG"],[9,"Joshua Buatsi","20-2-0 (13)","ENG"],[10,"Imam Khataev","13-1-0 (12)","RUS"]],[[0,"Saul Alvarez","64-3-2 (39)","MEX"],[1,"Osleys Iglesias","15-0-0 (14)","CUB"],[2,"Lester Martinez","21-0-1 (17)","GTM"],[3,"Christian Mbilli","29-1-1 (24)","FRA"],[4,"Darius Fulghum","16-1-1 (13)","USA"],[5,"Jacob Bank","20-0-0 (11)","DEN"],[6,"Jaime Munguia","47-2-0 (35)","MEX"],[7,"Hamzah Sheeraz","24-0-1 (19)","ENG"],[8,"Diego Pacheco","26-1-0 (19)","USA"],[9,"Pavel Silyagin","18-1-1 (7)","RUS"],[10,"Bruno Surace","27-1-2 (5)","FRA"]],[[1,"Carlos Adames","26-1-1 (18)","DR"],[2,"Yoenli Hernandez","12-0-0 (9)","CUB"],[3,"Erislandy Lara","32-3-3 (19)","USA"],[4,"Denzel Bentley","23-3-1 (18)","ENG"],[5,"Aaron McKenna","21-0-0 (10)","IRL"],[6,"Amari Jones","18-0-0 (16)","USA"],[7,"Vito Mielnicki Jr","24-1-0 (13)","USA"],[8,"Jahi Tucker","17-1-1 (7)","USA"],[9,"Jesus Ramos Jr","24-1-0 (19)","USA"],[10,"Andreas Katzourakis","17-0-0 (11)","GRE"]],[[1,"Jaron Ennis","36-0-0 (32)","USA"],[2,"Sebastian Fundora","25-1-1 (17)","USA"],[3,"Vergil Ortiz Jr.","24-0-0 (22)","USA"],[4,"Josh Kelly","19-1-1 (9)","ENG"],[5,"Xander Zayas","23-1-0 (13)","PR"],[6,"Abass Baraou","18-2-0 (9)","GER"],[7,"Israil Madrimov","11-2-1 (7)","UZB"],[8,"Ermal Hadribeaj","23-1-1 (8)","ARG"],[9,"Bakhram Murtazaliev","23-1-0 (17)","RUS"],[10,"Pavel Sosulin","18-0-0 (9)","RUS"]],[[1,"Devin Haney","33-0-0 (15)","USA"],[2,"Teofimo Lopez","23-2-0 (13)","USA"],[3,"Ryan Garcia","26-2-0 (21)","USA"],[4,"Brian Norman Jr.","29-1-0 (23)","USA"],[5,"Jack Catterall","33-2-0 (14)","ENG"],[6,"Liam Paro","28-1-0 (16)","AUS"],[7,"Delante Johnson","18-0-0 (8)","USA"],[8,"Rolando Romero","17-3-0 (13)","USA"],[9,"Alexis Rocha","27-2-1 (16)","USA"],[10,"Abel Ramos","29-6-3 (22)","USA"]],[[0,"Shakur Stevenson","25-0-0 (11)","USA"],[1,"Dalton Smith","20-0-0 (14)","ENG"],[2,"Alberto Puello","25-2-0 (11)","DR"],[3,"Gary Antuanne Russell","19-1-0 (17)","USA"],[4,"Keyshawn Davis","15-0-0 (10)","USA"],[5,"Isaac Cruz","29-3-2 (19)","MEX"],[6,"Lamont Roach, Jr.","25-2-3 (10)","USA"],[7,"Subriel Matias","23-3-0 (22)","PR"],[8,"Adam Azim","15-0-0 (12)","ENG"],[9,"Jhon Orobio","20-0-0 (18)","COL"],[10,"Sandor Martin","43-4-0 (15)","ESP"]],[[1,"Raymond Muratalla","25-0-0 (17)","USA"],[2,"William Zepeda","34-1-0 (27)","MEX"],[3,"Abdullah Mason","21-0-0 (18)","USA"],[4,"Jose Valenzuela","16-3-0 (10)","USA"],[5,"Floyd Schofield","20-0-0 (13)","USA"],[6,"Andy Cruz","8-1-0 (4)","CUB"],[7,"Andres Cortes","26-0-0 (13)","USA"],[8,"Jadier Herrera","18-0-0 (16)","CUB"],[9,"Eridson Garcia","24-2-0 (14)","DOM"],[10,"Lucas Bahdi","20-1-0 (15)","CAN"]],[[0,"O'Shaquie Foster","26-3-0 (12)","USA"],[1,"Emanuel Navarrete","40-3-1 (33)","MEX"],[2,"Anthony Cacace","25-1-0 (9)","NIR"],[3,"Raymond Ford","18-2-1 (8)","USA"],[4,"Charly Suarez","19-0-0 (11)","PHI"],[5,"Eduardo Nunez","30-2-0 (28)","MEX"],[6,"James Dickens","37-6-0 (15)","ENG"],[7,"Leigh Wood","29-4-0 (17)","ENG"],[8,"Ryan Garner","20-0-0 (10)","ENG"],[9,"Elnur Samedov","22-1-0 (11)","RUS"],[10,"Tsenbaater Erdenebat","16-0-0 (6)","MNG"]],[[1,"Rafael Espinoza","29-0-0 (25)","MEX"],[2,"Brandon Figueroa","27-2-1 (20)","USA"],[3,"Bruce Carrington","18-0-0 (10)","USA"],[4,"Nick Ball","23-1-1 (13)","ENG"],[5,"Lorenzo Parra","24-1-1 (18)","VEN"],[6,"Omar Trinidad","21-0-2 (14)","USA"],[7,"Albert Gonzalez","19-0-0 (12)","USA"],[8,"John Riel Casimero","36-5-1 (25)","PHI"],[9,"Cristobal Lorente","21-0-3 (8)","ESP"],[10,"Carl Jammes Martin","29-0-0 (21)","PHI"]],[[0,"Naoya Inoue","33-0-0 (27)","JPN"],[1,"Sam Goodman","23-1-0 (8)","AUS"],[2,"Ramon Cardenas","28-2-0 (15)","USA"],[3,"Alex Santisma Jr","14-2-0 (8)","PHI"],[4,"Yukinori Oguni","24-5-3 (9)","JPN"],[5,"Junto Nakatani","32-1-0 (24)","JPN"],[6,"Ryosuke Nishida","11-2-0 (2)","JPN"],[7,"Gabriel Santisima","11-1-1 (8)","JPN"],[8,"Jun Ikegawa","11-1-3 (4)","JPN"],[9,"Fillipus Nghitumbwa","19-2-0 (16)","NAM"],[10,"Jose Tito Sanchez","16-0-0 (10) USA","USA"]],[[1,"Christian Medina","27-4-0 (19)","MEX"],[2,"Takuma Inoue","23-2-0 (5)","JPN"],[3,"Riku Masuda","12-1-0 (9)","JPN"],[4,"Seiya Tsutsumi","13-1-3 (8)","JPN"],[5,"Jesse Rodriguez","24-0-0 (17)","USA"],[6,"Tenshin Nasukawa","8-2-0 (3)","JPN"],[7,"Jose Calderon","16-3-0 (7)","MEX"],[8,"Jose Salas","17-0-0 (11)","MEX"],[9,"Antonio Vargas","19-2-1 (11)","USA"],[10,"Michael Angeletti","15-0-0 (8)","USA"]],[[1,"Fernando Martinez","18-1-0 (9)","ARG"],[2,"Ricardo Malajika","18-2-0 (12)","RSA"],[3,"Phumelele Cafu","12-1-3 (8)","RSA"],[4,"Andrew Moloney","29-4-0 (18)","AUS"],[5,"Tomoya Tsuboi","3-1-0 (2)","JPN"],[6,"Kenshiro Teraji","27-2-0 (17)","JPN"],[7,"Willibaldo Garcia","23-7-2 (13)","MEX"],[8,"Vieris Ortega","15-1-0 (13)","COL"],[9,"Theophilous Allotey","15-1-0 (11)","GHA"],[10,"Yahir Frank","18-1-0 (11)","MEX"]],[[1,"Masamichi Yabuki","21-4-0 (18)","JPN"],[2,"Anthony Olascuaga","13-1-0 (9)","USA"],[3,"Sergio Mendoza","28-1-0 (24)","MEX"],[4,"Ricardo Sandoval","27-3-0 (18)","USA"],[5,"Abraham Perez","16-0-0 (7)","USA"],[6,"Joselito Velazquez","23-1-1 (15)","MEX"],[7,"Miel Fajardo","14-4-2 (12)","PHI"],[8,"Ndabezinhle Phiri","11-0-0 (5)","ZIM"],[9,"Arvin Jhon Paciones","14-0-0 (7)","PHI"],[10,"Yoali Mejia Mosqueda","15-0-0 (12)","MEX"]],[[1,"Rene Santiago","16-4-0 (9)","PR"],[2,"Thanongsak Simsri","41-1-0 (36)","THA"],[3,"Shokichi Iwata","17-2-0 (13)","JPN"],[4,"Daiya Kira","5-0-0 (4)","JPN"],[5,"Regie Suganob","19-1-0 (8)","PHI"],[6,"Carlos Canizales","28-4-1 (20)","VEN"],[7,"Masataka Taniguchi","22-6-0 (16)","JPN"],[8,"Aaron de la Cruz Escobedo","15-0-0 (10)","MEX"],[9,"Sivenathi Nontshinga","14-3-0 (11)","RSA"],[10,"Thammanoon Niyomtrong (Knockout CP Freshmart)","30-2-0 (11)","THA"]],[[1,"Oscar Collazo","15-0-0 (12)","PR"],[2,"Pedro Taduran","21-4-1 (14)","PHI"],[3,"Siyakholwa Kuse","10-3-1 (4)","RSA"],[4,"Ryusei Matsumoto","9-0-0 (4)","JPN"],[5,"Takeshi Ishii","13-1-0 (9)","JPN"],[6,"Melvin Jerusalem","25-4-0 (12)","PHI"],[7,"Vic Saludar","29-6-0 (19)","PHI"],[8,"Joseph Sumabong","11-2-0 (5)","PHI"],[9,"Joey Canoy","26-5-2 (15)","PHI"],[10,"DianXing Zhu","17-1-0 (14)","CHN"]]]}; // build-time dated capture
export class BoxingRankings {
 constructor({dataDir,fetcher=fetch,now=()=>Date.now()}={}){
  this.file=dataDir?join(dataDir,'boxing-tbrb-rankings.json'):null;this.fetcher=fetcher;this.now=now;this.row=null;this.next=0;this.loading=null;this.running=null;this.failed=false;
 }
 accept(doc){const at=Date.parse(doc?.checkedAt||'');if(doc?.source!==BOXING_RANK_SOURCE||!Number.isFinite(at)||at>this.now()||at<(Date.parse(this.row?.checkedAt)||0))return;check(doc.rows);this.row=doc;}
 async load(){try{this.accept(bundled);}catch{}if(this.file)try{this.accept(JSON.parse(await readFile(this.file,'utf8')));}catch{}}
 async refresh(){
  this.next=this.now()+30*60_000;
  try{
   const r=await this.fetcher(BOXING_RANK_SOURCE,{signal:AbortSignal.timeout(7000),redirect:'error'});
   if(!r.ok||r.url&&r.url!==BOXING_RANK_SOURCE)bad();
   const rows=parseBoxingRankings(await r.text());
   const doc={source:BOXING_RANK_SOURCE,checkedAt:new Date(this.now()).toISOString(),rows};
   this.accept(doc);this.next=this.now()+12*3600_000;this.failed=false;
   if(this.file)try{const tmp=this.file+'.tmp';await writeFile(tmp,JSON.stringify(doc),{mode:0o600});await rename(tmp,this.file);}catch{}
  }catch{this.failed=true;}
 }
 async get({supported,waitForRefresh=false}={}){
  if(supported){
   this.loading??=this.load();
   await this.loading;
   if(this.now()>=this.next&&!this.running)this.running=this.refresh().finally(()=>{this.running=null;});
   if(waitForRefresh&&this.running)await this.running;
  }
  const row=supported&&Date.parse(this.row?.checkedAt)<=this.now()?this.row:null;
  const groups=row?check(row.rows):[];
  return {id:'leaders:BOXING:'+BOXING_RANK_CATEGORY,kind:'rankings',league:'BOXING',category:BOXING_RANK_CATEGORY,title:'Boxing divisional rankings',source:{name:'Transnational Boxing Rankings Board',url:BOXING_RANK_SOURCE},status:row?(this.failed?'held':'ready'):'unavailable',groups,rows:[],snapshot:true,fetchedAt:row?.checkedAt??null,sourcePublishedText:null,note:row?`TBRB men’s editorial rankings · verified ${row.checkedAt.slice(0,10)}`:'No verified current TBRB rankings available.'};
 }
}

