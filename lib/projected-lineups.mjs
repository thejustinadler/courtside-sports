const HOUR=3_600_000, MINUTE=60_000;
export const NHL_LINEUP_SOURCE='https://www.nhl.com/news/nhl-lineup-projections-2026-27-season';
export const NFL_LINEUP_TTL=15*MINUTE, NHL_LINEUP_TTL=10*MINUTE;
const NFL_DEPTH_BASE='https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/';
export const nflDepthUrl=id=>/^\d{1,5}$/.test(String(id??''))?NFL_DEPTH_BASE+id+'/depthcharts':null;
const safeName=s=>typeof s==='string'?s.replace(/\s+/gu,' ').trim():'';
const identity=s=>safeName(s).normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const athleteName=s=>s.length>=3&&s.length<=70&&/^[\p{L}\p{M} .'’\-]+$/u.test(s)&&s.includes(' ');
const ids=x=>x.teams?.map(t=>String(t.id));
const validEvidence=(stamp,now,maxAge)=>Number.isFinite(stamp)&&stamp<=now+30_000&&now-stamp<=maxAge;
const exactGame=(g,now)=>g&&['NFL','NHL','NBA','NCAAF','NCAAB'].includes(g.league)&&g.status==='scheduled'&&!g.sample&&!g.scoreboardStale&&!g.selectedSnapshot&&!g.displayFrozen&&!g.timeTbd&&
 !/cancel|postpon|suspend|abandon/i.test(String(g.scheduleStatus||'')+' '+String(g.statusLabel||''))&&
 typeof g.id==='string'&&ids(g)?.length===2&&ids(g).every(id=>/^\d{1,12}$/.test(id))&&new Set(ids(g)).size===2&&
 Number.isFinite(Date.parse(g.startsAt))&&Date.parse(g.startsAt)>now;
const localDay=value=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
const htmlText=s=>safeName(s.replace(/<[^>]*>/g,' ').replace(/&(#x[0-9a-f]+|#\d+|nbsp|amp|quot|apos|ndash|mdash|rsquo);/gi,(m,v)=>{
 const entities={nbsp:' ',amp:'&',quot:'"',apos:"'",ndash:'–',mdash:'—',rsquo:'’'};
 if(v in entities)return entities[v];
 const code=v[0]==='#'?Number.parseInt(v[1]==='x'?v.slice(2):v.slice(1),v[1]==='x'?16:10):0;
 return code>0&&code<=0x10ffff?String.fromCodePoint(code):m;
}));
// This is the official league's editorial article, not a starting lineup API.
// Retain no article prose or HTML: only the dated matchup headers and text rows.
export async function readNhlLineupArticle(response){
 const ct=response.headers?.get('content-type')||'';
 if(!/text\/html/i.test(ct)||Number(response.headers?.get('content-length'))>750_000)throw Error('NHL projection document unavailable');
 const html=await response.text();if(html.length>750_000)throw Error('NHL projection document too large');
 const metadata=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].flatMap(match=>{
   if(!/"@type"\s*:\s*"NewsArticle"/.test(match[1]))return [];
   try{return [JSON.parse(match[1])];}catch{return [];}
 }).filter(a=>a.headline==='Projected lineups, starting goalies for today'&&typeof a.datePublished==='string');
 if(metadata.length!==1)throw Error('NHL projection article identity unavailable');
 const start=html.indexOf('nhl-c-article__body'),end=html.indexOf('nhl-c-article__footer',start);
 if(start<0)throw Error('NHL projection article body unavailable');
 const tokens=[...html.slice(start,end>=0?end:undefined).matchAll(/<(h2|p)\b[^>]*>([\s\S]*?)<\/\1>/gi)].slice(0,850);
 const matches=[];
 let game=null,side=null;
 for(const [,tag,inner] of tokens){
   const text=htmlText(inner);
   if(tag.toLowerCase()==='h2'){
     game=null;side=null;
     const m=text.match(/^(.+?)\s*\(\s*\d+-\d+(?:-\d+)?\s*\)\s+at\s+(.+?)\s*\(\s*\d+-\d+(?:-\d+)?\s*\)$/i);
     if(m){game={away:identity(m[1]),home:identity(m[2]),teams:[]};matches.push(game);}
   }else if(game&&/ projected lineup$/i.test(text)){
     side={name:identity(text.replace(/ projected lineup$/i,'')),lines:[],pairs:[],goalies:[]};game.teams.push(side);
   }else if(side&&/^(scratched|injured|suspended|status report)\b/i.test(text))side=null;
   else if(side){
     const players=text.split(/\s+(?:--|–|—|-)\s+/u).map(safeName);
     if(!players.every(athleteName)){side=null;continue;}
     if(players.length===3&&!side.pairs.length&&!side.goalies.length&&side.lines.length<4)side.lines.push(players);
     else if(players.length===2&&side.lines.length>=1&&!side.goalies.length&&side.pairs.length<3)side.pairs.push(players);
     else if(players.length===1&&side.lines.length>=1&&side.pairs.length>=1&&side.goalies.length<2)side.goalies.push(players[0]);
     else side=null;
   }
 }
 const {datePublished,dateModified}=metadata[0];
 return {datePublished,dateModified,matches};
}
const multiNames=['golden knights','red wings','blue jackets','maple leafs'];
const nickname=team=>identity(team.headerName?.nickname)||(multiNames.find(n=>identity(team.name).endsWith(' '+n))||identity(team.name).split(' ').at(-1));
function pack(game,source,pages,expiresAt){
 return {gameId:game.id,eventId:game.eventId,league:game.league,teamIds:ids(game),startsAt:game.startsAt,status:'projected',source,pages,expiresAt};
}
export function projectNhlLineup(game,resource,now=Date.now(),{rosters,seasonYear}={}){
 if(game?.league!=='NHL'||!exactGame(game,now)||resource?.stale||resource?.error||!validEvidence(Date.parse(resource?.fetchedAt),now,2*NHL_LINEUP_TTL))return null;
 const article=resource.data,published=Date.parse(article?.datePublished),updated=Date.parse(article?.dateModified);
 if(!validEvidence(published,now,30*HOUR)||localDay(published)!==localDay(Date.parse(game.startsAt))||
    (Number.isFinite(updated)&&(!validEvidence(updated,now,30*HOUR)||updated<published)))return null;
 const home=game.teams.find(t=>t.homeAway==='home'),away=game.teams.find(t=>t.homeAway==='away');
 if(!home||!away)return null;
 const matches=(article.matches||[]).filter(m=>m.away===nickname(away)&&m.home===nickname(home));
 if(matches.length!==1)return null;
 const matched=matches[0];
 if(matched.teams.length!==2)return null;
 const sides=game.teams.map(t=>matched.teams.find(s=>s.name===nickname(t)));
 if(sides.some(s=>!s||!s.lines[0]||!s.pairs[0]||!s.goalies[0]))return null;
 const lookups=game.teams.map((team,i)=>lineupPortraitLookup({league:game.league,teamId:team.id,seasonYear,roster:rosters?.[i],now}));
 const idsByName=game.teams.map((team,i)=>lineupIdentityLookup({league:game.league,teamId:team.id,seasonYear,roster:rosters?.[i],now}));
 const row=(label,left,right)=>lineupRow(label,[left,right],(name,i)=>lookups[i](name),(name,i)=>idsByName[i](name));
 const pages=[{id:'nhl-unit-1',label:'Top unit',rows:[
  row('Forward line',sides[0].lines[0],sides[1].lines[0]),row('Defensive pair',sides[0].pairs[0],sides[1].pairs[0]),
  row('Projected goalie',[sides[0].goalies[0]],[sides[1].goalies[0]])
 ]}];
 for(let i=1;i<4;i++){
   const rows=[];
   if(sides.every(s=>s.lines[i]))rows.push(row('Forward line '+(i+1),sides[0].lines[i],sides[1].lines[i]));
   if(sides.every(s=>s.pairs[i]))rows.push(row('Defensive pair '+(i+1),sides[0].pairs[i],sides[1].pairs[i]));
   if(rows.length)pages.push({id:'nhl-unit-'+(i+1),label:'Line combinations',rows});
 }
 return pack(game,'NHL.com · Game-day projections',pages,Math.min(Date.parse(game.startsAt),Date.parse(resource.fetchedAt)+2*NHL_LINEUP_TTL));
}
const NFL_GAME_INACTIVE_WINDOW=48*HOUR;
const reserve=/injured reserve|reserve\/|\bir\b|pup|suspended|non.?football injury/i;
function knownInactive(summary,game,teamId,now){
 const h=summary?.header,competition=h?.competitions?.find(c=>String(c.id)===String(game.competitionId));
 const members=competition?.competitors?.map(x=>String(x.team?.id??x.id));
 if(String(h?.id)!==String(game.eventId)||members?.length!==2||!ids(game).every(id=>members.includes(id)))return new Set();
 // ESPN game summary may include team injury rows, which are not the official
 // inactives list. Only accept its explicit out/inactive codes close to kickoff.
 const rows=summary.injuries?.find(t=>String(t.team?.id)===teamId)?.injuries;
 return new Set((Array.isArray(rows)?rows:[]).filter(row=>{
   const stamp=Date.parse(row.date),status=safeName(row.status);
   return /^(out|inactive)$/i.test(status)&&validEvidence(stamp,now,NFL_GAME_INACTIVE_WINDOW)&&stamp>=Date.parse(game.startsAt)-NFL_GAME_INACTIVE_WINDOW;
 }).map(x=>String(x.athlete?.id??'')));
}
const footballPositions=[['QB','qb'],['RB','rb'],['WR 1','wr1'],['WR 2','wr2'],['WR 3','wr3'],['TE','te']];
export function projectNflLineup(game,resources,{summary,season,rosters,now=Date.now()}={}){
 if(game?.league!=='NFL'||!exactGame(game,now)||Date.parse(game.startsAt)-now>7*24*HOUR||
    !Number.isSafeInteger(season?.year)||resources?.length!==2)return null;
 const maps=game.teams.map((team,i)=>{
   const r=resources[i],d=r?.data;
   if(r?.stale||r?.error||!validEvidence(Date.parse(r?.fetchedAt),now,2*NFL_LINEUP_TTL)||
      String(d?.team?.id)!==String(team.id)||d?.season?.year!==season.year||d?.status!=='success'||
      !validEvidence(Date.parse(d?.timestamp),now,48*HOUR)||!Array.isArray(d.depthchart))return null;
   const formations=d.depthchart.filter(f=>/^3\s*WR\s*1\s*TE$/i.test(f?.name||''));
   if(formations.length!==1)return null;
   const excluded=knownInactive(summary,game,String(team.id),now),used=new Set(),players={};
   for(const [_,key] of footballPositions){
     const pool=formations[0].positions?.[key]?.athletes;if(!Array.isArray(pool))continue;
     const athlete=pool.find(a=>/^\d{1,12}$/.test(String(a?.id??''))&&athleteName(safeName(a.displayName))&&
       !used.has(String(a.id))&&!excluded.has(String(a.id))&&
       !(Array.isArray(a.injuries)&&a.injuries.some(r=>reserve.test(safeName(r?.status))||
         (/^(out|inactive)$/i.test(safeName(r?.status))&&validEvidence(Date.parse(r.date),now,NFL_GAME_INACTIVE_WINDOW)&&Date.parse(r.date)>=Date.parse(game.startsAt)-NFL_GAME_INACTIVE_WINDOW))));
     if(athlete){players[key]={name:safeName(athlete.displayName),id:String(athlete.id)};used.add(String(athlete.id));}
   }
   return players;
 });
 if(maps.some(m=>!m?.qb||!m?.rb||!m?.te||!m?.wr1||!m?.wr2))return null;
 const lookups=game.teams.map((team,i)=>lineupPortraitLookup({league:game.league,teamId:team.id,seasonYear:season.year,roster:rosters?.[i],now}));
 const rows=footballPositions.filter(([,key])=>maps.every(m=>m[key])).map(([label,key])=>lineupRow(label,maps.map(m=>[m[key].name]),(name,i)=>lookups[i](name,maps[i][key].id),(_,i)=>maps[i][key].id));
 return pack(game,'ESPN · 3 WR / 1 TE depth-chart projection',[{id:'nfl-offense',label:'Offensive skill positions',rows}],Math.min(Date.parse(game.startsAt),...resources.map(r=>Date.parse(r.fetchedAt)+2*NFL_LINEUP_TTL)));
}
export function validProjectedLineup(game,now=Date.now()){
 const p=game?.projectedLineup;
 if(!p||!exactGame(game,now)||p.status!=='projected'||p.gameId!==game.id||p.eventId!==game.eventId||p.league!==game.league||
    p.startsAt!==game.startsAt||JSON.stringify(p.teamIds)!==JSON.stringify(ids(game))||!Number.isFinite(p.expiresAt)||p.expiresAt<=now||
    !Array.isArray(p.pages)||!p.pages.length||p.pages.length>4)return null;
 return p;
}
const TRACKS={NFL:'football/nfl',NHL:'hockey/nhl',NBA:'basketball/nba',NCAAF:'football/college-football',NCAAB:'basketball/mens-college-basketball'};
const HEADSHOT_TRACKS={NFL:'nfl',NHL:'nhl',NBA:'nba',NCAAF:'college-football',NCAAB:'mens-college-basketball'};
const ESPN_SITE='https://site.api.espn.com/apis/site/v2/sports/';
export const COLLEGE_DEPTH_INDEX='https://www.ourlads.com/ncaa-football-depth-charts/';
export const COLLEGE_DEPTH_TTL=6*HOUR, COLLEGE_SCHEDULE_TTL=30*MINUTE, COLLEGE_BOX_TTL=6*HOUR;
const finiteTime=(r,now,ttl)=>!r?.stale&&!r?.error&&validEvidence(Date.parse(r?.fetchedAt),now,2*ttl);
const arr=x=>Array.isArray(x)?x:[];
const resourceUntil=(r,ttl)=>Date.parse(r.fetchedAt)+2*ttl;
const completeFinal=t=>t?.completed===true&&t.state==='post'&&/^STATUS_FINAL(?:_|$)/.test(t.name||'');
export function expansionLineupGame(game,season,summary,now){
 if(!exactGame(game,now)||!Number.isSafeInteger(season?.year)||!['NBA','NCAAB','NCAAF'].includes(game.league)||
    !isId(game.eventId)||!isId(game.competitionId)||Date.parse(game.startsAt)-now>7*24*HOUR)return false;
 const h=summary?.header,c=arr(h?.competitions);
 const league={NBA:'NBA',NCAAB:'NCAAM',NCAAF:'NCAAF'}[game.league];
 const teams=arr(c[0]?.competitors).map(t=>rosterPlayerId(t.team?.id));
 return h?.league?.abbreviation===league&&String(h.id)===String(game.eventId)&&h.season?.year===season.year&&
  (!game.season||game.season.year===season.year)&&c.length===1&&String(c[0]?.id)===String(game.competitionId)&&
  c[0].status?.type?.state==='pre'&&c[0].status.type.completed===false&&teams.length===2&&ids(game).every(id=>teams.includes(id));
}
export const nbaDepthUrl=teamId=>isId(teamId)?ESPN_SITE+TRACKS.NBA+'/teams/'+teamId+'/depthcharts':null;
export const collegeHoopsScheduleUrl=(teamId,year)=>isId(teamId)&&Number.isSafeInteger(year)?ESPN_SITE+TRACKS.NCAAB+'/teams/'+teamId+'/schedule?season='+year:null;
export const collegeHoopsBoxUrl=eventId=>isId(eventId)?ESPN_SITE+TRACKS.NCAAB+'/summary?event='+eventId:null;
// Only source-backed position codes are used. Canonicalize provider separator
// variants without guessing at unrecognized roles or changing the starters.
export function basketballPositionAbbr(value){
 const key=safeName(value).toUpperCase().replace(/\s*[-/]\s*/g,'/');
 const canonical={'F/G':'G/F','C/F':'F/C','C/G':'G/C'};
 return ['G','PG','SG','F','SF','PF','C','G/F','F/G','F/C','C/F','G/C','C/G'].includes(key)?canonical[key]||key:null;
}
export function lineupPositionKind(league,label){
 const text=safeName(label).toUpperCase();
 if(league==='NFL'||league==='NCAAF'){
  if(/^WR(?: [123])?$/.test(text))return 'receiver';
  return {QB:'quarterback',RB:'back',TE:'tight-end'}[text]||null;
 }
 if(league==='NHL'){
  if(/^FORWARD LINE(?: [1-4])?$/.test(text))return 'forward';
  if(/^DEFENSIVE PAIR(?: [1-4])?$/.test(text))return 'defense';
  if(text==='PROJECTED GOALIE')return 'goalie';
 }
 if(league==='NBA'||league==='NCAAB'){
  const key=basketballPositionAbbr(text);
  if(key?.includes('/'))return 'hybrid';
  if(['G','PG','SG'].includes(key))return 'guard';
  if(['F','SF','PF'].includes(key))return 'forward';
  if(key==='C')return 'center';
 }
 return null;
}
const nbaPositions=[['PG','pg'],['SG','sg'],['SF','sf'],['PF','pf'],['C','c']];
export function projectNbaLineup(game,resources,{summary,season,rosters,now}){
 if(game.league!=='NBA'||!expansionLineupGame(game,season,summary,now)||resources?.length!==2)return null;
 const sides=game.teams.map((team,i)=>{
  const r=resources[i],d=r?.data;
  if(!finiteTime(r,now,NFL_LINEUP_TTL)||d?.status!=='success'||String(d.team?.id)!==String(team.id)||
     d.season?.year!==season.year||!validEvidence(Date.parse(d.timestamp),now,48*HOUR)||arr(d.depthchart).length!==1)return null;
  const unavailable=knownInactive(summary,game,String(team.id),now),used=new Set();
  return nbaPositions.map(([,key])=>{
   const player=arr(d.depthchart[0].positions?.[key]?.athletes).find(a=>isId(a?.id)&&athleteName(safeName(a.displayName))&&
    !used.has(String(a.id))&&!unavailable.has(String(a.id))&&!arr(a.injuries).some(r=>/^(out|inactive)$/i.test(safeName(r.status))||reserve.test(safeName(r.status))));
   if(!player)return null;
   used.add(String(player.id));return {name:safeName(player.displayName),id:String(player.id)};
  });
 });
 if(sides.some(list=>!list||list.some(p=>!p)))return null;
 const photos=game.teams.map((t,i)=>lineupPortraitLookup({league:'NBA',teamId:t.id,seasonYear:season.year,roster:rosters?.[i],now}));
 const rows=nbaPositions.map(([label],n)=>lineupRow(label,sides.map(side=>[side[n].name]),(name,i)=>photos[i](name,sides[i][n].id),(_,i)=>sides[i][n].id));
 return pack(game,'ESPN · Team depth charts',[{id:'nba-five',label:'Projected starting five',rows}],Math.min(Date.parse(game.startsAt),...resources.map(r=>resourceUntil(r,NFL_LINEUP_TTL))));
}
export function lastCollegeHoopsGame(team,game,season,resource,now){
 const d=resource?.data;
 if(!finiteTime(resource,now,COLLEGE_SCHEDULE_TTL)||d?.status!=='success'||String(d.team?.id)!==String(team.id)||d.season?.year!==season.year)return null;
 const recent=arr(d.events).filter(e=>isId(e?.id)&&String(e.id)!==String(game.eventId)&&e.season?.year===season.year&&
   validEvidence(Date.parse(e.date),now,14*24*HOUR)&&e.competitions?.length===1&&completeFinal(e.competitions[0].status?.type)&&
   arr(e.competitions[0].competitors).some(c=>String(c.team?.id)===String(team.id)));
 const event=recent.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))[0];
 return event?.competitions[0].boxscoreAvailable===true&&isId(event.competitions[0].id)?{id:String(event.id),competitionId:String(event.competitions[0].id),startsAt:event.date}:null;
}
export function projectCollegeHoopsLineup(game,schedules,boxes,{summary,season,now}){
 if(game.league!=='NCAAB'||!expansionLineupGame(game,season,summary,now)||schedules?.length!==2||boxes?.length!==2)return null;
 const sides=game.teams.map((team,i)=>{
  const prev=lastCollegeHoopsGame(team,game,season,schedules[i],now),r=boxes[i],d=r?.data,h=d?.header,c=arr(h?.competitions);
  if(!prev||!finiteTime(r,now,COLLEGE_BOX_TTL)||h?.league?.abbreviation!=='NCAAM'||String(h.id)!==prev.id||
     h.season?.year!==season.year||c.length!==1||String(c[0].id)!==prev.competitionId||!completeFinal(c[0].status?.type)||
     !arr(c[0].competitors).some(t=>String(t.team?.id)===String(team.id)))return null;
  const sides=arr(d.boxscore?.players).filter(t=>String(t.team?.id)===String(team.id));
  if(sides.length!==1||arr(sides[0].statistics).length!==1)return null;
  const first=arr(sides[0].statistics[0].athletes).filter(a=>a?.starter===true&&a.didNotPlay!==true).map(a=>a.athlete);
  if(first.length!==5||new Set(first.map(p=>String(p?.id))).size!==5||first.some(p=>!isId(p?.id)||!athleteName(safeName(p.displayName))))return null;
  const order={G:0,F:1,C:2};
  const unavailable=knownInactive(summary,game,String(team.id),now);
  return first.map(p=>({name:safeName(p.displayName),id:String(p.id),watchId:unavailable.has(String(p.id))?null:String(p.id),
   position:order[safeName(p.position?.abbreviation)]??3,abbr:basketballPositionAbbr(p.position?.abbreviation),photo:lineupHeadshotUrl(p.headshot?.href,'NCAAB',p.id)})).sort((a,b)=>a.position-b.position);
 });
 if(sides.some(s=>!s))return null;
 const rows=sides[0].map((_,n)=>{
  const row=lineupRow(String(n+1),sides.map(s=>[s[n].name]),(_,i)=>sides[i][n].photo,(_,i)=>sides[i][n].watchId),positions=sides.map(side=>side[n].abbr);
  return positions.some(Boolean)?{...row,positions}:row;
 });
 const result=pack(game,'ESPN box scores',[{id:'ncaab-last-five',label:'Each team’s previous completed game',rows}],Math.min(Date.parse(game.startsAt),...schedules.map(r=>resourceUntil(r,COLLEGE_SCHEDULE_TTL)),...boxes.map(r=>resourceUntil(r,COLLEGE_BOX_TTL))));
 return {...result,displayKind:'last-game'};
}
const collegeSlot={QB:'qb',RB:'rb','WR-X':'wr1','WR-Z':'wr2','WR-SL':'wr3','WR-S':'wr3',SLOT:'wr3',TE:'te'};
const htmlDoc=async (r,max)=>{
 if(!/text\/html/i.test(r.headers?.get('content-type')||'')||Number(r.headers.get('content-length'))>max)throw Error('College depth chart unavailable');
 const h=await r.text();if(h.length>max)throw Error('College depth chart too large');return h;
};
export async function readCollegeDepthIndex(response){
 const h=await htmlDoc(response,400000),teams={};
 const rx=/<div class=['"]ncaa-tm-school['"]>([^<]+)<\/div>\s*<div class=['"]ncaa-tm-nick['"]>([^<]+)<\/div>\s*<div class=['"]ncaa-tm-links['"]>\s*<a href=['"]depth-chart\.aspx\?s=([a-z0-9-]{1,50})&(?:amp;)?id=(\d{1,10})['"]/gi;
 for(const [,school,nick,slug,id] of h.matchAll(rx)){
  const name=identity(htmlText(school)+' '+htmlText(nick)),value=slug+'|'+id;
  if(!name)continue;
  teams[name]=Object.hasOwn(teams,name)&&teams[name]!==value?null:value;
 }
 const year=Number(h.match(/<title>\s*(\d{4}) NCAA College Football Depth Charts/i)?.[1]);
 if(!Number.isSafeInteger(year)||!Object.keys(teams).length)throw Error('College depth index identity unavailable');
 return {year,teams};
}
export function collegeDepthTarget(team,season,source,now){
 if(!finiteTime(source,now,COLLEGE_DEPTH_TTL)||source.data?.year!==season.year)return null;
 const key=identity(team.name),token=source.data.teams?.[key];
 const m=/^([a-z0-9-]{1,50})\|(\d{1,10})$/.exec(typeof token==='string'?token:'');
 return m?{url:COLLEGE_DEPTH_INDEX+'depth-chart/'+m[1]+'/'+m[2],key,year:season.year}:null;
}
export async function readCollegeDepthChart(response){
 const h=await htmlDoc(response,400000);
 const meta=h.match(/<meta\b[^>]*\bcontent="(\d{4}) ([^"<]+?) football depth chart:/i);
 const updated=h.match(/id="ctl00_phContent_DateUpd"[^>]*>\s*Updated:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(AM|PM) ET/i);
 const body=h.match(/<tbody id="ctl00_phContent_dcTBody"[^>]*>([\s\S]*?)<\/tbody>/i);
 if(!meta||!updated||!body)throw Error('College depth chart identity unavailable');
 const [_,m,d,y,hr,min,ampm]=updated;
 const hour=Number(hr)%12+(ampm.toUpperCase()==='PM'?12:0);
 if(Number(hr)<1||Number(hr)>12||Number(min)>59)throw Error('College depth chart date unavailable');
 const wall=Date.parse(y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')+'T'+String(hour).padStart(2,'0')+':'+min+':00Z');
 const eastern=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',hour:'2-digit',hourCycle:'h23'});
 const stamps=[wall+4*HOUR,wall+5*HOUR].filter(t=>Number.isFinite(t)&&Number(eastern.format(t))===hour);
 if(stamps.length!==1)throw Error('College depth chart date ambiguous');
 const slots={};
 for(const [,tr] of body[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
  const cells=[...tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)];
  const role=htmlText(cells[0]?.[1]||'').toUpperCase(),key=Object.hasOwn(collegeSlot,role)&&collegeSlot[role];
  if(!key)continue;
  const name=cells[2]?.[1]?.match(/<a\b[^>]*>([^<]+)<\/a>/i)?.[1],parts=name?htmlText(name).split(',').map(safeName):[];
  const jersey=htmlText(cells[1]?.[1]||'');
  const display=parts.length>=2?parts.slice(1).join(' ')+' '+parts[0]:'';
  slots[key]=!Object.hasOwn(slots,key)&&/^\d{1,2}$/.test(jersey)&&athleteName(display)?{name:display,jersey}:null;
 }
 return {key:identity(htmlText(meta[2])),year:Number(meta[1]),updatedAt:stamps[0],slots};
}
export function projectCollegeFootballLineup(game,index,charts,{summary,season,rosters,now}){
 if(game.league!=='NCAAF'||!expansionLineupGame(game,season,summary,now)||charts?.length!==2||rosters?.length!==2)return null;
 const sides=game.teams.map((team,i)=>{
  const target=collegeDepthTarget(team,season,index,now),r=charts[i],d=r?.data;
  const roster=verifiedRoster('NCAAF',team.id,season.year,rosters[i],now);
  if(!target||!finiteTime(r,now,COLLEGE_DEPTH_TTL)||d?.key!==target.key||d.year!==target.year||
     !validEvidence(d.updatedAt,now,7*24*HOUR)||!roster)return null;
  const excluded=knownInactive(summary,game,String(team.id),now),used=new Set(),side={};
  const injuryRows=arr(summary.injuries).find(t=>String(t.team?.id)===String(team.id))?.injuries;
  const unavailableNames=new Set(arr(injuryRows).filter(row=>excluded.has(String(row.athlete?.id))).map(row=>exactName(row.athlete?.displayName||row.athlete?.fullName)));
  for(const [,key] of footballPositions){
   const p=d.slots?.[key];if(!p)continue;
   const n=exactName(p.name);
   if(used.has(n)||unavailableNames.has(n))continue;
   const names=roster.filter(a=>exactName(a.displayName)===n||exactName(a.fullName)===n);
   const matches=names.filter(a=>isId(a.id)&&String(a.jersey)===p.jersey&&a.position?.abbreviation===(key.startsWith('wr')?'WR':key.toUpperCase()));
   if(names.length&&(matches.length!==1||excluded.has(String(matches[0].id))))continue;
   const a=matches[0]; // A verified chart can supply a name even if ESPN omits its player.
   used.add(n);side[key]={name:p.name,id:isId(a?.id)?String(a.id):null,photo:lineupHeadshotUrl(a?.headshot?.href,'NCAAF',a?.id)};
  }
  return side;
 });
 if(sides.some(s=>!s?.qb||!s.rb||!s.wr1||!s.wr2))return null;
 const rows=footballPositions.filter(([,key])=>sides.every(s=>s[key])).map(([label,key])=>lineupRow(label,sides.map(s=>[s[key].name]),(_,i)=>sides[i][key].photo,(_,i)=>sides[i][key].id));
 return pack(game,'Ourlads depth charts · ESPN rosters',[{id:'ncaaf-offense',label:'Offensive skill positions',rows}],Math.min(Date.parse(game.startsAt),resourceUntil(index,COLLEGE_DEPTH_TTL),...charts.map(r=>resourceUntil(r,COLLEGE_DEPTH_TTL)),...rosters.map(r=>resourceUntil(r,LINEUP_ROSTER_TTL)),...charts.map(r=>r.data.updatedAt+7*24*HOUR)));
}
const stampOK=(s,now,max)=>{const t=Date.parse(s);return Number.isFinite(t)&&t<=now+30_000&&now-t<=max;};
const rosterPlayerId=x=>typeof x==='string'||typeof x==='number'?String(x):'';
const isId=x=>/^\d{1,12}$/.test(rosterPlayerId(x));
const exactName=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[.'’]/g,'').replace(/[^a-z0-9]+/g,' ').trim():'';
export const LINEUP_ROSTER_TTL=60*60_000;
export function lineupRosterUrl(league,teamId){
 const path=Object.hasOwn(TRACKS,league)&&TRACKS[league];
 return path&&isId(teamId)?'https://site.api.espn.com/apis/site/v2/sports/'+path+'/teams/'+rosterPlayerId(teamId)+'/roster':null;
}
export function lineupHeadshotUrl(url,league,id){
 const sport=Object.hasOwn(HEADSHOT_TRACKS,league)?HEADSHOT_TRACKS[league]:null;
 if(!sport||!isId(id)||typeof url!=='string')return null;
 const expected='https://a.espncdn.com/i/headshots/'+sport+'/players/full/'+rosterPlayerId(id)+'.png';
 return url===expected?expected:null;
}
function verifiedRoster(league,teamId,seasonYear,roster,now){
 const d=roster?.data;
 if(!lineupRosterUrl(league,teamId)||!Number.isSafeInteger(seasonYear)||
    roster?.stale||roster?.error||!stampOK(roster?.fetchedAt,now,2*LINEUP_ROSTER_TTL)||
    rosterPlayerId(d?.team?.id)!==rosterPlayerId(teamId)||d?.season?.year!==seasonYear||d?.status!=='success'||!Array.isArray(d.athletes))return null;
 return d.athletes.slice(0,150).flatMap(a=>Array.isArray(a?.items)?a.items.slice(0,150):[a]).filter(a=>a&&typeof a==='object');
}
export function lineupPortraitLookup({league,teamId,seasonYear,roster,now=Date.now()}){
 const athletes=verifiedRoster(league,teamId,seasonYear,roster,now);
 if(!athletes)return ()=>null;
 const byName=new Map(),byId=new Map();
 for(const a of athletes){
   if(!isId(a?.id))continue;
   const id=rosterPlayerId(a.id),image=lineupHeadshotUrl(a.headshot?.href,league,id);
   const names=new Set([a.fullName,a.displayName].map(exactName).filter(n=>n.includes(' ')));
   for(const name of names){
     if(!byName.has(name))byName.set(name,new Set());
     byName.get(name).add(id);
   }
   if(byId.has(id)){byId.set(id,null);continue;}
   byId.set(id,image?{image,names}:null);
 }
 return (name,expectedId)=>{
   const n=exactName(name),matches=byName.get(n);
   if(expectedId!==undefined&&!isId(expectedId))return null;
   if(expectedId===undefined&&matches?.size!==1)return null;
   const id=expectedId===undefined?matches.values().next().value:rosterPlayerId(expectedId);
   const row=byId.get(id);
   return row?.names.has(n)?row.image:null;
 };
}


function lineupIdentityLookup({league,teamId,seasonYear,roster,now}){
 const athletes=verifiedRoster(league,teamId,seasonYear,roster,now);
 return name=>{
  const key=exactName(name);
  if(!key.includes(' '))return null;
  const matches=(athletes||[]).filter(a=>isId(a.id)&&[a.displayName,a.fullName].some(x=>exactName(x)===key));
  return matches.length===1?String(matches[0].id):null;
 };
}
function lineupRow(label,players,lookup,identify){
 const portraits=players.map((side,i)=>side.map(name=>lookup(name,i)));
 const ids=players.map((side,i)=>side.map(name=>identify?.(name,i)||null));
 return {label,players,...(portraits.some(side=>side.some(Boolean))?{portraits}:{}),...(ids.some(side=>side.some(Boolean))?{ids}:{})};
}

// Matchup-verified lineup IDs only; never derive identity from a portrait URL.
// For hockey the featured pool is the projected top forward line, first pair
// or starting goalie, not all dressed skaters.
export function watchStarterIds(game,panel,side,now=Date.now()){
 const lineup=validProjectedLineup(game,now);
 if(!lineup||game.preview?.stale||game.statsStale||game.displayFrozen)return [];
 if((game.league==='NCAAB')!==(lineup.displayKind==='last-game'))return [];
 const labels={
  'nfl-offense':{qb:['QB'],rb:['RB'],wr:['WR 1','WR 2','WR 3']},
  'ncaaf-offense':{qb:['QB'],rb:['RB'],wr:['WR 1','WR 2','WR 3']},
  'nhl-unit-1':{forward:['Forward line'],defense:['Defensive pair'],goalie:['Projected goalie']},
 };
 const pageId={NFL:'nfl-offense',NCAAF:'ncaaf-offense',NHL:'nhl-unit-1',NBA:'nba-five',NCAAB:'ncaab-last-five'}[game.league];
 const pages=lineup.pages.filter(p=>p?.id===pageId);
 if(pages.length!==1||!Array.isArray(pages[0].rows))return [];
 const selectors=labels[pageId]?.[panel],basketball=panel==='basketball'&&['NBA','NCAAB'].includes(game.league);
 if(!selectors&&!basketball)return [];
 const units=basketball?pages[0].rows:pages[0].rows.filter(r=>selectors.includes(r?.label));
 if(!units.length||basketball&&units.length!==5||panel==='wr'&&!['WR 1','WR 2'].every(x=>units.some(y=>y.label===x))||new Set(units.map(r=>r?.label)).size!==units.length)return [];
 const ids=[];
 for(const unit of units){
  const expected=unit?.players?.[side]?.length,known=unit?.ids?.[side];
  if(!expected||!Array.isArray(known)||known.length!==expected||!known.every(isId))return [];
  ids.push(...known.map(String));
 }
 return ids.length<=5&&new Set(ids).size===ids.length?ids:[];
}
