import test from 'node:test';
import assert from 'node:assert/strict';
import {surfacePlay,surfaceRotationLoop} from '../lib/surface-retro.mjs';
import {SurfacePlayPlayer,HOCKEY_REPLAY_BREATH_MS} from '../public/surface-retro.js';
import {takeoverFixture} from './fixtures/scoring-takeover.mjs';
import {normalizeLiveDetails} from '../lib/live-data.mjs';
const run='surface-retro-running',hold='surface-retro-holding',replay='surface-retro-instant-replay';
function game(seq=1,type='Rush',text='Fictional play.',league='NFL'){
 const {game:g}=takeoverFixture(league);
 const event={id:'p'+seq,sequenceNumber:seq,type:{id:type==='Punt'?'52':'1',text:type,...(type==='Punt'?{abbreviation:'PUNT'}:{})},text,
   start:{team:{id:'1'},yardsToEndzone:63},end:{team:{id:type==='Punt'?'2':'1'},yardsToEndzone:58},statYardage:5};
 const header={id:g.eventId,competitions:[{id:g.competitionId,date:g.startsAt,competitors:g.teams.map(t=>({id:t.id}))}]};
 g.liveDetails=normalizeLiveDetails({header,plays:[event]},g);
 g.plays=g.liveDetails.plays;
 return g;
}
function harness(){
 let time=0,next=0,current,opt={},node,field;
 const newField=()=>({append(n){n.parentNode=this;}});
 const timers=new Map();
 const makeNode=p=>{const classes=new Set();return p?{classes,parentNode:field,dataset:{surfaceRetro:p.key,surfaceRetroSignature:p.signature},
  classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)},style:{setProperty(){}},
  getBoundingClientRect(){assert(!classes.has(run));return {};},
  setAttribute(){this.retained=true;},hasAttribute(){return this.retained;},remove(){this.parentNode=null;}}:null;};
 const player=new SurfacePlayPlayer({now:()=>time,wake:()=>sync(),schedule:(fn,ms)=>{timers.set(++next,{fn,at:time+ms});return next;},unschedule:id=>timers.delete(id)});
 const root={querySelector:s=>s==='.football-field-plane'?field:node};
 function sync(g=current,o=opt,newNode=false){
  current=g;opt=o;
  const p=surfacePlay(g);
  if(newNode||!node||node.dataset.surfaceRetro!==p?.key||node.dataset.surfaceRetroSignature!==p?.signature){field=newField();node=makeNode(p);}
  player.sync(root,g,{fresh:true,...o});return player.node??node;
 }
 function tick(ms){const end=time+ms;while(timers.size){const [id,t]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(t.at>end)break;time=t.at;timers.delete(id);t.fn();}time=end;return player.node??node;}
 return {sync,tick,player,timers};
}
for(const league of ['NFL','NCAAF']){
 for(const [type,description] of [['Rush','Fictional run.'],['Sack','Fictional sack.'],['Pass Reception','Fictional completion.'],['Pass Incompletion','Fictional incompletion.'],['Punt','Fictional punter punts 36 yards to the 25. Return 13 yards to the 38.'],['Punt','Fictional punt.']]){
 test(league+' '+description+' repeats without an idle animation',()=>{
  const h=harness(),g=game(1,type,description,league),art=h.sync(g),beat=surfacePlay(g).duration+HOCKEY_REPLAY_BREATH_MS;
  assert.deepEqual([...art.classes],[run]);
  for(let i=0;i<4;i++)assert.equal(h.tick(beat).classes.has(replay),true);
 });
 }
 test(league+' text-only reports and officials keep the last player animation until a new one starts',()=>{
  const h=harness(),art=h.sync(game(1,'Rush','Run.',league));
  assert.equal(h.sync(game(2,'Unknown','Stats correction.',league)),art);
  assert.equal(h.sync(game(3,'Official Timeout','Official Timeout at 4:11.',league)),art);
  assert(h.tick(9000).classes.has(replay));assert(art.retained);
  const newer=h.sync(game(4,'Sack','Fictional sack.',league));
  assert(!art.classes.size);assert(!art.parentNode);assert.deepEqual([...newer.classes],[run]);
 });
 test(league+' never loops a scoring play or through breaks, stale feeds or corrections',()=>{
  for(const flags of [{fresh:false},{blocked:true},{visible:false},{reducedMotion:true},{enabled:false}]){
   const h=harness(),g=game(1,'Rush','Run.',league);h.sync(g);
   h.sync(g,flags);assert.equal(h.timers.size,0);assert(!h.tick(9000).classes.size);
  }
  const h=harness(),g=game(1,'Rush','Run.',league);h.sync(g);
  const corrected=structuredClone(g);corrected.plays[0].revision='changed';
  assert(!h.sync(corrected).classes.size);assert.equal(h.timers.size,0);
  assert(!h.sync(corrected).classes.size);
  const fieldGoal=game(2,'Field Goal Good','Fictional field goal good.',league);
  h.sync(fieldGoal);assert.equal(h.timers.size,0);
  h.sync({...g,scheduleStatus:'STATUS_HALFTIME'});assert.equal(h.timers.size,0);
 });
}

test('rotation resumes only a same-game, ordered player scene behind a timeout',()=>{
 const g=game(1,'Rush','Fictional rush.');
 g.period='Q1';
 const older={...g.plays[0],time:'Q1 · 5:10',sourceSequence:1};
 const timeout={id:'p2',type:'Official Timeout',text:'Official Timeout at 4:11.',time:'Q1 · 4:11',sourceSequence:2};
 function set(plays){g.plays=g.liveDetails.plays=plays;}
 set([timeout,older]);
 const plan=surfaceRotationLoop(g);
 assert.equal(plan?.playId,older.id);
 assert.equal(new SurfacePlayPlayer().resumePlan(g)?.key,plan.key);
 const next={...g,id:'other-fixture-game'};
 assert.notEqual(surfaceRotationLoop(next)?.key,plan.key);
 set([timeout,{...older,time:'Q2 · 5:10'}]);
 assert.equal(surfaceRotationLoop(g),null);
 set([timeout,{...older,sourceSequence:3}]);
 assert.equal(surfaceRotationLoop(g),null);
 set([timeout,older]);
 assert.equal(surfaceRotationLoop({...g,statsStale:true}),null);
});
