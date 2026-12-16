import test from 'node:test';
import assert from 'node:assert/strict';
import {isBasketball,basketballLive,basketballPeriod,basketballPlayKind,basketballPreview,basketballCourtPlan,renderBasketballCourt} from '../lib/basketball.mjs';
import {scoreboardRequests} from '../lib/espn.mjs';
import {standbyArenaTheme} from '../lib/standby.mjs';
import {normalizePreviewVenue,previewBackground} from '../lib/preview-background.mjs';
import {verifiedTeamFinal,renderTeamFinal} from '../lib/team-final.mjs';
import {sanitizeConfig} from '../lib/model.mjs';
const startsAt='2026-11-29T20:00:00Z';
const teams=[{id:'17',name:'One',code:'ONE',color:'#225588',score:88},{id:'2',name:'Two',code:'TWO',color:'#116633',score:86}];
const game={id:'espn-NBA-456',competitionId:'456',eventId:'456',status:'inprogress',league:'NBA',teams,startsAt};
const raw=()=>({header:{id:'456',season:{year:2027,type:2},league:{abbreviation:'NBA'},competitions:[{id:'456',status:{type:{state:'in'}},competitors:[{team:{id:'2'}},{team:{id:'17'}}]}]},boxscore:{teams:[{team:{id:'2'},statistics:[{name:'fieldGoalPct',displayValue:'42.8'}]},{team:{id:'17'},statistics:[{name:'fieldGoalPct',displayValue:'45.1'}]}],players:[{team:{id:'17'},statistics:[{athletes:[{athlete:{id:'678',displayName:'Player Example',jersey:'1',headshot:{href:'https://a.espncdn.com/i/headshots/nba/players/full/678.png'}}}]}]}]},plays:[{id:'89',sequenceNumber:'89',type:{text:'Jump Shot'},text:'Player Example makes three point jumper',clock:{displayValue:'0:00.0'},period:{number:4},scoreValue:3,shootingPlay:true,scoringPlay:true,pointsAttempted:3,team:{id:'17'},participants:[{athlete:{id:'678'}}]},{id:'12',sequenceNumber:'12',type:{text:'Rebound'},text:'Team rebound'}]});
test('NBA quarters, college halves and multiple overtimes use distinct labels and exclude women’s leagues',()=>{
 assert.deepEqual([1,4,5,6].map(n=>basketballPeriod('NBA',n)),['Q1','Q4','OT','2OT']);
 assert.deepEqual([1,2,3,4].map(n=>basketballPeriod('NCAAB',n)),['H1','H2','OT','2OT']);
 assert.ok(!isBasketball('NCAAW')); assert.throws(()=>sanitizeConfig({leagues:['WNBA']}));
 const paths=scoreboardRequests('NCAAB',{startDate:'2026-11-29',endDate:'2026-11-29',days:['2026-11-29']});
 assert.ok(paths.every(x=>x.url.includes('/basketball/mens-college-basketball/scoreboard')&&x.url.endsWith('&groups=50')));
 assert.ok(sanitizeConfig({leagues:['NBA','NCAAB'],nbaDelaySeconds:7}).nbaDelaySeconds===7);
});
test('verified NBA summary binds teams and newest play to the actual participant; mismatched college identity is refused',()=>{
 const d=basketballLive(raw(),game);assert.deepEqual(d.stats[0].values,['45.1%','42.8%']);assert.equal(d.plays[0].id,'89');assert.equal(d.plays[0].player.name,'Player Example');assert.equal(d.plays[0].player.jersey,'1');assert.equal(d.plays[0].basketball.kind,'make');
 assert.deepEqual(basketballLive(raw(),{...game,league:'NCAAB'}).plays,[]);
 const stale=raw();stale.header.competitions[0].status.type.state='pre';assert.deepEqual(basketballLive(stale,game).stats,[]);
});
test('play outcomes are distinct and missing or corrected plays do not invent a scoring result',()=>{
 for(const [call,shootingPlay,scoringPlay,scoreValue,kind] of [['dunks',true,true,2,'dunk'],['misses',true,false,0,'miss'],['blocks the shot',true,false,0,'block'],['makes free throw',true,true,1,'free-make'],['misses free throw',true,false,0,'free-miss'],['rebound',false,false,0,'rebound'],['steal',false,false,0,'steal'],['turnover',false,false,0,'turnover'],['jump ball',false,false,0,'tip'],['timeout',false,false,0,'whistle'],['overturned jumper',true,true,3,null]]){
  assert.equal(basketballPlayKind({text:call,shootingPlay,scoringPlay,scoreValue}),kind);
 }
});
test('court mirrors trajectories, supports a single replay and remains populated while waiting',()=>{
 const d=basketballLive(raw(),game),g={...game,...d};
 const active=renderBasketballCourt(g,{animate:true});
 assert.match(active,/data-court-play="make"/);assert.match(active,/repeatCount="2"/);assert.match(active,/Illustrative/);
 assert.match(renderBasketballCourt({...g,teams:[...teams].reverse()},{animate:true}),/L467\.568 152/);
 assert.match(active,/L72\.432(?:0+\d+)? 152/);
 assert.doesNotMatch(renderBasketballCourt({...g,statsStale:true},{animate:true}),/court-ball-trail|repeatCount="2"/);
 const standby=renderBasketballCourt({league:'NBA',teams:[]},{standby:true});assert.match(standby,/repeatCount="indefinite"/);
 assert.equal(standbyArenaTheme('match',0,'NCAAB'),'court');assert.equal(standbyArenaTheme('hockey',0,'NBA'),'ice');
});
test('pregame only compares matching team figures for the event season',()=>{
 const d=raw();d.header.competitions[0].status.type.state='pre';const season={year:2027,type:2},g={...game,status:'scheduled',season};
 d.leaders=g.teams.map(t=>({team:{id:t.id},leaders:[{name:'pointsPerGame',leaders:[{displayValue:'20.1',athlete:{id:t.id+'78',displayName:t.name+' player'}}]}]}));
 assert.equal(basketballPreview(d,g,season,{}).playerPages[0].players.length,2);assert.equal(basketballPreview(d,g,{...season,year:2026},{}).playerPages.length,0);
});
test('exact venue and floor configuration matter; cross-sport matches get a team gradient',()=>{
 const now=Date.parse(startsAt)-3600000,stamp=new Date(now).toISOString(),v={id:'1824',fullName:'TD Garden',address:{city:'Boston',state:'MA'}};
 const g={...game,status:'scheduled',venue:v.fullName,scoreboardFetchedAt:stamp,venueIdentity:normalizePreviewVenue({venue:v},{},{gameId:game.id,fetchedAt:stamp})};
 assert.match(previewBackground(g,{now}).url,/td-garden-hardwood/);assert.match(previewBackground({...g,league:'NHL'},{now}).url,/td-garden-2008/);
 assert.equal(previewBackground({...g,venue:'Unknown'},{now}).url,null);
});
test('basketball victory requires a unique explicit winner and coherent final score',()=>{
 const g={...game,status:'final',completionConfirmed:true,teams:[{...teams[0],winner:true},teams[1]]};
 assert.equal(verifiedTeamFinal(g).id,'17');assert.match(renderTeamFinal({kind:'win',teamId:'17'},g),/VICTORY/);assert.equal(verifiedTeamFinal({...g,completionConfirmed:false}),null);
});
test('winning buzzer is only labeled with a zero-clock lead-changing final shot',async()=>{
 const {verifiedBasketballBuzzer}=await import('../lib/basketball.mjs');
 const r=raw();Object.assign(r.plays[0],{awayScore:88,homeScore:86});
 r.header.competitions[0].status.type.state='post';
 const g={...game,status:'final',completionConfirmed:true,period:'Q4',teams:[{...teams[0],winner:true},teams[1]]};
 g.liveDetails=basketballLive(r,g).liveDetails;
 assert.equal(verifiedBasketballBuzzer(g,g.teams[0]).id,'89');
 assert.match(renderTeamFinal({kind:'win',teamId:'17'},g),/BUZZER BEATER/);
 g.liveDetails.plays[0].basketball.clock='0:00.5';
 assert.equal(verifiedBasketballBuzzer(g,g.teams[0]),null);
 assert.match(renderTeamFinal({kind:'win',teamId:'17'},g),/VICTORY/);
});

