import {safeFantasyTeamLogo} from './images.mjs';
import {controllerUfcWindow} from './controller-games.mjs';
import {favoriteLeagues} from './favorites.mjs';
import {SelectionPool,FAVORITE_LOOKAHEAD_DAYS} from './selection-pool.mjs';
import {CardSelection,ownsSelection} from './card-selection.mjs';
import { normalizeEvent, selectGame } from './model.mjs';
import { sampleSlate } from './sample.mjs';
import {scheduleWindow,upcomingGames,upcomingWindow} from './schedule.mjs';
export const leagueIds = {NFL:4391,NHL:4380,NCAAF:4479,UFC:4443};
export class Feed {
  constructor({provider='sample', fetcher=fetch, now=()=>Date.now(), date}={}) { this.provider=provider;this.fetcher=fetcher;this.now=now;this.date=date;this.cache=null;this.pending=null;this.attemptedAt=0;this.pinned=null;this.cardSelector=new CardSelection();this.cacheKey=null;this.selectionGeneration=0;this.selectionId=undefined;this.selectionPool=new SelectionPool(); }
  setSelection(id){
    if(this.selectionId!==id){this.selectionId=id;this.selectionGeneration++;if(!ownsSelection(this.pinned,id))this.pinned=null;}
  }
  decorate(feed,config,generation=this.selectionGeneration,pinned=this.pinned){

    const games=feed.games.map(game=>({...game,broadcasts:game.broadcasts||[]}));let selected=(generation===this.selectionGeneration?this.cardSelector:new CardSelection()).select(games,config.selectedId,this.now(),pinned);
    if(selected&&!games.includes(selected)){const index=games.findIndex(g=>g.id===selected.id);if(index>=0)games[index]=selected;else games.push(selected);}
    if(!selected&&pinned&&ownsSelection(pinned,config.selectedId)){selected={...structuredClone(pinned),scoreboardStale:true,selectedSnapshot:true,selectionNote:'Showing the selected game’s last known snapshot.'};games.push(selected);}
    if(selected&&generation===this.selectionGeneration&&this.selectionId===config.selectedId)this.pinned=structuredClone(selected);
    const selectionStatus=!config.selectedId?'unselected':!selected?'unavailable':selected.scoreboardStale||feed.stale?'stale':'available';
    const rotation=this.selectionPool.resolve(games,config,this.now(),feed);
    return {...feed,games,rotation,selectedId:selected?.id||null,requestedSelectedId:config.selectedId||null,selectionStatus,selectionMessage:selectionStatus==='unavailable'?'The selected game is unavailable. Choose another game to change the TV.':selectionStatus==='unselected'?'Choose a featured game from the remote.':selected?.selectionNote||null,upcoming:upcomingGames(games,config,this.now()),scheduleWindow:scheduleWindow(config,this.now())};
  }
  async get(config={}) {
    if(config.gameScroll)config={...config,liveLeagues:config.gameScroll.liveLeagues,upcomingLeagues:config.gameScroll.upcomingLeagues};
    config={...config,date:'',leagues:config.leagues||Object.keys(leagueIds),lookaheadDays:7,upcomingFavoritesOnly:false};
    config.leagues=[...new Set([...config.leagues,...(config.liveLeagues||[]),...(config.upcomingLeagues||[])])];
    if(config.mode!=='redzone')config.leagues=[...new Set([...config.leagues,...favoriteLeagues(config)])];
    if(config.mode==='redzone')config.leagues=[...new Set([...config.leagues,'NFL'])];
    if(this.pending){await this.pending;return this.get(config);}
    this.setSelection(config.selectedId);
    const generation=this.selectionGeneration,pinned=ownsSelection(this.pinned,config.selectedId)?structuredClone(this.pinned):null;
    if(this.provider==='sample') {const games=sampleSlate(this.now(),config);return this.decorate({provider:'sample', games,upcoming:upcomingGames(games,config,this.now()),scheduleWindow:scheduleWindow(config,this.now()), fetchedAt:null, attemptedAt:null, stale:false, limited:true, status:'sample', message:'Fictional sample data. Scores, clocks, statistics and play-by-play are frozen examples. Upcoming dates and matchups are fictional.'},config);}
    if(Object.hasOwn(config,'date')&&config.date!==this.date){this.date=config.date;this.cache=null;}
    const key=JSON.stringify([config.leagues,scheduleWindow(config,this.now()).startDate,scheduleWindow({timeZone:'America/Toronto',lookaheadDays:3},this.now()).startDate,config.upcomingLeagues||[],config.selectedId,config.mode!=='redzone'?favoriteLeagues(config):[]]);
    if(key!==this.cacheKey){this.cacheKey=key;this.cache=null;}
    if (this.cache && this.now()-this.attemptedAt<300000) return this.decorate({...this.cache,stale:this.cache.stale || !this.cache.fetchedAt || this.now()-Date.parse(this.cache.fetchedAt)>600000},config);
    this.pending=this.refresh(config).then(feed=>this.decorate(feed,config,generation,pinned)).finally(()=>{this.pending=null});return this.pending;
  }
  async refresh(config) {
    this.attemptedAt=this.now();
    const window=scheduleWindow({...config,date:''},this.now()),day=window.startDate;
    const favoriteSources=new Set(config.mode!=='redzone'?favoriteLeagues(config):[]);
    const favoriteDays=scheduleWindow({...config,date:'',lookaheadDays:FAVORITE_LOOKAHEAD_DAYS},this.now()).days;
    const requests=config.leagues.flatMap(league=>[...new Set([...window.days,...(favoriteSources.has(league)?favoriteDays:[]),...(league==='UFC'?controllerUfcWindow(config,this.now()).days:[]),...((config.upcomingLeagues||[]).includes(league)?upcomingWindow(league,this.now()).days:[])])].map(date=>({league,date,id:leagueIds[league]})));
    if(this.pinned?.sourceDate&&!requests.some(r=>r.league===this.pinned.league&&r.date===this.pinned.sourceDate))requests.push({league:this.pinned.league,date:this.pinned.sourceDate,id:leagueIds[this.pinned.league]});
    const games=[], errors=[];
    // Fixed documented provider URL only. No caller-supplied URLs or scraping.
    let index=0;
    await Promise.all(Array.from({length:Math.min(4,requests.length)},async()=>{
    while(index<requests.length){const {league,id,date}=requests[index++];
      try {
        const response=await this.fetcher(`https://www.thesportsdb.com/api/v1/json/123/eventsday.php?d=${date}&l=${id}`,{signal:AbortSignal.timeout(10000),headers:{Accept:'application/json'}});
        if(!response.ok) throw new Error(`HTTP ${response.status}`);
        const raw=await response.json();
        if(!Object.hasOwn(raw,'events') || (raw.events!==null&&!Array.isArray(raw.events))) throw new Error('Unexpected response format');
        games.push(...(raw.events||[]).filter(e=>e.idEvent).map(e=>normalizeEvent(e,league)));
      } catch(e) {errors.push(`${league} ${date}: ${e.name==='TimeoutError'?'request timed out':e.message}`);}
    }
    }));
    // Retain the last known complete result only when every request failed. Never substitute demos.
    const completelyFailed=errors.length===requests.length;
    const previous=this.cache;
    this.cache={provider:'thesportsdb',games:completelyFailed?(previous?.games||[]):[...new Map(games.map(g=>[g.id,g])).values()],fetchedAt:completelyFailed?(previous?.fetchedAt||null):new Date(this.now()).toISOString(),attemptedAt:new Date(this.attemptedAt).toISOString(),date:day,stale:completelyFailed,limited:true,status:completelyFailed?'unavailable':errors.length?'partial':'snapshot',errors,message:'TheSportsDB free-tier snapshot. Up to 3 events per league/day; incomplete or delayed results. No live clock, statistics or play-by-play.'};
    return this.cache;
  }
}

