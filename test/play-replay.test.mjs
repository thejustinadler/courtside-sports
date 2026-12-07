import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeLiveDetails,hockeyPosition} from '../lib/live-data.mjs';
import {getPlayReplay,footballPlayType,hockeyPlayType} from '../lib/play-replay.mjs';
const game={league:'NFL',status:'inprogress',competitionId:'1',teams:[{id:'a'},{id:'h'}]};
const football={id:'p1',type:{text:'Rush'},text:'Reported run',statYardage:8,start:{team:{id:'a'},yardsToEndzone:70,down:1,distance:10},end:{team:{id:'a'},yardsToEndzone:60}};
const normalized=(p,g=game)=>({...g,liveDetails:normalizeLiveDetails({plays:[p]},g)});
const replay=(p,g=game)=>getPlayReplay(normalized(p,g));
test('football routes use reported endpoints while gain uses source statistic, not displacement',()=>{
 const r=replay(football);assert.equal(r.type,'run');assert.equal(r.canMove,true);assert.equal(r.start.x,30);assert.equal(r.end.x,40);assert.equal(r.gain,8);assert.equal(r.lineOfScrimmage,30);assert.equal(r.firstDown,40);assert.equal(r.direction,1);assert.match(r.caption,/illustrative/);
 assert.equal(replay({...football,statYardage:undefined}).gain,null);
 assert.equal(replay({...football,type:{text:'Pass Reception'}}).type,'pass');
});
test('right-side offense line to gain points left, never beyond the goal line',()=>{
 const p={...football,start:{team:{id:'h'},yardsToEndzone:30,down:2,distance:7},end:{team:{id:'h'},yardsToEndzone:25}};
 let r=replay(p);assert.equal(r.direction,-1);assert.equal(r.firstDown,23);
 r=replay({...p,start:{...p.start,distance:40}});assert.equal(r.firstDown,null);
 for(const invalid of [null,-1,101,'foo',true])assert.equal(replay({...p,start:{...p.start,distance:invalid}}).firstDown,null);
 assert.equal(replay({...p,start:{...p.start,down:0}}).lineOfScrimmage,null);
});
test('turnovers, sacks, kicks, incompletions and unknown types never draw endpoint routes',()=>{
 for(const [type,expected] of [['Interception Return','turnover'],['Fumble Recovery (Own)','turnover'],['Sack','sack'],['Punt','kick'],['Kickoff','kick'],['Field Goal Good','kick'],['Pass Incompletion','incomplete'],['Incomplete Pass','incomplete'],['Unrecognized','unknown']]){
  const r=replay({...football,type:{text:type}});assert.equal(r.type,expected,type);assert.equal(r.canMove,false,type);
 }
 assert.equal(replay({...football,end:{team:{id:'h'},yardsToEndzone:60}}).canMove,false);
 assert.equal(replay({...football,text:'Runner fumbles, defense recovers.'}).type,'turnover');
});
test('no-play/clock are skipped and penalty enforcement cannot be misread as ball movement',()=>{
 for(const type of ['Timeout','End of Period','Two Minute Warning','No Play']){const r=replay({...football,type:{text:type}});assert.equal(r.eligible,false);assert.equal(r.canMove,false);assert.equal(r.start,null);assert.equal(r.state,'no-play');}
 for(const text of ['Runner gains ten. PENALTY: holding.','Penalty declined.','Offsetting penalties.']){const r=replay({...football,text});assert.equal(r.type,'penalty');assert.equal(r.canMove,false);assert.equal(r.eligible,true);assert.equal(r.firstDown,null);}
 for(const text of ['Run for 10. No Play.','The play was overturned.'])assert.equal(replay({...football,text}).start,null);
});
test('missing/malformed endpoint and source gain never synthesize positions',()=>{
 for(const endpoint of [null,{},false,{team:{id:'z'},yardsToEndzone:30},{team:{id:'a'},yardsToEndzone:NaN}]){const r=replay({...football,start:endpoint});assert.equal(r.start,null);assert.equal(r.canMove,false);}
 for(const value of [null,true,NaN,Infinity,' ','eight'])assert.equal(replay({...football,statYardage:value}).gain,null);
 for(const input of [undefined,null,{}, {league:'NFL',liveDetails:{plays:'bad'}},{league:'NHL',liveDetails:{plays:[null]}}])assert.doesNotThrow(()=>getPlayReplay(input));
 assert.doesNotThrow(()=>normalizeLiveDetails({boxscore:{players:[null,{statistics:[null,{athletes:[null]}]}]},header:{competitions:[null]},drives:{previous:[null]},scoringPlays:[null]},game));
});
test('hockey types stay localized and do not infer net direction or connect separate events',()=>{
 const g={...game,league:'NHL'};
 for(const [type,expected] of [['Shot','shot'],['Goal','goal'],['Missed','missed'],['Blocked','blocked'],['Face Off','faceoff'],['Hit','hit'],['Giveaway','turnover'],['Takeaway','turnover'],['Tripping','penalty']]){
  const p={id:'h1',text:'Reported hockey event',type:{text:type},coordinate:{x:-69,y:9}};const r=replay(p,g);
  assert.equal(r.type,expected);assert.equal(r.event.x,-69);assert.equal(r.eligible,true);assert.equal(r.canMove,false);assert.equal(r.start,null);assert.equal(r.end,null);assert.equal(r.direction,null);
  const missing=replay({...p,coordinate:null},g);assert.equal(missing.eligible,true);assert.equal(missing.event,null);assert.equal(missing.canMove,false);assert.equal(missing.state,'callout');assert.match(missing.caption,/location not supplied/);
 }
 assert.equal(hockeyPlayType({type:{abbreviation:'shot-on-goal'}}),'shot');
 assert.equal(hockeyPosition({type:{text:'Period End'},coordinate:{x:0,y:0}},g),null);
 assert.equal(replay({id:'h2',text:'Goal event',type:{text:'Goal'},coordinate:{x:0,y:0}},g).title,'Reported goal event');
});
test('only explicit participant identities supply player callouts, never narrative names',()=>{
 assert.equal(replay({...football,text:'Famous Player runs 10 yards.'}).player,null);
 const participants=[{type:'passer',athlete:{id:'1',displayName:'Passer'}},{type:'receiver',athlete:{id:'2',displayName:'Receiver'}}];
 assert.equal(replay({...football,type:{text:'Pass Reception'},participants}).player.name,'Receiver');
 assert.equal(replay({...football,participants:[{type:'rusher',athlete:{displayName:'Missing ID'}}]}).player,null);
});
test('source chronology retains explicit sequence and wallclock only, not ID guesses or revision',()=>{
 let p=normalized({...football,id:'999999999999',sequenceNumber:'4000',wallclock:'2025-09-05T00:23:02Z',modified:'2025-09-05T00:25:02Z'}).liveDetails.plays[0];
 assert.equal(p.sourceSequence,4000);assert.equal(p.sourceTimestamp,Date.parse('2025-09-05T00:23:02Z'));assert.equal(p.revisionTimestamp,Date.parse('2025-09-05T00:25:02Z'));
 for(const value of [null,true,'',-1,1.2,'abc',Number.MAX_SAFE_INTEGER+1])assert.equal(normalized({...football,sequenceNumber:value}).liveDetails.plays[0].sourceSequence,null);
 p=normalized({...football,id:'40009999',wallclock:'yesterday',modified:'2025-09-05T00:25:02Z'}).liveDetails.plays[0];assert.equal(p.sourceTimestamp,null);assert.equal(p.sourceSequence,null);
});
test('pregame/UFC and unrecognized narratives cannot generate motion',()=>{
 assert.equal(replay(football,{...game,status:'scheduled'}).eligible,false);
 assert.equal(replay(football,{...game,league:'UFC'}).eligible,false);
 assert.equal(footballPlayType({text:'A runner rushes and scores a touchdown',type:'PLAY'}),'unknown');
});