test('basketball Game Center keeps a single latest-play panel and wide court only on TV',async()=>{
 const {renderLivePanel,featuredGameClock,featuredGameDetail}=await import('../lib/live-view.mjs');
 for(const league of ['NBA','NCAAB']){
  const input={...game,...basketballLive(raw(),game),league};
  const html=renderLivePanel(input,{tvProfile:true});
  assert.match(html,/court-surface-tv/);assert.match(html,/preserveAspectRatio="xMidYMid meet"/);
  assert.equal((html.match(/class="latest-play-banner/g)||[]).length,1);
  assert.doesNotMatch(html,/Earlier Play|basketball-prior/i);
  assert.doesNotMatch(renderLivePanel(input),/court-surface-tv/);
 }
 const g={...game,clock:null,detail:'22.4 - 3rd Quarter',period:'Q3'};
 assert.equal(featuredGameClock(g),'22.4');assert.equal(featuredGameDetail(g),'');
 assert.equal(featuredGameDetail({...g,detail:'End of 3rd Quarter'}),'End of 3rd Quarter');
 assert.equal(featuredGameClock({...g,period:'Q4'}),'');
 assert.equal(featuredGameClock({...g,league:'NCAAB',period:'H2',detail:'5.7 - 2nd Half'}),'5.7');
 const r=raw();r.plays[0].clock.displayValue='22.4';assert.equal(basketballLive(r,game).plays[0].time,'Q4 · 22.4');
});
test('basketball shooting fractions compare conversion rates and support neutral tracks',async()=>{
 const {statShares,renderStatComparison}=await import('../lib/stat-comparison.mjs');
 assert.ok(Math.abs(statShares('Three-pointers',['6/22','12/35'])[0]-44.3)<.2);
 assert.match(renderStatComparison({label:'Three-pointers',values:['0/0','0/0']},teams,{neutralTrack:true}),/data-neutral-track="no-rate"/);
});

test('basketball illustrates distinct outcomes and repeats only verified big plays',()=>{
 const base=basketballLive(raw(),game).liveDetails.plays[0],g={...game};
 const result={make:'through-net',miss:'rim-out',dunk:'dunk-through','free-make':'free-throw-through','free-miss':'rim-out',block:'deflected',rebound:'two-hand-catch',steal:'steal-and-go',turnover:'loose-ball',tip:'tip',whistle:'whistle'};
 for(const league of ['NBA','NCAAB'])for(const kind of Object.keys(result)){
  const p={...base,basketball:{kind,points:kind==='make'?3:null}};
  const v={...g,league,liveDetails:{plays:[p]}}, plan=basketballCourtPlan(v),html=renderBasketballCourt(v,{animate:true,tvProfile:true});
  assert.ok(plan,kind);assert.ok(html.includes('data-court-result="'+result[kind]+'"'),kind);assert.match(html,/court-settled/);
  assert.match(html,new RegExp('data-court-loops="'+(['make','dunk','block','steal'].includes(kind)?2:1)+'"'));
  assert.doesNotMatch(renderBasketballCourt(v),/class="court-story"/);
  assert.doesNotMatch(renderBasketballCourt({...v,displayFrozen:true},{animate:true}),/class="court-story"/);
  if(kind==='turnover'){
    p.text='Out of bounds turnover';
    assert.match(renderBasketballCourt(v,{animate:true}),/data-court-result="out-of-bounds"/);
  }
 }
 const blocked={...base,basketball:{kind:'block'},teamId:'2',player:{...base.player,teamId:'17'}};
 assert.equal(basketballCourtPlan({...g,liveDetails:{plays:[blocked]}}).side,0);
 assert.equal(basketballCourtPlan({...g,liveDetails:{plays:[{...blocked,player:null,teamId:'99'}]}}),null);
});

test('venue team marks use confirmed home identity, and college lanes use separate geometry',()=>{
 const home={...game.teams[1],homeAway:'home',logo:'https://a.espncdn.com/i/teamlogos/nba/500/bos.png',headerName:{teamId:game.teams[1].id,league:'NBA',fullName:game.teams[1].name,nickname:'Celtics'}};
 const input={...game,teams:[game.teams[0],home]};
 const nba=renderBasketballCourt(input,{tvProfile:true}),college=renderBasketballCourt({...input,league:'NCAAB'},{tvProfile:true});
 assert.match(nba,/data-court-template="nba"/);assert.match(college,/data-court-template="ncaab"/);
 assert.match(nba,/class="court-home-logo"/);assert.match(nba,/>CELTICS<\/text>/);assert.doesNotMatch(renderBasketballCourt(game),/class="court-home-logo"/);
 assert.equal((nba.match(/class="court-hoop"/g)||[]).length,2);
 assert.doesNotMatch(renderBasketballCourt({...input,teams:[game.teams[0],{...home,logo:'https://example.com/logo.svg'}]}),/example.com/);
});

test('both pixel hoop supports are centered behind their baselines',()=>{
 const html=renderBasketballCourt(game,{tvProfile:true});
 const mounts=[...html.matchAll(/data-court-rim-x="([0-9.]+)" data-court-rim-y="([0-9.]+)" data-court-ground-x="([0-9.]+)" data-court-foot-x="([0-9.]+)" data-court-foot-y="([0-9.]+)"/g)].map(m=>m.slice(1).map(Number));
 assert.equal(mounts.length,2);
 assert.equal(mounts[0][4],157);assert.equal(mounts[1][4],157);
 assert.ok(mounts[0][3]<mounts[0][2]&&mounts[0][2]<mounts[0][0]);
 assert.ok(mounts[1][0]<mounts[1][2]&&mounts[1][2]<mounts[1][3]);
 assert.ok(Math.abs(mounts[0][0]+mounts[1][0]-756)<.01);
});