const fRows=v=>Array.isArray(v)?v:[];
const fNum=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^-?\d+(?:\.\d+)?$/.test(v)?Number(v):null;
const fText=(v,n=72)=>typeof v==='string'?v.trim().slice(0,n):'';
const fId=v=>/^\d{1,24}$/.test(String(v??''));
const fWeek=v=>Number.isInteger(Number(v))&&Number(v)>=1&&Number(v)<=18?Number(v):null;
const fSlot=v=>{const slot=fText(v,12).toUpperCase();return ({SUPER_FLEX:'SFLEX',REC_FLEX:'FLEX','W/R/T':'FLEX','W/R':'FLEX','W/T':'FLEX','Q/W/R/T':'SFLEX',DEF:'DST'})[slot]||slot;};
const fBench=new Set(['BN','BENCH','IR','IL','NA','RES','TAXI']);
const fOne=a=>a.length===1?a[0]:null;
const fTeam=v=>({JAX:'JAC',WAS:'WSH',LA:'LAR'}[v]||fText(v,4).toUpperCase());
const yParts=v=>{
 const merged=Object.assign({},...(Array.isArray(v)?v.flat(2):[v]).filter(x=>x&&typeof x==='object'&&!Array.isArray(x)));
 for(const [k,fragment] of Object.entries(merged))if(/^\d+$/.test(k)&&fragment&&typeof fragment==='object'&&!Array.isArray(fragment))for(const [field,val] of Object.entries(fragment))if(!Object.hasOwn(merged,field))Object.defineProperty(merged,field,{value:val,enumerable:true});
 return merged;
};
const yRows=(v,key)=>Object.entries(v||{}).filter(([i,x])=>/^\d+$/.test(i)&&x?.[key]).map(([,x])=>yParts(x[key]));
const yMatch=(board,key)=>fOne(yRows(board?.matchups,'matchup').filter(m=>yRows(m.teams,'team').some(t=>t.team_key===key)));
export function yahooFantasyMatchup(league,board,rosters,key,week){
 if(!fWeek(week)||Number(board?.week)!==week)return null;
 const teams=yRows(yMatch(board,key)?.teams,'team'),us=fOne(teams.filter(t=>t.team_key===key)),them=fOne(teams.filter(t=>t.team_key!==key));
 if(!us||!them)return null;
 const sides=[us,them].map(t=>{
  const roster=rosters[t.team_key];if(!roster||Number(roster.week)!==week)return null;
  const players=yRows(roster.players,'player').map(p=>({slot:fSlot(yParts(p.selected_position).position),name:fText(p.name?.full),nfl:fTeam(p.editorial_team_abbr),points:Number(p.player_points?.week)===week?fNum(p.player_points?.total):null})).filter(p=>p.slot&&!fBench.has(p.slot));
  if(!players.length||players.length>20||players.some(p=>!p.name))return null;
  const logo=fRows(t.team_logos).map(x=>safeFantasyTeamLogo(x?.team_logo?.url,'yahoo')).find(Boolean);
  return {name:fText(t.name),logo:logo||null,points:Number(t.team_points?.week)===week?fNum(t.team_points?.total):null,projection:Number(t.team_projected_points?.week)===week?fNum(t.team_projected_points?.total):null,players};
 });
 return sides.every(x=>x?.name)?{provider:'yahoo',season:Number(league?.season)||null,league:fText(league?.name),week,sides}:null;
}
const fantasyNFLTeams=new Set('ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAC KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH'.split(' '));
const fantasyUnavailable=/^(?:out|ir|inactive|suspended|pup|nfi|reserve[ -]retired)$/i;
export function sleeperProjectionInputs(projections,schedule,scoring,season,week,observedAt){
 if(!Array.isArray(projections)||!Array.isArray(schedule)||!scoring||!Number.isFinite(observedAt))return null;
 const weights=Object.entries(scoring).filter(([key,v])=>/^[a-z][a-z0-9_]{0,47}$/.test(key)&&typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1000&&v!==0);
 if(!weights.length)return null;
 const rows=schedule.filter(g=>Number(g.week)===week&&fId(g.game_id));
 const teams=new Map();
 for(const g of rows)for(const code of [fTeam(g.home),fTeam(g.away)]){if(!fantasyNFLTeams.has(code)||teams.has(code))return null;teams.set(code,g);}
 // Only a complete-enough schedule can positively identify a bye.
 if(rows.length<13||rows.length>16||teams.size!==rows.length*2)return null;
 const byPlayer=new Map();
 for(const p of projections){
  if(Number(p.season)!==season||Number(p.week)!==week||p.season_type!=='regular'||!/^([A-Z]{2,3}|\d{1,24})$/.test(p.player_id||''))continue;
  const prev=byPlayer.get(p.player_id);
  if(prev||byPlayer.has(p.player_id)){byPlayer.set(p.player_id,null);continue;}
  const lo=fText(p.player?.injury_status,32);
  const samples=weights.filter(([key])=>Object.hasOwn(p.stats||{},key)&&typeof p.stats[key]==='number'&&Number.isFinite(p.stats[key]));
  byPlayer.set(p.player_id,{team:fTeam(p.team||p.player?.team),gameId:String(p.game_id??''),out:fantasyUnavailable.test(lo),estimate:samples.length?samples.reduce((a,[key,v])=>a+p.stats[key]*v,0):null});
 }
 const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(observedAt);
 return {teams,byPlayer,localDate};
}
function sleeperStarterEstimate(id,nfl,points,inputs){
 if(!inputs)return {state:null,remaining:null};
 if(id==='0')return {state:'empty',remaining:0};
 const p=inputs.byPlayer.get(id),team=p?.team||nfl;
 if(!fantasyNFLTeams.has(team))return {state:null,remaining:null};
 const g=inputs.teams.get(team);
 if(!g)return p&&!p.gameId?{state:'bye',remaining:0}:{state:null,remaining:null};
 if(g.status==='complete'&&points!==null)return {state:'final',remaining:0};
 if(g.status==='in_progress'||g.status==='in_game')return {state:'inprogress',remaining:null};
 if(g.status!=='pre_game'||!p||String(g.game_id)!==p.gameId)return {state:null,remaining:null};
 // A stale pre-game status from an earlier calendar day is not an upcoming game.
 if(!/^\d{4}-\d{2}-\d{2}$/.test(g.date||'')||g.date<inputs.localDate)return {state:null,remaining:null};
 if(p.out)return {state:'out',remaining:0};
 return {state:'scheduled',remaining:p.estimate};
}
export function sleeperFantasyMatchup({league,matchups,rosters,users,catalog,rosterId,week,projectionInputs=null}){
 if(league?.sport!=='nfl'||!fWeek(week))return null;
 const us=fOne(fRows(matchups).filter(m=>m.roster_id===rosterId));if(!us||!Number.isSafeInteger(us.matchup_id))return null;
 const them=fOne(fRows(matchups).filter(m=>m.roster_id!==rosterId&&m.matchup_id===us.matchup_id));if(!them)return null;
 const slots=fRows(league.roster_positions).map(fSlot).filter(p=>p&&!fBench.has(p));
 if(!slots.length||slots.length>20)return null;
 const sides=[us,them].map(m=>{
  const owner=fOne(fRows(rosters).filter(r=>r.roster_id===m.roster_id))?.owner_id;
  const user=fOne(fRows(users).filter(u=>u.user_id===owner));
  const estimates=[];
  const players=fRows(m.starters).map((id,i)=>{
   const p=Object.hasOwn(catalog||{},id)?catalog[id]:null, dst=/^[A-Z]{2,3}$/.test(id),nfl=fTeam(p?.team||(dst?id:''));
   const points=id==='0'?null:fNum(fRows(m.starters_points)[i]??(Object.hasOwn(m.players_points||{},id)?m.players_points[id]:null));
   const e=sleeperStarterEstimate(id,nfl,points,projectionInputs);estimates.push(e);
   return {slot:slots[i],name:id==='0'?'Empty slot':fText(p?.full_name)||(dst?id+' defense':'Player name unavailable'),nfl,points,...(e.state&&e.state!=='empty'?{gameStatus:e.state}:{}),
    ...(e.state==='scheduled'&&Number.isFinite(e.remaining)?{projection:e.remaining}:{})};
  });
  if(players.length!==slots.length)return null;
  const logo=safeFantasyTeamLogo(user?.metadata?.avatar,'sleeper')||safeFantasyTeamLogo('https://sleepercdn.com/avatars/thumbs/'+(user?.avatar||''),'sleeper');
  const points=fNum(m.custom_points)??fNum(m.points);
  const unplayed=estimates.some(e=>['scheduled','out'].includes(e.state));
  const live=estimates.some(e=>e.state==='inprogress');
  const complete=estimates.every(e=>['final','bye','empty'].includes(e.state));
  const usable=Boolean(projectionInputs)&&points!==null&&estimates.every(e=>Number.isFinite(e.remaining));
  const projection=usable&&!complete&&unplayed&&fNum(m.custom_points)===null?points+estimates.reduce((a,e)=>a+e.remaining,0):null;
  const projectionStatus=!projectionInputs?'unavailable':complete?'final':live?'live':projection===null?'unavailable':'estimated';
  return {name:fText(user?.metadata?.team_name||user?.display_name)||'Team '+m.roster_id,logo:logo||null,points,projection,projectionStatus,players};
 });
 return sides.every(Boolean)?{provider:'sleeper',season:Number(league.season)||null,league:fText(league.name),week,sides}:null;
}

