// These provider fixtures isolate their original leagues; Live Now and Upcoming have separate coverage tests.
import test from 'node:test';import assert from 'node:assert/strict';
import {GameRotation,manualIds,scoringPriority} from '../lib/rotation.mjs';
import {SelectionPool} from '../lib/selection-pool.mjs';
import {defaults,sanitizeConfig} from '../lib/model.mjs';
import {normalizeScoringSituation,normalizeScoreboard,ESPNFeed} from '../lib/espn.mjs';
const now=Date.parse('2026-11-07T12:00:00Z');
const game=(id,yards=50)=>({id,league:'NFL',status:'inprogress',teams:[{id:'a',code:'AAA'},{id:'b',code:'BBB'}],scoreboardFetchedAt:new Date(now).toISOString(),statsFetchedAt:new Date(now).toISOString(),liveDetails:{fieldState:{gameId:id,phase:'scrimmage',down:1,spot:{x:100-yards,teamId:'a'}}},scoringSituation:{possessionTeamId:'a',yardsToEndzone:yards,fetchedAt:new Date(now).toISOString()}});
const feed=games=>({games,rotation:{entries:games.map(g=>({id:g.id,gameId:g.id}))}});
const cfg=(ids,mode='manual')=>({...defaults,liveLeagues:[],upcomingLeagues:[],selectedId:ids[0]||'',selectedIds:ids,mode});
test('single-pick migration, multi-pick validation, order and explicit redzone mode preserve settings',()=>{
 const migrated=sanitizeConfig({selectedId:'one',showStats:false,timeZone:'America/Toronto'});assert.deepEqual(migrated.selectedIds,['one']);assert.equal(migrated.rotateSeconds,30);assert.equal(migrated.showStats,false);
 const multi=sanitizeConfig(cfg(['a','b','a'],'redzone'));assert.deepEqual(multi.selectedIds,['a','b']);assert.equal(multi.mode,'redzone');assert.equal(multi.rotation,true);assert.deepEqual(manualIds({...multi,mode:'manual'}),['a','b']);
 for(const bad of [null,[''],['x'.repeat(101)],Array.from({length:33},(_,i)=>String(i))])assert.throws(()=>sanitizeConfig({...defaults,liveLeagues:[],upcomingLeagues:[],selectedIds:bad}));
});
test('manual rotation gives live games priority and resumes upcoming once they are final',()=>{
 const a=game('a'),b={...game('b'),status:'scheduled'},c=game('c'),config=cfg(['b','a','c']),r=new GameRotation();
 const f=feed([a,b,c]);
 assert.equal(r.choose(f,config,{now}).id,'a');
 assert.equal(r.choose(f,config,{now:now+29999}).id,'a');
 assert.equal(r.choose(f,config,{now:now+30000}).id,'c');
 a.status='final';assert.equal(r.choose(f,config,{now:now+500000}).id,'c');
 c.status='final';assert.equal(r.choose(f,config,{now:now+500001,blocked:true}).hold,true);
 assert.equal(r.choose(f,config,{now:now+509000}).id,'b');
 assert.deepEqual(config.selectedIds,['b','a','c']);
 assert.deepEqual(f.rotation.entries.map(e=>e.id),['a','b','c']);
});
test('manual rotation interrupts a scheduled preview when a different selected game goes live',()=>{
 const a={...game('a'),status:'scheduled'},b={...game('b'),status:'scheduled'},unselected=game('outside'),config=cfg(['a','b']),r=new GameRotation();
 const f=feed([a,b]);f.games.push(unselected);
 assert.equal(r.choose(f,config,{now}).id,'a');
 b.status='inprogress';assert.equal(r.choose(f,config,{now:now+1000,previewComplete:false}).id,'b');
 b.status='final';a.status='final';assert.equal(r.choose(f,config,{now:now+2000}).id,'b');
});
test('ESPN halftime and intermission remain live instead of showing an upcoming game',()=>{
 const scheduled={...game('upcoming'),status:'scheduled'};
 for(const [league,name,description] of [['NFL','STATUS_HALFTIME','Halftime'],['NHL','STATUS_END_PERIOD','End of Period']]){
  const raw={events:[{id:'491',competitions:[{id:'491',status:{type:{state:'in',name,description}},competitors:[{id:'1',homeAway:'away',team:{displayName:'A'}},{id:'2',homeAway:'home',team:{displayName:'B'}}]}]}]};
  const live=normalizeScoreboard(raw,league,new Date(now).toISOString(),now)[0];
  assert.equal(live.status,'inprogress');
  const f=feed([scheduled,live]),r=new GameRotation(),c=cfg([scheduled.id,live.id]);
  assert.equal(r.choose(f,c,{now}).id,live.id);
  live.status='final';
  assert.equal(r.choose(f,c,{now:now+5000}).id,scheduled.id);
 }
});
test('missing live snapshots and non-playable scheduled events do not mask available previews',()=>{
 const a={...game('a'),selectedSnapshot:true,scoreboardStale:true},b={...game('b'),status:'scheduled',scheduleStatus:'STATUS_POSTPONED'},c={...game('c'),status:'scheduled'};
 const f=feed([a,b,c]),config=cfg(['a','b','c']);
 assert.equal(new GameRotation().choose(f,config,{now}).id,'c');
});
test('replay/celebration lock, menu pause and hidden recovery avoid interruption or catch-up',()=>{
 const f=feed([game('a'),game('b')]),c=cfg(['a','b']),r=new GameRotation();r.choose(f,c,{now});assert.equal(r.choose(f,c,{now:now+31000,blocked:true}).id,'a');assert.equal(r.choose(f,c,{now:now+40000,blocked:false}).id,'b');
 assert.equal(r.choose(f,c,{now:now+200000,paused:true}).id,'b');assert.equal(r.choose(f,c,{now:now+201000,paused:false}).id,'b');assert.equal(r.choose(f,c,{now:now+231000}).id,'a');
});
test('Red Zone weights prioritize verified inside-20/10/5-yard threats without starving others',()=>{
 const games=[game('normal'),game('twenty',20),game('ten',10),game('five',5)],f=feed(games),c=cfg([],'redzone'),r=new GameRotation(),counts={};
 for(let i=0;i<80;i++){const time=now+i*30000;for(const g of games){g.scoreboardFetchedAt=new Date(time).toISOString();g.scoringSituation.fetchedAt=g.scoreboardFetchedAt;g.statsFetchedAt=g.scoreboardFetchedAt;}const chosen=r.choose(f,c,{now:time});counts[chosen.id]=(counts[chosen.id]||0)+1;}
 assert.ok(counts.five>counts.normal,JSON.stringify(counts));assert.ok(counts.ten>counts.normal,JSON.stringify(counts));assert.ok(counts.normal>=9,JSON.stringify(counts));
});
test('priority never guesses missing, stale, unknown-possession, ambiguous or scoring-endpoint positions',()=>{
 const g=game('a',5);assert.equal(scoringPriority(g,{},now),3);g.liveDetails.fieldState.spot.x=90;assert.equal(scoringPriority(g,{},now),2);g.liveDetails.fieldState.spot.x=80;assert.equal(scoringPriority(g,{},now),1);g.liveDetails.fieldState.spot.x=81;assert.equal(scoringPriority(g,{},now),1);
 for(const state of [{spot:{x:100,teamId:'a'}},{spot:null},{spot:{x:NaN,teamId:'a'}},{spot:{x:95,teamId:'unknown'}},{phase:'special-teams'},{gameId:'other'},{down:0}])assert.equal(scoringPriority({...g,liveDetails:{fieldState:{...g.liveDetails.fieldState,...state}}},{},now),0);
 for(const change of [{statsFetchedAt:new Date(now-90001).toISOString()},{statsStale:true},{displayFrozen:true},{scoreboardStale:true}])assert.equal(scoringPriority({...g,...change},{},now),0);
 assert.equal(scoringPriority(g,{stale:true},now),0);
 const teams=g.teams;assert.equal(normalizeScoringSituation({possession:'a',yardLine:7},teams,'now').yardsToEndzone,null);assert.equal(normalizeScoringSituation({possession:'a',possessionText:'BBB 7'},teams,'now').yardsToEndzone,7);assert.equal(normalizeScoringSituation({possession:'a',possessionText:'AAA 7'},teams,'now').yardsToEndzone,93);assert.equal(normalizeScoringSituation({possession:'z',isRedZone:true},teams,'now'),null);
});
test('missing and removed picks remain user-owned, UFC nested cards occupy one slot',()=>{
 const pool=new SelectionPool(),a=game('a'),b={...game('b'),league:'UFC',eventId:'100',cardTitle:'Fight Night'},c={...b,id:'c',status:'scheduled'};
 let rows=[a,b,c],config=cfg(['a','ufc-card:100']);let result=pool.resolve(rows,config,now);assert.equal(result.entries.length,2);assert.equal(result.entries[1].gameId,'b');
 rows=[];result=pool.resolve(rows,config,now+30000);assert.equal(result.entries.length,2);assert.equal(result.entries[0].gameId,'a');assert.ok(rows.every(g=>g.scoreboardStale));pool.resolve(rows,cfg(['ufc-card:100']),now);assert.equal(pool.snapshots.has('a'),false);
});
test('Red Zone waits with no live NFL games, auto-adds kickoffs and removes finals, preserves manual picks',()=>{
 const pool=new SelectionPool(),saved=game('saved'),scheduled={...game('next'),status:'scheduled'},config=cfg(['saved'],'redzone');let rows=[{...saved,league:'NHL'},scheduled];
 assert.equal(pool.resolve(rows,config,now).waiting,true);scheduled.status='inprogress';let result=pool.resolve(rows,config,now);assert.deepEqual(result.entries,[{id:'next',gameId:'next'}]);scheduled.status='final';assert.equal(pool.resolve(rows,config,now).waiting,true);assert.deepEqual(pool.resolve(rows,{...config,mode:'manual'},now).entries,[{id:'saved',gameId:'saved'}]);
});
test('all selected games are hydrated with bounded concurrency and shared 30-second cache',async()=>{
 let active=0,peak=0,detailCalls=0,clock=now;
 const events=Array.from({length:8},(_,i)=>({id:String(i+1),name:'Fixture',competitions:[{id:String(i+1),date:'2026-11-07T12:00:00Z',status:{type:{state:'in'}},competitors:[{id:'a',homeAway:'away',team:{abbreviation:'AAA',displayName:'A'}},{id:'b',homeAway:'home',team:{abbreviation:'BBB',displayName:'B'}}]}]}));
 const f=new ESPNFeed({now:()=>clock,fetcher:async url=>{const detail=url.includes('/summary');if(detail){detailCalls++;active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,1));active--;}return {ok:true,status:200,headers:new Headers(),json:async()=>detail?{plays:[]}:{events}};}});
 const config={...cfg(events.map(e=>'espn-NFL-'+e.id)),leagues:['NFL']};const result=await f.get(config);assert.equal(result.rotation.entries.length,8);assert.equal(detailCalls,8);assert.ok(peak<=3);assert.ok(result.games.every(g=>g.statsFetchedAt));await f.get(config);assert.equal(detailCalls,8);clock+=30001;await f.get(config);assert.equal(detailCalls,16);
});
test('multiple manual snapshots survive restart and Red Zone mode without losing status or picks',async()=>{
 const {mkdtemp,rm,readFile}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),{createApp}=await import('../server.mjs');
 const dir=await mkdtemp(join(tmpdir(),'courtside-multi-'));let server;
 const raw={events:[1,2,3].map((id,i)=>({id:String(id),name:'Fixture '+id,competitions:[{id:String(id),date:'2026-11-07T13:00:00Z',status:{type:{state:['pre','in','post'][i]}},competitors:[{id:'1',homeAway:'away',team:{displayName:'One',abbreviation:'ONE'},score:7},{id:'2',homeAway:'home',team:{displayName:'Two',abbreviation:'TWO'},score:3}]}]}))};
 const response=data=>({ok:true,status:200,headers:new Headers(),json:async()=>data});
 const start=async(empty=false)=>{server=await createApp({dataDir:dir,provider:'espn',now:()=>now+(empty?10*86400000:0),fetcher:async url=>response(url.includes('scoreboard')?(empty?{events:[]}:raw):{})});await new Promise(r=>server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+server.address().port;};
 const stop=()=>new Promise(r=>server.close(r));
 try{
  let base=await start(),config={...cfg(['espn-NFL-1','espn-NFL-2','espn-NFL-3']),leagues:['NFL']};
  let result=await fetch(base+'/api/config',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({config,revision:0})});assert.equal(result.status,200);let state=await(await fetch(base+'/api/state')).json();assert.equal(state.feed.rotation.entries.length,3);assert.equal(JSON.parse(await readFile(join(dir,'selected-games.json'),'utf8')).length,3);
  result=await fetch(base+'/api/config',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({config:{...config,mode:'redzone'},revision:1})});assert.equal(result.status,200);await stop();base=await start(true);state=await(await fetch(base+'/api/state')).json();assert.deepEqual(state.config.selectedIds,config.selectedIds);assert.equal(state.config.mode,'redzone');assert.equal(state.feed.rotation.waiting,true);assert.equal(state.feed.rotation.manualEntries.length,3);assert.ok(state.feed.rotation.manualEntries.every(e=>e.gameId));assert.deepEqual(state.feed.rotation.manualEntries.map(e=>state.feed.games.find(g=>g.id===e.gameId).status),['scheduled','inprogress','final']);
 }finally{if(server?.listening)await stop();await rm(dir,{recursive:true,force:true});}
});
test('Red Zone fetches NFL even when disabled in picker leagues and does not hydrate manual fallback games',async()=>{
 const calls=[];const f=new ESPNFeed({now:()=>now,fetcher:async url=>{calls.push(url);return {ok:true,status:200,headers:new Headers(),json:async()=>({events:[]})};}});const result=await f.get({...cfg(['missing'],'redzone'),leagues:['NHL']});assert.ok(calls.some(url=>url.includes('/football/nfl/')));assert.ok(calls.some(url=>url.includes('/hockey/nhl/')));assert.ok(!calls.some(url=>url.includes('/summary')));assert.equal(result.rotation.waiting,true);assert.deepEqual(result.rotation.manualEntries,[{id:'missing',gameId:null}]);
});
test('Red Zone briefly hydrates newly-final games so a current win overlay can complete',async()=>{
 let clock=now,phase='in',details=0;
 const f=new ESPNFeed({now:()=>clock,fetcher:async url=>{const summary=url.includes('/summary');if(summary)details++;return {ok:true,status:200,headers:new Headers(),json:async()=>summary?{}:{events:[{id:'1',competitions:[{id:'1',date:'2026-11-07T12:00:00Z',status:{type:{state:phase}},competitors:[{id:'1',winner:phase==='post',homeAway:'away',team:{displayName:'One',abbreviation:'ONE'}},{id:'2',homeAway:'home',team:{displayName:'Two',abbreviation:'TWO'}}]}]}]}};}});
 const config={...cfg([],'redzone'),leagues:['NFL']};await f.get(config);clock+=30001;phase='post';let result=await f.get(config);assert.equal(result.rotation.waiting,true);assert.equal(result.games[0].liveDetails.winnerTeamId,'1');assert.ok(result.games[0].statsFetchedAt);assert.equal(details,2);clock+=90001;result=await f.get(config);assert.equal(details,2);assert.equal(result.games[0].statsFetchedAt,undefined);
});
test('editing saved manual picks or interval does not jump the active Red Zone game',()=>{
 const f=feed([game('a'),game('b')]),r=new GameRotation(),c=cfg(['saved'],'redzone');r.choose(f,c,{now});assert.equal(r.choose(f,c,{now:now+30000}).id,'b');assert.equal(r.choose(f,{...c,selectedIds:['different'],rotateSeconds:60},{now:now+31000}).id,'b');assert.equal(r.choose(f,{...c,rotateSeconds:60},{now:now+89999}).id,'b');
});
test('Red Zone priority still receives more screen time with only two live games',()=>{
 const games=[game('ordinary'),game('threat',5)],f=feed(games),r=new GameRotation(),c=cfg([],'redzone'),counts={ordinary:0,threat:0};
 for(let i=0;i<40;i++){const time=now+i*30000;for(const g of games){g.scoreboardFetchedAt=new Date(time).toISOString();g.scoringSituation.fetchedAt=g.scoreboardFetchedAt;g.statsFetchedAt=g.scoreboardFetchedAt;}counts[r.choose(f,c,{now:time}).id]++;}
 assert.ok(counts.threat>counts.ordinary,JSON.stringify(counts));assert.ok(counts.ordinary>=9,JSON.stringify(counts));
});
test('weighted Red Zone fairness holds for 500 turns across every 1–16-game NFL pool',()=>{
 for(let size=1;size<=16;size++){
  const r=new GameRotation(),last=new Map(),games=Array.from({length:size},(_,i)=>game(String(i),[50,20,10,5][i%4])),f=feed(games),c=cfg([],'redzone');
  for(let turn=0;turn<500;turn++){
   const time=now+turn*30000;for(const g of games){g.scoreboardFetchedAt=new Date(time).toISOString();g.scoringSituation.fetchedAt=g.scoreboardFetchedAt;g.statsFetchedAt=g.scoreboardFetchedAt;}
   const next=r.choose(f,c,{now:time}).id;if(last.has(next))assert.ok(turn-last.get(next)<=2*size,`pool ${size}, game ${next}`);last.set(next,turn);
  }
  assert.equal(last.size,size);
 }
});