test('recognized football types without endpoints allow callouts only',()=>{
 for(const type of ['Rush','Pass Reception','Sack','Incomplete Pass','Punt','Interception Return','Penalty']){
  const r=replay({...football,type:{text:type},start:null,end:null});
  assert.equal(r.eligible,true,type);assert.equal(r.state,'callout');assert.equal(r.canMove,false);assert.equal(r.start,null);assert.equal(r.end,null);assert.match(r.caption,/endpoints not supplied/);
 }
 const unknown=replay({...football,type:{text:'Unrecognized'},start:null,end:null});assert.equal(unknown.eligible,false);
});
test('goal callouts never promote a lone assister to scorer',()=>{
 const g={...game,league:'NHL'},p={id:'goal',text:'Goal',type:{text:'Goal'},participants:[{type:'assist',athlete:{id:'helper',displayName:'Assister'}}]};
 assert.equal(replay(p,g).player,null);
 assert.equal(replay({...p,participants:[{...p.participants[0],type:'scorer'}]},g).player.name,'Assister');
});
test('unknown hockey events cannot inherit geometry and stoppage locations do not animate',()=>{
 const g={...game,league:'NHL',liveDetails:{surface:{event:{x:20,y:10}},plays:[{id:'u',type:'Unrecognized',text:'Unknown event'}]}};
 const unknown=getPlayReplay(g);assert.equal(unknown.event,null);assert.equal(unknown.eligible,false);
 const stopped=replay({id:'s',type:{text:'Stoppage'},text:'Whistle',coordinate:{x:20,y:10}},g);assert.equal(stopped.eligible,false);assert.equal(stopped.canMove,false);assert.equal(stopped.state,'static');
});