const sleeperSite='https://api.sleeper.app',sleeperRoot=sleeperSite+'/v1',yahooRoot='https://fantasysports.yahooapis.com/fantasy/v2',tokenURL='https://api.login.yahoo.com/oauth2/get_token';
export class FantasyMatchupFeed {
 constructor({credentials={},fetcher=fetch,now=Date.now,onRefresh=()=>{}}={}){
  this.credentials=credentials||{};this.onRefresh=onRefresh;this.fetcher=fetcher;this.now=now;this.sources=new Map();this.resources=new Map();this.token=null;this.delay=null;
 }
 async json(url,options={}){
  const r=await this.fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(9000)});
  if(!r.ok)throw Error('Fantasy source unavailable');
  if(!r.body?.getReader)return r.json();
  const stream=r.body.getReader(),chunks=[];let size=0;
  while(true){const {done,value}=await stream.read();if(done)break;size+=value.length;if(size>33554432){await stream.cancel();throw Error('Fantasy response too large');}chunks.push(value);}
  return JSON.parse(Buffer.concat(chunks,size).toString('utf8'));
 }
 async cached(key,ms,fn){const old=this.resources.get(key);if(old&&this.now()-old.at>=0&&this.now()-old.at<ms)return old.data;const data=await fn();this.resources.set(key,{at:this.now(),data});return data;}

 async prepareConnection(provider,body){
  if(provider==='sleeper'){
   const username=fText(body.username,40);let leagueId=fText(body.league,200);
   if(!fId(leagueId)){
    const u=new URL(leagueId);if(u.protocol!=='https:'||!['sleeper.com','sleeper.app','www.sleeper.com','www.sleeper.app'].includes(u.hostname)||u.port||u.password||u.username)throw Error('Invalid Sleeper link');
    leagueId=/^\/(?:leagues|league)\/(\d{1,24})(?:\/|$)/.exec(u.pathname)?.[1]||'';
   }
   if(!fId(leagueId)||!/^[\w.-]{2,40}$/.test(username))throw Error('Invalid Sleeper connection');
   const base=sleeperRoot+'/league/'+leagueId;
   const [league,users,rosters]=await Promise.all([this.json(base),this.json(base+'/users'),this.json(base+'/rosters')]);
   const user=fOne(fRows(users).filter(u=>(fText(u.username)||fText(u.display_name)).toLowerCase()===username.toLowerCase()));
   const roster=user&&fOne(fRows(rosters).filter(r=>r.owner_id===user.user_id));
   if(league?.sport!=='nfl'||String(league.league_id)!==leagueId||!Number.isSafeInteger(roster?.roster_id)||roster.roster_id<1)throw Error('Sleeper roster not found');
   return {username,leagueId,rosterId:roster.roster_id};
  }
  const teamKey=fText(body.teamKey,100),code=fText(body.code,2048),clientId=fText(body.clientId,300),clientSecret=fText(body.clientSecret,300);
  const pattern=/^\d{1,6}\.l\.\d{1,16}\.t\.\d{1,4}$/;
  if(teamKey&&!pattern.test(teamKey)||!teamKey&&!code)throw Error('Invalid Yahoo team');
  const c=code?{clientId,clientSecret,teamKey}:{...this.credentials.yahoo,teamKey};
  if(!c.clientId||!c.clientSecret||!code&&!c.refreshToken)throw Error('Yahoo authorization is required');
  const r=await this.json(tokenURL,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Authorization:'Basic '+Buffer.from(c.clientId+':'+c.clientSecret).toString('base64')},
    body:new URLSearchParams({redirect_uri:'oob',...(code?{grant_type:'authorization_code',code}:{grant_type:'refresh_token',redirect_uri:'oob',refresh_token:this.token?.refresh||c.refreshToken})})});
  if(typeof r?.access_token!=='string'||typeof (r?.refresh_token||c.refreshToken)!=='string')throw Error('Yahoo authorization unavailable');
  const authorization={Authorization:'Bearer '+r.access_token,Accept:'application/json'};
  let choices=code?[]:(this.credentials.yahoo?.choices||[]).slice(0,16);
  if(code&&!teamKey){
   choices=[];
   try{
    const content=(await this.json(yahooRoot+'/users;use_login=1/games;game_keys=nfl/teams?format=json',{headers:authorization}))?.fantasy_content;
    const games=yRows(content?.users,'user').flatMap(u=>yRows(u.games,'game')).filter(g=>g.code==='nfl'||g.game_code==='nfl');
    const season=Math.max(0,...games.map(g=>Number(g.season)||0));
    choices=games.filter(g=>Number(g.season)===season).flatMap(g=>yRows(g.teams,'team')).filter(t=>typeof t.team_key==='string'&&pattern.test(t.team_key)&&fText(t.name))
      .map(t=>({teamKey:t.team_key,name:fText(t.name)})).slice(0,16);
   }catch{/* A team key can still be saved separately if discovery is unavailable. */}
  }
  const chosen=teamKey||(choices.length===1?choices[0].teamKey:'');
  if(chosen){
   const team=await this.json(yahooRoot+'/team/'+chosen+'?format=json',{headers:authorization});
   if(yParts(team?.fantasy_content?.team).team_key!==chosen)throw Error('Yahoo team not found');
  }
  return {teamKey:chosen,clientId:c.clientId,clientSecret:c.clientSecret,refreshToken:r.refresh_token||c.refreshToken,choices};
 }

 async sleeper(){
  const c=this.credentials.sleeper||{},id=String(c.leagueId||''),roster=Number(c.rosterId),username=fText(c.username,40);
  if(!fId(id)||!(Number.isInteger(roster)&&roster>0||/^[\w.-]{2,40}$/.test(username)))return null;
  const get=s=>this.json(sleeperRoot+s),base='/league/'+id;
  const [state,league,rosters,users]=await Promise.all([
   this.cached('s-week',60000,()=>get('/state/nfl')),this.cached('s-league',600000,()=>get(base)),
   this.cached('s-rosters',300000,()=>get(base+'/rosters')),this.cached('s-users',300000,()=>get(base+'/users'))]);
  const week=fWeek(state?.week);if(String(league?.league_id)!==id||String(league.season)!==String(state?.season)||state?.season_type!=='regular'||!week)return null;
  const uid=roster>0?null:(await this.cached('s-user',86400000,()=>get('/user/'+encodeURIComponent(username))))?.user_id;
  const owner=roster>0?roster:fId(uid)?fOne(fRows(rosters).filter(r=>r.owner_id===uid))?.roster_id:null;if(!owner)return null;
  const season=Number(state.season),scoreInputs=async()=>{
   if(!Number.isInteger(season)||season<2000||season>2100)return null;
   // These optional public feeds surface weekly RotoWire data, not Sleeper’s in-game model.
   const [projections,schedule]=await Promise.all([
    this.cached('s-projections:'+season+':'+week,30*60*1000,()=>this.json(sleeperSite+'/projections/nfl/'+season+'/'+week+'?season_type=regular').catch(()=>null)),
    this.cached('s-schedule:'+season,60000,()=>this.json(sleeperSite+'/schedule/nfl/regular/'+season).catch(()=>null))]);
   return sleeperProjectionInputs(projections,schedule,league.scoring_settings,season,week,this.now());
  };
  const [matchups,catalog,projectionInputs]=await Promise.all([get(base+'/matchups/'+week),this.cached('s-players',86400000,async()=>Object.fromEntries(Object.entries(await get('/players/nfl')).map(([id,p])=>[id,{full_name:p?.full_name||[p?.first_name,p?.last_name].filter(Boolean).join(' '),team:p?.team}])) ),scoreInputs().catch(()=>null)]);
  return sleeperFantasyMatchup({league,matchups,rosters,users,catalog,rosterId:owner,week,projectionInputs});
 }
 async yahoo(){
  const c=this.credentials.yahoo||{},key=fText(c.teamKey,100),pattern=/^\d{1,6}\.l\.\d{1,16}\.t\.\d{1,4}$/;
  if(!pattern.test(key)||!c.clientId||!c.clientSecret||!c.refreshToken)return null;
  const now=this.now();
  if(!this.token||this.token.until<=now){
   const r=await this.json(tokenURL,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Authorization:'Basic '+Buffer.from(c.clientId+':'+c.clientSecret).toString('base64')},
    body:new URLSearchParams({grant_type:'refresh_token',refresh_token:this.token?.refresh||c.refreshToken})});
   if(typeof r?.access_token!=='string'||!(Number(r.expires_in)>30))throw Error('Yahoo authorization unavailable');
   this.token={access:r.access_token,refresh:r.refresh_token||this.token?.refresh||c.refreshToken,until:now+Math.min(3600,Number(r.expires_in))*1000-30000};
   if(r.refresh_token&&r.refresh_token!==c.refreshToken)await this.onRefresh(this,r.refresh_token);
  }
  const get=async s=>(await this.json(yahooRoot+s+'?format=json',{headers:{Authorization:'Bearer '+this.token.access,Accept:'application/json'}}))?.fantasy_content;
  const lk=key.replace(/\.t\.\d+$/,''),league=await this.cached('y-league',90000,async()=>yParts((await get('/league/'+lk))?.league));
  const week=fWeek(league.current_week);if(league.league_key!==lk||!week)return null;
  const response=yParts((await get('/league/'+lk+'/scoreboard;week='+week))?.league);if(response.league_key!==lk)return null;
  const board=yParts(response.scoreboard),keys=yRows(yMatch(board,key)?.teams,'team').map(x=>x.team_key);
  if(keys.length!==2||new Set(keys).size!==2||keys.some(x=>!pattern.test(x)||!x.startsWith(lk+'.t.')))return null;
  const rows=await Promise.all(keys.map(async k=>{const team=yParts((await get('/team/'+k+'/roster;week='+week+'/players/stats;type=week;week='+week))?.team);return [k,team.team_key===k?yParts(team.roster):null];}));
  return yahooFantasyMatchup(league,board,Object.fromEntries(rows),key,week);
 }
 read({delaySeconds=10}={}){
  const now=this.now(),delay=Math.max(0,Math.min(120,Number(delaySeconds)||0))*1000;
  if(this.delay!==delay){this.delay=delay;for(const s of this.sources.values())s.history=[];}
  return ['yahoo','sleeper'].map(provider=>{
   if(!this.credentials[provider]||provider==='yahoo'&&!this.credentials.yahoo.teamKey)return {provider,status:'setup'};
   let s=this.sources.get(provider);if(!s){s={history:[],pending:false,attempted:-Infinity};this.sources.set(provider,s);}
   if(!s.pending&&now-s.attempted>=45000){
    s.attempted=now;s.pending=true;
    this[provider]().then(v=>{if(v)s.history=[...s.history,{at:this.now(),v}].slice(-8);s.status=v?'ready':'unavailable';}).catch(()=>{s.status='unavailable';}).finally(()=>{s.pending=false;});
   }
   const entry=s.history.findLast(x=>now-x.at>=delay&&now-x.at<180000);
   return entry?{...entry.v,status:s.status==='unavailable'||now-entry.at>90000?'stale':'ready'}:{provider,status:s.pending||s.status==='ready'?'loading':s.status||'loading'};
  });
 }
}

export function decorateFantasyMatchups(matchups,games,now=Date.now()){
 return matchups.map(m=>!m.sides?m:{...m,sides:m.sides.map(s=>{
 const players=s.players.map(p=>{
  if(!p.nfl)return p;
  const game=fOne((games||[]).filter(g=>g.league==='NFL'&&g.nflWeek===m.week&&g.season?.type===2&&(!m.season||g.season.year===m.season)&&!g.selectedSnapshot&&!g.scoreboardStale&&!g.displayFrozen&&g.teams?.some(t=>fTeam(t.code)===p.nfl)));
  if(!game||!['inprogress','final','scheduled'].includes(game.status)||/cancel|postpon|suspend|abandon/i.test(game.statusLabel||'')||
    game.status==='scheduled'&&!(Date.parse(game.startsAt)>now))return p;
  return {...p,gameStatus:game.status,startsAt:game.startsAt};
 });
 const live=m.provider==='sleeper'&&players.some(p=>p.gameStatus==='inprogress');
 return {...s,players,...(live?{projection:null,projectionStatus:'live'}:{})};
 })});
}