test('new threats acquire after ten second cooldown, preserve busy lock and stop qualifying when leaving',()=>{
 const a=game('a'),b=game('b'),f=feed([a,b]),r=new GameRotation(),c=cfg([],'redzone');assert.equal(r.choose(f,c,{now}).id,'a');
 b.liveDetails.fieldState.spot.x=95;
 assert.equal(r.choose(f,c,{now:now+9999}).id,'a');assert.equal(r.choose(f,c,{now:now+10000,blocked:true}).id,'a');assert.equal(r.choose(f,c,{now:now+11000}).id,'b');
 a.liveDetails.fieldState.spot.x=96;b.liveDetails.fieldState.spot.x=50;
 assert.equal(r.choose(f,c,{now:now+20000}).id,'b');assert.equal(r.choose(f,c,{now:now+21000}).id,'a');
});
test('delayed field evidence alone controls priority; raw scoring situation cannot override it',()=>{
 const g=game('a',50);g.scoringSituation.yardsToEndzone=1;assert.equal(scoringPriority(g,{},now),0);
 g.liveDetails.fieldState.spot.x=95;g.scoringSituation.yardsToEndzone=90;g.displayDelaySeconds=120;
 assert.equal(scoringPriority(g,{},now+120000),3);assert.equal(scoringPriority({...g,displayFrozen:true},{},now+120000),0);
});

