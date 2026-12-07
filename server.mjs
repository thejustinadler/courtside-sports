import {UFC_PORTRAIT_REGIONS} from './lib/ufc-portrait-heat.mjs';
import {CurrentLeaderboard} from './lib/current-leaderboard.mjs';
import {ControllerFinishTimes} from './lib/controller-finish-times.mjs';
import {VENUE_PHOTOS} from './lib/preview-background.mjs';
import {BOXING_CARD_MARKS,COLLEGE_CONFERENCE_MARKS} from './lib/images.mjs';
import {CfpRankings} from './lib/cfp-rankings.mjs';
import {FinishedSelection} from './lib/finished-selection.mjs';
import {getUfcRankingPortraitBytes} from './lib/ufc-ranking-portraits.mjs';
import {attachTeamSeasonLeaders} from './lib/team-season-leaders.mjs';
import {DisplayDelay} from './lib/display-delay.mjs';
import {LeagueContent,attachTeamDivisions} from './lib/league-content.mjs';
import {TeamDirectory} from './lib/team-directory.mjs';
import {analystPicks,liveUfcAnalystPicks,liveTeamAnalystPicks} from './lib/analyst-picks.mjs';
import {AnalystReview} from './lib/analyst-review.mjs';
import {createMarketFavorites} from './lib/odds.mjs';
import {manualIds} from './lib/rotation.mjs';
import {ownsSelection} from './lib/card-selection.mjs';
import http from 'node:http';
import { isIP } from 'node:net';
import { readFile, writeFile, mkdir, rename, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { timingSafeEqual, createHash, randomUUID } from 'node:crypto';
import { gzip as gzipCallback } from 'node:zlib';
import { promisify } from 'node:util';
import { defaults, sanitizeConfig } from './lib/model.mjs';
import { Feed,FantasyMatchupFeed,decorateFantasyMatchups } from './lib/feed.mjs';
import { ESPNFeed } from './lib/espn.mjs';
import { pinnedSnapshot } from './lib/pinned-selection.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.json':'application/json; charset=utf-8'};
const gzip=promisify(gzipCallback);
// Local release bundles are not public endpoints. Expose only catalogue entries
// and decode only the requested WebP with a per-release resource cache.
const packedVenueFiles=new Map(VENUE_PHOTOS.filter(p=>['nba','ncaab','ncaaf'].includes(p.pack)).map(p=>['/venue-backgrounds/'+p.file,p]));
const venuePacks=new Map();
async function packedVenuePhoto(pathname){
  const entry=packedVenueFiles.get(pathname);if(!entry)return null;
  if(!venuePacks.has(entry.pack))venuePacks.set(entry.pack,(async()=>{
    const filename=path.join(root,'public','venue-backgrounds','pack-'+entry.pack+'.json');
    const raw=await readFile(filename);if(raw.length>2*1024*1024)throw Error('Venue pack is too large');
    const parsed=JSON.parse(raw);
    return parsed?.version===1&&parsed.photos&&typeof parsed.photos==='object'&&!Array.isArray(parsed.photos)?parsed.photos:null;
  })().catch(()=>null));
  const photos=await venuePacks.get(entry.pack);
  const encoded=photos&&Object.hasOwn(photos,entry.file)?photos[entry.file]:null;
  if(typeof encoded!=='string'||encoded.length>96_000||!/^UklGR[A-Za-z0-9+/]+={0,2}$/.test(encoded))return null;
  const b=Buffer.from(encoded,'base64');
  return b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP'&&b.readUInt32LE(4)===b.length-8?b:null;
}

