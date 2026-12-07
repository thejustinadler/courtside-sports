import test from 'node:test';
import assert from 'node:assert/strict';
import {standbySpotlight,standbyHeader,standbyArena,StandbyRotation,STANDBY_DWELL_MS,standbyArenaTheme,standbyOctagonPoints,STANDBY_ARENA_DWELL_MS} from '../lib/standby.mjs';
const now=Date.parse('2026-11-26T16:00Z'), stamp=new Date(now).toISOString();
const g=(id,league='NHL',status='scheduled',hours=2,codes=['X','Y'])=>({id,league,status,startsAt:new Date(now+3600000*hours).toISOString(),scoreboardFetchedAt:stamp,teams:codes.map(code=>({code,name:code+' club',score:99}))});
const feed=(games,patch={})=>({provider:'espn',status:'snapshot',fetchedAt:stamp,games,...patch});
const pick=(games,p={})=>standbySpotlight(feed(games),{timeZone:'America/Toronto',favorites:['MON'],...p},now);
test('standby stays live-first and chronological regardless of favorites',()=>{
 const a=g('a','NHL','inprogress',-2,['MON','BUF']), b=g('b','NFL','inprogress',-4),
 c=g('c','NHL','scheduled',4,['MON','PIT']),d=g('d','NFL','scheduled',2);
 assert.equal(pick([b,d,a,c]).game.id,'b');assert.equal(pick([d,c,b]).game.id,'b');assert.equal(pick([d,c]).game.id,'d');assert.equal(pick([b]).label,'On now');
});
test('unsafe and incomplete reports never masquerade as currently available',()=>{
 const g0=g('old','NHL','scheduled',-4),f=g('frozen','NHL','inprogress',-1),c=g('cancel');f.displayFrozen=true;c.statusLabel='Postponed';
 assert.equal(pick([g0,f,c]).game,null);assert.equal(pick([g('disabled')],{leagues:['NFL']}).game,null);
 assert.match(standbySpotlight(feed([],{status:'partial'}),{},now).empty,/Waiting/);
 assert.match(standbySpotlight(feed([g('g')],{stale:true}),{},now).empty,/Waiting/);
 assert.equal(standbySpotlight(feed([g('g')]),{},now,{failed:true}).game,null);
 const item=g('bad');item.teams=[{name:'One side only'}];assert.equal(pick([item]).game,null);
});
test('spotlight has no score or fake action, and all three arena variations exist',()=>{
 const info=pick([g('a','NFL','inprogress',-1,['<Away>','Home'])]);
 const h=standbyHeader(info,{}, {teamMark:()=>'',leagueMark:()=>'',broadcastBadges:()=>''});
 assert.match(h,/On now/);assert.match(h,/&lt;Away&gt;/);assert.doesNotMatch(h,/99|big-score|Q4/);
 for(const [k,mark] of [['field','football-field-plane'],['ice','hockey-rink-plane'],['octagon','standby-fighter-rest']]){
  const a=standbyArena(k);assert.match(a,new RegExp(mark));assert.match(a,/No (?:game|bout) is selected/);
 }
});