test('NHL game dwell survives repeated short playlist visits instead of freezing first selection',()=>{
 const f=feed(['a','b','c'].map(id=>({...game(id),league:'NHL',status:'scheduled'}))),c={...cfg(['a','b','c']),rotateSeconds:25},r=new GameRotation();
 assert.equal(r.choose(f,c,{now:0}).id,'a');assert.equal(r.choose(f,c,{now:10000,paused:true,parked:true}).id,'a');
 assert.equal(r.choose(f,c,{now:40000,paused:true,parked:true}).id,'a');assert.equal(r.choose(f,c,{now:60000}).id,'a');
 assert.equal(r.choose(f,c,{now:70000,paused:true,parked:true}).id,'a');assert.equal(r.choose(f,c,{now:120000}).id,'a');
 assert.equal(r.choose(f,c,{now:125000}).id,'b');assert.equal(r.choose(f,c,{now:135000,paused:true,parked:true}).id,'b');
 assert.equal(r.choose(f,c,{now:200000}).id,'b');assert.equal(r.choose(f,c,{now:215000}).id,'c');
});

test('replacement acquired during a parked playlist visit gets only its own remaining pause',()=>{
 const f=feed([game('a'),game('b')]),c={...cfg([],'favorites'),rotateSeconds:25},r=new GameRotation();
 assert.equal(r.choose(f,c,{now:0}).id,'a');r.choose(f,c,{now:10000,paused:true,parked:true});
 const changed=feed([game('b'),game('c')]);assert.equal(r.choose(changed,c,{now:50000,paused:true,parked:true}).id,'b');
 assert.equal(r.choose(changed,c,{now:100000}).id,'b');assert.equal(r.since,100000);assert.equal(r.choose(changed,c,{now:125000}).id,'c');
});