// Explicit gzip;q=0 overrides a wildcard. Missing/invalid qualities fail closed.
export function acceptsGzip(header='') {
  const encodings=new Map();
  for(const entry of String(header).split(',')) {
    const [name,...parameters]=entry.trim().toLowerCase().split(';');
    if(!name)continue;
    let quality=1;
    for(const parameter of parameters) {
      const [key,value]=parameter.trim().split('=');
      if(key==='q')quality=/^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(value||'')?Number(value):0;
    }
    encodings.set(name,Math.min(encodings.get(name)??1,quality));
  }
  return (encodings.get('gzip')??encodings.get('*')??0)>0;
}
export function assetTag(data){return `W/"${createHash('sha256').update(data).digest('hex')}"`;}
function matchesTag(header,tag){return String(header||'').split(',').some(value=>value.trim()==='*'||value.trim().replace(/^W\//,'')===tag.replace(/^W\//,''));}
async function sendBody(res,status,data,type,{tag=null}={}) {
  const req=res.req,raw=Buffer.isBuffer(data)?data:Buffer.from(data);
  res.setHeader('Content-Type',type);
  const compressible=/^(?:text\/|application\/(?:json|javascript)|image\/svg\+xml)/.test(type);
  if(compressible)res.setHeader('Vary','Accept-Encoding');
  if(tag) {
    // Revalidate against the actual bytes on every request, including deployments.
    // APIs keep no-store; only allowlisted public assets can return 304.
    res.setHeader('Cache-Control','no-cache, must-revalidate');res.setHeader('ETag',tag);
    if(matchesTag(req.headers['if-none-match'],tag)){res.writeHead(304);res.end();return;}
  }
  let body=raw;
  if(compressible&&raw.length>=1024&&acceptsGzip(req.headers['accept-encoding'])) {
    try{const zipped=await gzip(raw,{level:4});if(zipped.length<raw.length){body=zipped;res.setHeader('Content-Encoding','gzip');}}catch{/* Identity remains a valid lossless fallback. */}
  }
  res.setHeader('Content-Length',body.length);res.writeHead(status);res.end(req.method==='HEAD'?undefined:body);
}
export function isLocalNetworkAddress(address='') {
  const ip=address.replace(/^::ffff:/i,'');
  return ip==='::1'||(isIP(ip)===4&&/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip))||(isIP(ip)===6&&/^(f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/i.test(ip));
}

function fantasyConnectionSummary(c){return {
 yahoo:c.yahoo?{teamKey:c.yahoo.teamKey,choices:c.yahoo.choices||[]}:null,
 sleeper:c.sleeper?{username:c.sleeper.username,leagueId:c.sleeper.leagueId}:null
};}
function fantasyPrivateRequest(req){const h=String(req.headers.host||'').replace(/:\d+$/,'').replace(/^\[|\]$/g,'');
 return (h==='localhost'||isLocalNetworkAddress(h))&&isLocalNetworkAddress(req.socket.remoteAddress||'')&&!Object.keys(req.headers).some(h=>/^(?:x-forwarded(?:-|$)|forwarded$|via$|x-real-ip$|true-client-ip$|cf-connecting-ip$)/i.test(h));}

export async function createApp({dataDir=process.env.DATA_DIR||path.join(root,'data'),pin=process.env.ADMIN_PIN||'',controllerAuth=process.env.CONTROLLER_AUTH||'pin',provider=process.env.DATA_PROVIDER||'sample',fetcher,now,feedDate=process.env.FEED_DATE,boxingOddsApiKey=process.env.COURTSIDE_BOXING_ODDS_API_KEY,boxingOddsRegion=process.env.COURTSIDE_BOXING_ODDS_REGION,fantasyEnabled=process.env.COURTSIDE_ENABLE_FANTASY==='1'}={}) {
  if(!['sample','thesportsdb','espn'].includes(provider)) throw new Error('DATA_PROVIDER must be sample, thesportsdb or espn.');
  if(!['pin','lan'].includes(controllerAuth)) throw new Error('CONTROLLER_AUTH must be pin or lan.');
  if(controllerAuth==='pin' && pin && pin.length<8) throw new Error('ADMIN_PIN must have at least 8 characters.');
  const authRequired=controllerAuth==='pin'&&Boolean(pin);
  if(fantasyEnabled&&!authRequired)throw new Error('Fantasy requires CONTROLLER_AUTH=pin and ADMIN_PIN.');
  if(feedDate && !/^\d{4}-\d{2}-\d{2}$/.test(feedDate)) throw new Error('FEED_DATE must be YYYY-MM-DD.');
  await mkdir(dataDir,{recursive:true,mode:0o700});
  let config={...structuredClone(defaults),date:''}, revision=0;
  try {config=sanitizeConfig(JSON.parse(await readFile(path.join(dataDir,'settings.json'),'utf8')));}catch(e){if(e.code!=='ENOENT') throw new Error(`Cannot load saved settings: ${e.message}`);}
  const feed=provider==='espn'?new ESPNFeed({fetcher,now,date:feedDate,dataDir,boxingOddsApiKey,boxingOddsRegion}):new Feed({provider,fetcher,now,date:feedDate});
  const fantasyPath=path.join(dataDir,'fantasy-connections.json');
  let fantasyConnections={},fantasyBusy=false,fantasySave=Promise.resolve();
  if(fantasyEnabled)try{const info=await stat(fantasyPath);if(info.isFile()&&!(info.mode&0o077)&&info.size<=16384)fantasyConnections=JSON.parse(await readFile(fantasyPath,'utf8'))||{};}catch{/* Ignore missing or unreadable credentials. */}
  const newFantasy=credentials=>new FantasyMatchupFeed({credentials,fetcher,now,onRefresh:(source,refresh)=>{if(source!==fantasy||fantasyBusy||!fantasyConnections.yahoo)return;return saveFantasy({...fantasyConnections,yahoo:{...fantasyConnections.yahoo,refreshToken:refresh}},false,source);}});
  let fantasy=newFantasy(fantasyConnections);
  const saveFantasy=(value,replace=true,expected=null)=>{
    const save=fantasySave.catch(()=>{}).then(async()=>{
      if(expected&&expected!==fantasy)return;
      const tmp=fantasyPath+'.'+randomUUID()+'.tmp';await writeFile(tmp,JSON.stringify(value),{mode:0o600,flag:'wx'});
      await rename(tmp,fantasyPath);fantasyConnections=value;if(replace)fantasy=newFantasy(fantasyConnections);
    });
    fantasySave=save;return save;
  };
  if(!fantasyEnabled)config.bottomPanel='leaderboards';
  const displayDelay=new DisplayDelay();
  const controllerFinishTimes=new ControllerFinishTimes();
  const controlStatePath=path.join(dataDir,'controller-state.json');
  const configDigest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
  let finishedSelection=new FinishedSelection(),lastControlState='';
  try{
    if((await stat(controlStatePath)).size>65536)throw Error('Cleanup journal exceeds its size limit.');
    {
      const saved=JSON.parse(await readFile(controlStatePath,'utf8'));
      if(saved.version!==1||!Number.isSafeInteger(saved.revision)||saved.revision<0||saved.revision>=Number.MAX_SAFE_INTEGER-1)throw Error('Invalid cleanup journal.');
      {
        const matches=saved.configDigest===configDigest(config);
        // A crash between the state journal and settings rename must invalidate
        // old drafts rather than allow an earlier lineup to overwrite cleanup.
        revision=saved.revision+(matches?0:1);
        if(matches)finishedSelection=new FinishedSelection(saved.finished);
      }
    }
  }catch(error){if(error.code!=='ENOENT'){revision=Date.now();console.warn('Saved game cleanup state could not be restored. Fresh completion evidence and a controller reload are required.');}}
  finishedSelection.prepare(config);
  const saveControlState=async(settings,nextRevision,tracker)=>{
    const serialized=JSON.stringify({version:1,revision:nextRevision,configDigest:configDigest(settings),finished:tracker.serialize()});
    if(serialized===lastControlState)return;
    await writeFile(controlStatePath+'.tmp',serialized,{mode:0o600});await rename(controlStatePath+'.tmp',controlStatePath);lastControlState=serialized;
  };
  const saveSettings=async(settings,nextRevision,tracker)=>{
    // Journal first: startup detects a mismatch if settings cannot commit.
    await saveControlState(settings,nextRevision,tracker);
    const temporary=path.join(dataDir,'settings.json.tmp');
    await writeFile(temporary,JSON.stringify(settings,null,2),{mode:0o600});await rename(temporary,path.join(dataDir,'settings.json'));
  };
  const cfpRankings=new CfpRankings({dataDir,resource:provider==='espn'?feed.resource.bind(feed):null,now});
  const leagueContent=new LeagueContent({dataDir,resource:provider==='espn'?feed.resource.bind(feed):null,ufcFetcher:provider==='espn'?(fetcher??fetch):null,now});
  const currentLeaderboard=new CurrentLeaderboard({resource:provider==='espn'?feed.resource.bind(feed):null,now});
  const teamDirectory=new TeamDirectory({dataDir,now,resource:provider==='espn'?feed.resource.bind(feed):null});
  const pinnedPath=path.join(dataDir,'selected-game.json'),picksPath=path.join(dataDir,'selected-games.json');let lastPinned='',lastPicks='',latestFeed=null;
  if(provider==='espn'){
    try{if((await stat(pinnedPath)).size<=65536){const data=await readFile(pinnedPath,'utf8');if(Buffer.byteLength(data)<=65536)feed.pinned=pinnedSnapshot(JSON.parse(data),config.selectedId);}}
    catch(error){if(error.code!=='ENOENT')console.warn('Saved selected snapshot could not be restored.');}
  }
  if(provider==='espn'){
    try{if((await stat(picksPath)).size<=2097152){const rows=JSON.parse(await readFile(picksPath,'utf8'));if(Array.isArray(rows)&&rows.length<=32)feed.selectionPool.restore(rows.map(row=>({id:row.id,game:pinnedSnapshot(row.game,row.id)})),manualIds(config));}}
    catch(error){if(error.code!=='ENOENT')console.warn('Saved game snapshots could not be restored.');}
    if(feed.pinned&&!feed.selectionPool.snapshots.has(config.selectedId))feed.selectionPool.snapshots.set(config.selectedId,feed.pinned);
  }
  const savePicks=async(rows)=>{
    if(provider!=='espn')return;
    const serialized=JSON.stringify(rows);if(serialized===lastPicks)return;
    await writeFile(picksPath+'.tmp',serialized,{mode:0o600});await rename(picksPath+'.tmp',picksPath);lastPicks=serialized;
  };
  const snapshotRows=(settings,feedState)=>manualIds(settings).map(id=>({id,game:pinnedSnapshot(feedState?.games.find(g=>g.id===feedState.rotation?.manualEntries?.find(e=>e.id===id)?.gameId)||feedState?.games.find(g=>ownsSelection(g,id))||feed.selectionPool.snapshots.get(id),id)})).filter(row=>row.game);
  // All settings and pin writes run on the same queue. Callers provide the
  // immutable selection they are saving; never read mutable feed.pinned here.
  const savePinned=async(snapshot)=>{
    if(provider!=='espn')return;
    const serialized=JSON.stringify(snapshot);
    if(serialized===lastPinned)return;
    const temporary=pinnedPath+'.tmp';
    await writeFile(temporary,serialized,{mode:0o600});await rename(temporary,pinnedPath);lastPinned=serialized;
  };
  // Optional private curator input. No upload/edit endpoint or automatic scraping.
  let analystDocument=null,analystStamp=null,analystLoad=null;
  const readAnalystDocument=async()=>{
    if(analystLoad)return analystLoad;
    analystLoad=(async()=>{
      try{
        const file=path.join(dataDir,'analyst-picks.json'),info=await stat(file),stamp=`${info.mtimeMs}:${info.size}`;
        if(stamp===analystStamp)return analystDocument;
        analystStamp=stamp;analystDocument=null;
        if(info.size>262144){analystDocument={version:0};return analystDocument;}
        const body=await readFile(file,'utf8');if(Buffer.byteLength(body)>262144){analystDocument={version:0};return analystDocument;}
        analystDocument=JSON.parse(body);return analystDocument;
      }catch(error){if(error.code==='ENOENT'){analystDocument=null;analystStamp=null;return null;}analystDocument={version:0};return analystDocument;}
    })().finally(()=>{analystLoad=null;});return analystLoad;
  };
  const analystReview=new AnalystReview({dataDir,now});
  const marketFavorites=provider==='espn'&&!fetcher&&process.env.COURTSIDE_DISABLE_MARKET_FAVORITES!=='1'?createMarketFavorites():null;
  const attempts=new Map();let saving=Promise.resolve();
  const json=(res,status,data)=>sendBody(res,status,JSON.stringify(data),'application/json; charset=utf-8');
  const safeEqual=(a,b)=>{const aa=Buffer.from(a),bb=Buffer.from(b);return aa.length===bb.length&&timingSafeEqual(aa,bb)};
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    const tvPage=/^\/(?:display|tv)(?:[?]|$)/.test(req.url||'');
    const sportsImages=provider==='sample'?'':' https://a.espncdn.com';
    const portraitConnections=provider==='sample'?'':UFC_PORTRAIT_REGIONS.map(s=>s.url).join(' ');
    const fantasyImages=fantasyEnabled&&tvPage?' https://sleepercdn.com https://s.yimg.com https://ct.yimg.com':'';
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"+sportsImages+fantasyImages+"; connect-src 'self' "+portraitConnections+"; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'self'");
    try {
      const url=new URL(req.url,'http://localhost');
      const hostname=new URL(`http://${req.headers.host||'localhost'}`).hostname;
      const allowed=hostname==='localhost'||isLocalNetworkAddress(hostname.replace(/^\[|\]$/g,''))||hostname.endsWith('.local')||(process.env.ALLOWED_HOSTS||'').split(',').includes(hostname);
      if(!allowed)return json(res,403,{error:'Host not allowed. Use localhost or your NAS LAN IP.'});
      if(req.method==='GET'&&url.pathname==='/api/teams')return json(res,200,await teamDirectory.get());
      if(req.method==='GET'&&url.pathname==='/api/state'){
        const stateConfig=config,stateRevision=revision;
        const feedState=await feed.get(stateConfig);
        // This service releases only spoiler-safe aggregate snapshots. The same
        // safe content powers controller previews and the delayed TV response.
        // It cannot inject game objects or change existing provider selection.
        // Fill in the background so aggregate requests cannot delay game polls.
        try{feedState.content=await leagueContent.get(stateConfig,feedState,{waitForRefresh:false});}
        catch{feedState.content={datasets:[],note:'League content is unavailable. Games continue normally.'};}
        try{feedState.content.datasets.push(...await cfpRankings.get(stateConfig,feedState,{waitForRefresh:false}));}catch{/* CFP failure never blocks games or other cards. */}
        // Current aggregates are isolated for the two Leaderboard cards.
        // All preview/header consumers below retain the original safe datasets.
        try{feedState.content.leaderboardDatasets=await currentLeaderboard.get(stateConfig,feedState,feedState.content.datasets||[]);}
        catch{feedState.content.leaderboardDatasets=[];}
        attachTeamDivisions(feedState,{now:now?now():Date.now()});
        attachTeamSeasonLeaders(feedState,{now:now?now():Date.now()});
        try{await analystReview.settle(feedState);}catch(error){console.warn('Analyst grading unavailable:',error.message);}
        const queueDocument=await analystReview.document();
        const analystDocument=queueDocument.configured?queueDocument:await readAnalystDocument();
        const reviewState=await analystReview.snapshot();
        const displayApprovals=queueDocument.configured&&!reviewState.error?reviewState.entries:null;
        for(const game of feedState.games){game.analystPicks=analystPicks(game,analystDocument,{now:now?now():Date.now(),trackedRecords:queueDocument.picks.length?reviewState.summary:[],approvedEntries:displayApprovals});if(game.league==='UFC'&&game.status==='inprogress')game.liveUfcPicks=liveUfcAnalystPicks(game,analystDocument,{now:now?now():Date.now(),approvedEntries:displayApprovals});if(['NFL','NHL','NCAAF'].includes(game.league)&&game.status==='inprogress')game.liveTeamPicks=liveTeamAnalystPicks(game,analystDocument,{now:now?now():Date.now(),approvedEntries:displayApprovals});}
        const liveMarketIds=new Set(process.env.COURTSIDE_DISABLE_LIVE_MARKETS==='1'?[]:(feedState.rotation?.entries||[]).map(entry=>entry.gameId));
        marketFavorites?.attach(feedState.games,now?now():Date.now(),{liveIds:liveMarketIds});
        let responseConfig=stateConfig,responseRevision=stateRevision,displayFeed=null,autoRemoved=[];
        const persist=saving=saving.catch(()=>{}).then(async()=>{
          if(revision!==stateRevision)return;
          const observedAt=now?now():Date.now();
          latestFeed=feedState;
          controllerFinishTimes.observe(feedState,observedAt);
          // Buffer complete snapshots even when only the controller is open.
          // Cleanup sees the same spoiler-safe state that the TV can receive.
          displayFeed=url.searchParams.get('display')==='1'||stateConfig.autoRemoveFinished?displayDelay.project(feedState,stateConfig,observedAt):null;
          const tracker=new FinishedSelection(finishedSelection.serialize());
          const remove=tracker.observe(displayFeed||feedState,feedState,stateConfig,observedAt);
          if(remove.length){
            const ids=manualIds(stateConfig).filter(id=>!remove.includes(id));
            const next=sanitizeConfig({...stateConfig,selectedIds:ids,selectedId:ids[0]||''});
            tracker.prepare(next);
            const picks=snapshotRows(next,feedState),snapshot=picks.find(row=>row.id===next.selectedId)?.game||null;
            await savePinned(snapshot);await savePicks(picks);await saveSettings(next,revision+1,tracker);
            config=next;revision++;finishedSelection=tracker;
            feed.setSelection?.(next.selectedId);feed.pinned=snapshot;feed.selectionPool.prepare(next);feed.selectionPool.restore(picks,ids);
            responseConfig=next;responseRevision=revision;autoRemoved=remove;
            feedState.rotation=feed.selectionPool.resolve(feedState.games,next,observedAt,feedState);
            const selected=feedState.games.find(game=>game.id===feedState.rotation.manualEntries.find(entry=>entry.id===next.selectedId)?.gameId);
            Object.assign(feedState,{selectedId:selected?.id||null,requestedSelectedId:next.selectedId||null,selectionStatus:!next.selectedId?'unselected':!selected?'unavailable':selected.scoreboardStale?'stale':'available',selectionMessage:!next.selectedId?'Choose a featured game from the remote.':null});
            displayFeed=displayDelay.project(feedState,next,observedAt);
          }else{
            await saveControlState(stateConfig,stateRevision,tracker);finishedSelection=tracker;
            const snapshot=pinnedSnapshot(feedState.games.find(game=>game.id===feedState.selectedId),stateConfig.selectedId);
            await savePinned(snapshot);await savePicks(snapshotRows(stateConfig,feedState));
          }
        });
        try{await persist;}catch{console.warn('Selected snapshot or cleanup state could not be saved; uncommitted cleanup is not applied.');}
        const isDisplay=url.searchParams.get('display')==='1';
        const rawResult=isDisplay?(displayFeed||displayDelay.project(feedState,responseConfig,now?now():Date.now())):feedState;
        let resultFeed=rawResult;
        if(isDisplay&&responseConfig.bottomPanel==='fantasy'&&fantasyEnabled&&fantasyPrivateRequest(req)){
          const matchups=fantasy.read({delaySeconds:responseConfig.nflDelaySeconds});
          resultFeed={...resultFeed,fantasyMatchups:decorateFantasyMatchups(matchups,rawResult.games,now?now():Date.now())};
        }
        return json(res,200,{...(url.searchParams.get('display')==='1'?{}:{controllerGames:{finished:controllerFinishTimes.snapshot(now?now():Date.now())}}),config:responseConfig,revision:responseRevision,authRequired,fantasyEnabled,controllerAccess:controllerAuth==='lan'?'lan':authRequired?'pin':'localhost',feed:resultFeed,autoRemoved,serverTime:new Date(now?now():Date.now()).toISOString()});
      }

      if(url.pathname==='/api/fantasy/connections'){
        if(!fantasyEnabled)return json(res,404,{error:'Fantasy is disabled.'});
        const ip=req.socket.remoteAddress||'';
        if(!fantasyPrivateRequest(req)||req.headers['sec-fetch-site']==='cross-site'||req.headers.origin&&![('http://'+req.headers.host),('https://'+req.headers.host)].includes(req.headers.origin))return json(res,403,{error:'Use the controller directly on your trusted local network.'});
        if(!['GET','POST'].includes(req.method))return json(res,405,{error:'Method not allowed.'});
        if(authRequired){
          const record=attempts.get(ip)||{count:0,start:Date.now()};
          if(Date.now()-record.start>60000){record.count=0;record.start=Date.now();}
          if(record.count>=12)return json(res,429,{error:'Too many incorrect codes. Wait one minute.'});
          if(!safeEqual(String(req.headers['x-admin-pin']||''),pin)){record.count++;attempts.set(ip,record);return json(res,401,{error:'Enter your configured controller admin code.'});}
          attempts.delete(ip);
        }
        if(req.method==='GET')return json(res,200,fantasyConnectionSummary(fantasyConnections));
        if(!String(req.headers['content-type']).startsWith('application/json'))return json(res,415,{error:'JSON required.'});
        let payload,body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>8192)return json(res,413,{error:'Connection request too large.'});}
        try{payload=JSON.parse(body);}catch{return json(res,400,{error:'Invalid connection request.'});}
        if(!payload||!['yahoo','sleeper'].includes(payload.provider)||!['save','remove'].includes(payload.action))return json(res,400,{error:'Choose a fantasy provider and action.'});
        if(fantasyBusy)return json(res,409,{error:'Another connection is being updated. Try again in a moment.'});
        fantasyBusy=true;
        try{
          const next={...fantasyConnections},provider=payload.provider;
          if(payload.action==='remove')delete next[provider];
          else next[provider]=await fantasy.prepareConnection(provider,payload);
          await saveFantasy(next);return json(res,200,fantasyConnectionSummary(fantasyConnections));
        }catch{return json(res,422,{error:payload.provider==='yahoo'?'Yahoo connection not saved. Check your app credentials, fresh one-time code, and team key.':'Sleeper connection not saved. Check that the league and username belong to the same NFL league.'});}
        finally{fantasyBusy=false;}
      }
      if(req.method==='GET'&&url.pathname==='/health') return json(res,200,{ok:true,provider,version:'0.10.1'});
      if(url.pathname==='/api/analysts') {
        if(!['GET','POST'].includes(req.method))return json(res,405,{error:'Method not allowed.'});
        if(req.headers.origin && req.headers.origin!==`http://${req.headers.host}` && req.headers.origin!==`https://${req.headers.host}`)return json(res,403,{error:'Cross-origin review access is not allowed.'});
        if(req.headers['sec-fetch-site']==='cross-site')return json(res,403,{error:'Cross-site review access is not allowed.'});
        const ip=req.socket.remoteAddress||'unknown';
        if(controllerAuth==='lan'&&!isLocalNetworkAddress(ip))return json(res,403,{error:'Review is limited to local-network connections.'});
        if(controllerAuth==='pin'&&!pin&&!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(ip))return json(res,403,{error:'Set ADMIN_PIN, or explicitly choose trusted local-network controller access.'});
        if(authRequired){
          const record=attempts.get(ip)||{count:0,start:Date.now()};
          if(Date.now()-record.start>60000){record.count=0;record.start=Date.now();}
          if(record.count>=12)return json(res,429,{error:'Too many incorrect codes. Wait one minute.'});
          if(!safeEqual(String(req.headers['x-admin-pin']||''),pin)){record.count++;attempts.set(ip,record);return json(res,401,{error:'Enter your configured server admin code to open the private review queue.'});}
          attempts.delete(ip);
        }
        let payload;
        if(req.method==='POST'){
          if(!String(req.headers['content-type']).startsWith('application/json'))return json(res,415,{error:'JSON required.'});
          let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>262144)return json(res,413,{error:'Import is too large. Maximum 256 KiB.'});}
          try{payload=JSON.parse(body);}catch{return json(res,400,{error:'Invalid JSON.'});}
        }
        const feedState=await feed.get(config);
        try{
          await analystReview.settle(feedState);
          if(req.method==='POST')await analystReview.change(payload,feedState);
          return json(res,200,await analystReview.snapshot(feedState));
        }catch(error){if(error.statusCode)return json(res,error.statusCode,{error:error.message});throw error;}
      }
      if(req.method==='PUT'&&url.pathname==='/api/config') {
        // Reject cross-site writes, including ordinary HTML form submissions.
        if(req.headers.origin && req.headers.origin!==`http://${req.headers.host}` && req.headers.origin!==`https://${req.headers.host}`) return json(res,403,{error:'Cross-origin changes are not allowed.'});
        if(req.headers['sec-fetch-site']==='cross-site') return json(res,403,{error:'Cross-site changes are not allowed.'});
        if(!String(req.headers['content-type']).startsWith('application/json')) return json(res,415,{error:'JSON required.'});
        const ip=req.socket.remoteAddress || 'unknown';
        if(controllerAuth==='lan'&&!isLocalNetworkAddress(ip))return json(res,403,{error:'Password-free controls are limited to local-network connections.'});
        if(controllerAuth==='pin'&&!pin && !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(ip)) return json(res,403,{error:'Set ADMIN_PIN, or explicitly choose CONTROLLER_AUTH=lan for a trusted home network.'});
        if(authRequired) {
          const record=attempts.get(ip)||{count:0,start:Date.now()};
          if(Date.now()-record.start>60000){record.count=0;record.start=Date.now()}
          if(record.count>=12)return json(res,429,{error:'Too many incorrect codes. Wait one minute.'});
          if(!safeEqual(String(req.headers['x-admin-pin']||''),pin)){record.count++;attempts.set(ip,record);return json(res,401,{error:'Enter the admin code configured on your server.'});}
          attempts.delete(ip);
        }
        let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>32768)return json(res,413,{error:'Settings are too large.'});}
        let payload;try{payload=JSON.parse(body)}catch{return json(res,400,{error:'Invalid JSON.'})}
        let next;try{next=sanitizeConfig(payload.config);if(!fantasyEnabled&&next.bottomPanel==='fantasy')throw Error('Fantasy is disabled.');}catch(e){return json(res,400,{error:e.message})}
        let result;
        saving=saving.catch(()=>{}).then(async()=>{
          if(payload.revision!==revision){result={code:409,data:{error:'Settings changed on another controller. Reload before saving.',config,revision}};return;}
          const candidate=(next.selectedId===config.selectedId?latestFeed?.games.find(game=>game.id===latestFeed.selectedId&&ownsSelection(game,next.selectedId)):null)||latestFeed?.games.find(game=>ownsSelection(game,next.selectedId))||(ownsSelection(feed.pinned,next.selectedId)?feed.pinned:null);
          const snapshot=pinnedSnapshot(candidate,next.selectedId);
          // No fetch while saving. A visible cached game can be pinned immediately;
          // otherwise remove the prior selection's snapshot explicitly.
          const picks=snapshotRows(next,latestFeed);
          await savePinned(snapshot);await savePicks(picks);
          const tracker=new FinishedSelection(finishedSelection.serialize());tracker.prepare(next);
          await saveSettings(next,revision+1,tracker);
          config=next;revision++;finishedSelection=tracker;feed.setSelection?.(config.selectedId);feed.pinned=snapshot;feed.selectionPool.prepare(config);feed.selectionPool.restore(picks,manualIds(config));result={code:200,data:{config,revision}};
        });
        const saveOperation=saving;
        try{await saveOperation}catch(e){if(saving===saveOperation)saving=Promise.resolve();throw e}
        return json(res,result.code,result.data);
      }
      if(req.method!=='GET'&&req.method!=='HEAD')return json(res,405,{error:'Method not allowed.'});
      // Keyboard-friendly explicit TV entry; never changes controller settings.
      if(url.pathname==='/tv'){
        const rotation=url.searchParams.get('rotate');
        const target='/display?layout=tv'+(['none','cw','ccw'].includes(rotation)?'&rotate='+rotation:'');
        res.writeHead(302,{Location:target,'Cache-Control':'no-store'});return res.end();
      }
      const files={'/projected-lineups.mjs':'../lib/projected-lineups.mjs','/boxing.mjs':'../lib/boxing.mjs','/boxing-view.mjs':'../lib/boxing-view.mjs','/boxing.css':'boxing.css','/basketball.mjs':'../lib/basketball.mjs','/nba-league.png':'nba-league.png','/basketball.css':'basketball.css','/standby.mjs':'../lib/standby.mjs','/standby.css':'standby.css','/sync-wait.mjs':'../lib/sync-wait.mjs','/sync-wait.css':'sync-wait.css','/football-score-beats.mjs':'../lib/football-score-beats.mjs','/football-score-render.mjs':'../lib/football-score-render.mjs','/football-call-scenes.mjs':'../lib/football-call-scenes.mjs','/lib/football-call-scenes.mjs':'../lib/football-call-scenes.mjs','/football-sprites.mjs':'../lib/football-sprites.mjs','/lib/football-sprites.mjs':'../lib/football-sprites.mjs','/rink-geometry.mjs':'../lib/rink-geometry.mjs','/lib/rink-geometry.mjs':'../lib/rink-geometry.mjs','/surface-outcomes.mjs':'../lib/surface-outcomes.mjs','/lib/surface-outcomes.mjs':'../lib/surface-outcomes.mjs','/hockey-shot-scene.mjs':'../lib/hockey-shot-scene.mjs','/lib/hockey-shot-scene.mjs':'../lib/hockey-shot-scene.mjs','/hockey-attempt-evidence.mjs':'../lib/hockey-attempt-evidence.mjs','/lib/hockey-attempt-evidence.mjs':'../lib/hockey-attempt-evidence.mjs','/surface-retro.js':'surface-retro.js','/surface-retro.mjs':'../lib/surface-retro.mjs','/lib/surface-retro.mjs':'../lib/surface-retro.mjs','/football-retro.js':'football-retro.js','/football-retro.mjs':'../lib/football-retro.mjs','/lib/football-retro.mjs':'../lib/football-retro.mjs','/football-timeouts.mjs':'../lib/football-timeouts.mjs','/team-prefight-odds.mjs':'../lib/team-prefight-odds.mjs','/team-pregame-header.mjs':'../lib/team-pregame-header.mjs','/hat-trick.mjs':'../lib/hat-trick.mjs','/hat-trick-player.js':'hat-trick-player.js','/team-final.mjs':'../lib/team-final.mjs','/lib/team-final.mjs':'../lib/team-final.mjs','/lib/basketball.mjs':'../lib/basketball.mjs','/hockey-sprites.mjs':'../lib/hockey-sprites.mjs','/lib/hockey-sprites.mjs':'../lib/hockey-sprites.mjs','/team-final-player.js':'team-final-player.js','/controller-games.mjs':'../lib/controller-games.mjs','/ufc-prefight-odds.mjs':'../lib/ufc-prefight-odds.mjs','/odds.mjs':'../lib/odds.mjs','/ufc-portrait-heat.mjs':'../lib/ufc-portrait-heat.mjs','/ufc-winner.mjs':'../lib/ufc-winner.mjs','/country-flags.mjs':'../lib/country-flags.mjs','/ufc-dom.js':'ufc-dom.js','/tv-header.css':'tv-header.css','/tv-profile.css':'tv-profile.css','/broadcast-layout.css':'broadcast-layout.css','/surface-break.js':'surface-break.js','/surface-breaks.mjs':'../lib/surface-breaks.mjs','/lib/surface-breaks.mjs':'../lib/surface-breaks.mjs','/surface-fun.css':'surface-fun.css','/stat-rotation.js':'stat-rotation.js','/team-season-leaders.mjs':'../lib/team-season-leaders.mjs','/position-season-leaders.mjs':'../lib/position-season-leaders.mjs','/field-status.mjs':'../lib/field-status.mjs','/stat-comparison.mjs':'../lib/stat-comparison.mjs','/ufc-strike-tracker.mjs':'../lib/ufc-strike-tracker.mjs','/ufc-surface.mjs':'../lib/ufc-surface.mjs','/ufc-surface.css':'ufc-surface.css','/analysts':'analysts.html','/analysts.js':'analysts.js','/analysts.css':'analysts.css','/favorites.mjs':'../lib/favorites.mjs','/favorite-picker.js':'favorite-picker.js','/':'admin.html','/admin':'admin.html','/display':'display.html','/rail-ticker.js':'rail-ticker.js','/display.js':'display.js','/admin.js':'admin.js','/team-ui.js':'team-ui.js','/styles.css':'styles.css','/gameplay-v07.css':'gameplay-v07.css','/replay-v08.css':'replay-v08.css','/play-replay.js':'play-replay.js','/play-replay.mjs':'../lib/play-replay.mjs','/display-v06.css':'display-v06.css','/admin-v06.css':'admin-v06.css','/broadcast-ui.js':'broadcast-ui.js','/display-data.mjs':'../lib/display-data.mjs','/card-selection.mjs':'../lib/card-selection.mjs','/analyst-picks.mjs':'../lib/analyst-picks.mjs','/analyst-v09.css':'analyst-v09.css','/ufc-preview-view.mjs':'../lib/ufc-preview-view.mjs','/ufc-preview-v09.css':'ufc-preview-v09.css','/celebration-v09.css':'celebration-v09.css','/celebration-view.mjs':'../lib/celebration-view.mjs','/odds-ui.mjs':'../lib/odds-ui.mjs','/rotation.mjs':'../lib/rotation.mjs','/model.mjs':'../lib/model.mjs','/schedule.mjs':'../lib/schedule.mjs','/images.mjs':'../lib/images.mjs','/broadcasts.mjs':'../lib/broadcasts.mjs','/live-view.mjs':'../lib/live-view.mjs','/live-events.mjs':'../lib/live-events.mjs'};
      if(process.env.ENABLE_QA==='1')files['/qa']='../test/ui-harness.html';
      Object.assign(files,{'/today-selection.mjs':'../lib/today-selection.mjs','/app-areas.mjs':'../lib/app-areas.mjs','/tv-playlist.mjs':'../lib/tv-playlist.mjs','/content-title.js':'content-title.js','/playlist-view.js':'playlist-view.js','/playlist.css':'playlist.css','/playlist-admin.js':'playlist-admin.js','/playlist-admin.css':'playlist-admin.css'});
      Object.assign(files,{'/lib/images.mjs':'../lib/images.mjs','/lib/broadcasts.mjs':'../lib/broadcasts.mjs','/team-logos/nhl-wsh-historic.svg':'team-logos/nhl-wsh-historic.svg','/team-logos/nhl-tb-white.png':'team-logos/nhl-tb-white.png','/team-logos/nfl-nyg-white.png':'team-logos/nfl-nyg-white.png'});
      Object.assign(files,{'/network-logos/prime-video.png':'network-logos/prime-video.png','/network-logos/tnt.svg':'network-logos/tnt.svg','/network-logos/cbs.svg':'network-logos/cbs.svg','/network-logos/fox.svg':'network-logos/fox.svg','/network-logos/paramount-plus.svg':'network-logos/paramount-plus.svg','/network-logos/nbc.png':'network-logos/nbc.png'});
      Object.assign(files,Object.fromEntries([...Object.values(COLLEGE_CONFERENCE_MARKS),...Object.values(BOXING_CARD_MARKS)].map(({src})=>[src,src.slice(1)])));
      Object.assign(files,{'/preview-background.js':'preview-background.js','/lib/preview-background.mjs':'../lib/preview-background.mjs','/venue-backgrounds/credits.json':'venue-backgrounds/credits.json','/venue-backgrounds/credits.html':'venue-backgrounds/credits.html',...Object.fromEntries([...VENUE_PHOTOS.map(p=>p.file),'octagon-concept.webp','boxing-ring-concept.webp'].map(name=>['/venue-backgrounds/'+name,'venue-backgrounds/'+name]))});

      if(packedVenueFiles.has(url.pathname)){
        const venue=await packedVenuePhoto(url.pathname);
        return venue?sendBody(res,200,venue,'image/webp',{tag:assetTag(venue)}):json(res,404,{error:'Not found.'});
      }
      const portrait=getUfcRankingPortraitBytes(url.pathname);
      if(portrait)return sendBody(res,200,portrait,'image/png',{tag:assetTag(portrait)});
      const file=files[url.pathname];if(!file)return json(res,404,{error:'Not found.'});
      const data=await readFile(path.join(root,'public',file)).catch(e=>e.code==='ENOENT'?null:Promise.reject(e));if(data===null)return json(res,404,{error:'Not found.'});return sendBody(res,200,data,types[path.extname(file)]||'application/octet-stream',{tag:assetTag(data)});
    }catch(e){console.error('Request failed:',e.code||e.name||'Error');if(!res.headersSent)json(res,500,{error:'Server error. Check the server log.'});else res.end();}
  });
  server.requestTimeout=15000;server.headersTimeout=10000;
  return server;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const args=process.argv.slice(2);
  const flag=name=>{const i=args.indexOf(name);return i>=0?args[i+1]:undefined};
  const host=flag('--host')||process.env.HOST||'127.0.0.1';const port=Number(flag('--port')||process.env.PORT||8787);
  if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid port.');
  const app=await createApp();app.listen(port,host,()=>{
    console.log(`Courtside running at http://${host}:${port}`);
    console.log(`Controller: /admin · Display: /display · Data: ${process.env.DATA_PROVIDER||'sample'}`);
    if(process.env.CONTROLLER_AUTH==='lan')console.log('Password-free LOCAL controller enabled. Anyone able to reach this app through the local network can change the TV. Do not expose this app publicly.');
    else if(!process.env.ADMIN_PIN)console.log('LAN changes are disabled without ADMIN_PIN. Localhost controller is enabled.');
  });
}