test('remote slate, verified matchups, one slot per UFC card',()=>{
 const nextDay=g('tomorrow','NFL','scheduled',27), live=g('live','NFL','inprogress',-1),today=g('today','NHL','scheduled',2),b1={...g('bout1','UFC','scheduled',5),eventId:'card'},b2={...g('bout2','UFC','scheduled',6),eventId:'card'};
 const pinned={...g('pinned','NHL','inprogress',-1),selectedSnapshot:true};
 const info=standbySpotlight(feed([nextDay,live,today,b1,b2,pinned]),{},now);
 assert.equal(info.game.id,'live');assert.equal(info.count,3);
 const done={...g('done','NHL','final',-1),completionConfirmed:true};
 const switched=standbySpotlight(feed([done,nextDay],{provider:'sample',scheduleWindow:{days:['2026-11-26','2026-11-27']}}),{leagues:['NHL','NFL']},now);
 assert.equal(switched.game.id,'tomorrow');
});
test('rotate on dwell, preserve identity across updates, pause and reset',()=>{
 const rotation=new StandbyRotation(),s=(keys,t,p=false)=>rotation.sync(keys,now+t,{paused:p}),frame=STANDBY_DWELL_MS;
 assert.equal(s(['a','b','c'],0),0);
 assert.equal(s(['a','b','c'],frame-1),0);
 assert.equal(s(['a','b','c'],frame),1);
 assert.equal(s(['c','b','a'],frame+200),1);
 assert.equal(s(['c','b','a'],2*frame,true),1);
 assert.equal(s(['c','b','a'],3*frame-1),1);
 assert.equal(s(['c','b','a'],3*frame),2);
 assert.equal(s(['c','b','a'],4*frame),0);
 assert.equal(s(['b','a'],4*frame+1),0);
 rotation.reset();assert.equal(s(['a','b'],10*frame),0);
});
test('standby uses actual rink markings and pixel grounds crew, without fake play markers',()=>{
 const field=standbyArena('field'),ice=standbyArena('ice');
 assert.match(ice,/data-rink-faceoff-dot="center"/);
 assert.match(ice,/zamboni-drive/);assert.match(ice,/standby-ice-finish-near/);assert.match(ice,/standby-ice-finish-far/);assert.doesNotMatch(ice,/break-running/);assert.match(field,/standby-field-crew/);assert.match(field,/standby-fresh-yardline/);assert.match(field,/standby-rake/);
 assert.doesNotMatch(field,/football-sprite|football-carried-ball|first-down-line|endzone-lockup|field-redzone-badge/);
 assert.doesNotMatch(ice,/reported-hockey-event|data-surface-break|ice-brand/);
});

test('production snapshots rotate while unavailable states and stale snapshots stay quiet',()=>{
 const g1=g('a'),g2=g('b','NHL','scheduled',3),rotation=new StandbyRotation(),config={timeZone:'America/Toronto'};
 assert.equal(standbySpotlight(feed([g1,g2]),config,now,{rotation}).game.id,'a');
 assert.equal(standbySpotlight(feed([g1,g2]),config,now+STANDBY_DWELL_MS,{rotation}).game.id,'b');
 for(const patch of [{status:'unavailable'},{status:'sample'},{stale:true}])assert.match(standbySpotlight(feed([g1],patch),config,now).empty,/Waiting/);
 assert.match(standbySpotlight(feed([]),config,now).empty,/No games/);
});

test('standby arena preference is valid, stable across matchups and switches on the half-hour',async()=>{
 const {sanitizeConfig}=await import('../lib/model.mjs');
 assert.equal(sanitizeConfig({}).standbyArenaMode,'match');
 assert.throws(()=>sanitizeConfig({standbyArenaMode:'octagon'}),/Choose Match the featured game/);
 for(const m of ['match','hockey','football','rotate'])assert.equal(sanitizeConfig({standbyArenaMode:m}).standbyArenaMode,m);
 assert.equal(standbyArenaTheme('hockey',now+STANDBY_ARENA_DWELL_MS),'ice');
 assert.equal(standbyArenaTheme('football',now),'field');
 assert.equal(standbyArenaTheme('rotate',now),'ice');
 assert.equal(standbyArenaTheme('rotate',now+STANDBY_ARENA_DWELL_MS-1),'ice');
 assert.equal(standbyArenaTheme('rotate',now+STANDBY_ARENA_DWELL_MS),'field');
 assert.equal(standbyArenaTheme('rotate',now+2*STANDBY_ARENA_DWELL_MS),'ice');
 assert.equal(pick([g('x','UFC')],{standbyArenaMode:'hockey'}).theme,'ice');
 assert.equal(pick([g('x','UFC')],{standbyArenaMode:'match'}).theme,'octagon');
 assert.equal(pick([g('x','NFL')],{standbyArenaMode:'match'}).theme,'field');
 assert.equal(pick([g('x','NHL')],{standbyArenaMode:'match'}).theme,'ice');
});

test('Octagon uses eight equal mat edges and a centered UFC logo',()=>{
 const points=standbyOctagonPoints();assert.equal(points.length,8);
 const edges=points.map(([x,y],i)=>Math.hypot(points[(i+1)%8][0]-x,points[(i+1)%8][1]-y));
 assert(Math.max(...edges)-Math.min(...edges)<1e-9);
 const markup=standbyArena('octagon');
 assert.match(markup,/standby-octagon-logo[^>]*\/ufc.png[^>]*x="207" y="170" width="126" height="126"/);
});
