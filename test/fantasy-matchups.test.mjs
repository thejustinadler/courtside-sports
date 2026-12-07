import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {FantasyMatchupFeed,yahooFantasyMatchup,sleeperFantasyMatchup,sleeperProjectionInputs,decorateFantasyMatchups} from '../lib/feed.mjs';
import {createApp} from '../server.mjs';import {sanitizeConfig} from '../lib/model.mjs';
import {chooseFantasyMatchup,renderFantasyMatchup,pairFantasyStarters} from '../public/playlist-view.js';
const L='12345',Y='461.l.12',A=Y+'.t.1',B=Y+'.t.2';
const list=(key,rows)=>Object.fromEntries(rows.map((r,i)=>[i,{[key]:r}]));
const team=(key,name,points,projected)=>[[{team_key:key},{name}],{team_points:{week:13,total:points},team_projected_points:{week:13,total:projected}}];
const sr=[{roster_id:1,owner_id:'123'},{roster_id:2,owner_id:'456'}],su=[{user_id:'123',display_name:'alpha',metadata:{team_name:'Side A'}},{user_id:'456',username:'beta',display_name:'Side B'}];
const sc={sport:'nfl',season:'2026',league_id:L,name:'Example',roster_positions:['QB','WR','BN']};
const sm=[{roster_id:1,matchup_id:4,points:13,starters:['11','12'],starters_points:[13,0],players:['11','12','33']},{roster_id:2,matchup_id:4,points:18,custom_points:19,starters:['22','0'],starters_points:[18,0]}];
const pc={11:{full_name:'Player A',team:'BUF'},12:{full_name:'Player B',team:'NE'},22:{full_name:'Player C',team:'WAS'},33:{full_name:'Bench Player'}};
const yo={league_key:Y,season:'2026',current_week:13,name:'Yahoo Example'};
const yBoard={week:13,matchups:list('matchup',[{teams:list('team',[team(B,'Opponents',23,104),team(A,'My Team',18,109)])}])};
const yPlayer=(name,slot,pts)=>[[{name:{full:name}},{editorial_team_abbr:'BUF'}],{selected_position:[{week:'13'},{position:slot}],player_points:{week:'13',total:pts}}];
const yRoster={week:'13',players:list('player',[yPlayer('Player A','QB',18),yPlayer('Bench','BN',50)])};
const response=body=>new Response(JSON.stringify(body),{headers:{'content-type':'application/json'}});
async function fakeFetch(raw,init={}){
 const u=new URL(raw),p=u.pathname;
 if(u.host==='api.login.yahoo.com'){assert.match(init.headers.Authorization,/^Basic /);return response({access_token:'never-public-access',refresh_token:'never-public-refresh',expires_in:3600});}
 if(u.host==='fantasysports.yahooapis.com'){
  assert.match(init.headers.Authorization,/^Bearer /);let content;
  if(p.includes('/users;use_login=1/'))content={users:list('user',[{games:list('game',[{code:'nfl',season:'2026',teams:list('team',[team(A,'Gibbs',18,109),team(B,'Amon',23,104)])}])}])};
  else if(p.includes('/scoreboard'))content={league:[yo,{scoreboard:{week:13,0:{matchups:yBoard.matchups}}}]};
  else if(p.includes('/roster'))content={team:[[{team_key:p.includes(A)?A:B}],{roster:{week:'13',0:{players:yRoster.players}}}]};
  else if(p.includes('/team/'))content={team:[[{team_key:p.split('/').at(-1)}]]};
  else content={league:[yo]};
  return response({fantasy_content:content});
 }
 if(p.endsWith('/state/nfl'))return response({week:13,season:'2026',season_type:'regular'});
 if(p.endsWith('/rosters'))return response(sr);if(p.endsWith('/users'))return response(su);
 if(p.endsWith('/matchups/13'))return response(sm);if(p.endsWith('/players/nfl'))return response(pc);
 if(u.host==='api.sleeper.app'&&p.endsWith('/'+L))return response(sc);return response({});
}
const turn=()=>new Promise(r=>setImmediate(r));
test('adapters preserve slots and actual scores, Yahoo projection when supplied, and do not invent Sleeper projections',async()=>{
 const fromY=yahooFantasyMatchup(yo,yBoard,{[A]:yRoster,[B]:yRoster},A,13);
 assert.equal(fromY.sides[0].name,'My Team');assert.equal(fromY.sides[0].projection,109);assert.equal(fromY.sides[0].players.length,1);
 assert.equal(yahooFantasyMatchup(yo,{...yBoard,week:12},{[A]:yRoster,[B]:yRoster},A,13),null);
 const fromS=sleeperFantasyMatchup({league:sc,matchups:sm,rosters:sr,users:su,catalog:pc,rosterId:1,week:13});
 assert.equal(fromS.sides[1].points,19);assert.equal(fromS.sides[0].projection,null);assert.equal(fromS.sides[0].players[1].points,0);assert.equal(fromS.sides[0].players.length,2);assert.equal(fromS.sides[1].players[1].name,'Empty slot');
});
test('fetches documented providers and holds the whole new snapshot for the NFL delay',async()=>{
 let now=100000;const credentials={sleeper:{leagueId:L,rosterId:1},yahoo:{teamKey:A,refreshToken:'fake',clientId:'fake',clientSecret:'fake'}};
 const source=new FantasyMatchupFeed({credentials,fetcher:fakeFetch,now:()=>now});
 assert.ok(source.read({delaySeconds:10}).every(r=>r.status==='loading'));await turn();await turn();
 assert.ok(source.read({delaySeconds:10}).every(r=>r.status==='loading'));
 now+=10000;const data=source.read({delaySeconds:10});assert.deepEqual(data.map(r=>r.status),['ready','ready']);assert.equal(data[0].sides[1].projection,104);
 assert.ok(source.read({delaySeconds:20}).every(x=>x.status==='loading'));assert.doesNotMatch(JSON.stringify(data),/never-public|refreshToken|clientSecret/);
});
test('rotation alternates once per 30 seconds; missing sources do not replace a ready matchup',()=>{
 const format=(provider)=>({provider,status:'ready',week:13,season:2026,sides:[{name:'<img>',points:0,projection:null,players:[{slot:'QB',name:'Player',nfl:'BUF',points:0}]},{name:'Opponent',points:4,projection:8,players:[{slot:'RB',name:'B',points:4}]}]});
 const a=format('yahoo'),b=format('sleeper');const slate=[{league:'NFL',status:'inprogress',nflWeek:13,season:{year:2026,type:2},teams:[{code:'BUF'}]}];
 const all=decorateFantasyMatchups([a,b],slate);assert.equal(chooseFantasyMatchup(all,0).item.provider,'yahoo');assert.equal(chooseFantasyMatchup(all,30000).item.provider,'sleeper');
 assert.equal(chooseFantasyMatchup([a,{provider:'sleeper',status:'setup'}],30000).total,1);
 const html=renderFantasyMatchup(chooseFantasyMatchup(all,0),slate);assert.match(html,/class="fantasy-player live"/);assert.match(html,/0.00/);assert.doesNotMatch(html,/<img>/);assert.match(html,/Fantasy data provided by Yahoo Fantasy/);
 assert.doesNotMatch(renderFantasyMatchup(chooseFantasyMatchup(decorateFantasyMatchups([a],[{...slate[0],nflWeek:14}]),0),[]),/fantasy-player live/);
});
test('private controller adds, changes and removes both providers without exposing credentials',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'fantasy-api-')),server=await createApp({dataDir:dir,fetcher:fakeFetch,controllerAuth:'pin',pin:'example-test-code',fantasyEnabled:true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port+'/api/fantasy/connections';
 const req=(data,header={})=>fetch(url,{...(data?{method:'POST',body:JSON.stringify(data)}:{}),headers:{'Content-Type':'application/json','X-Admin-Pin':'example-test-code',...header}});
 const save=async data=>{const r=await req({action:'save',...data});assert.equal(r.status,200);return r.json();};
 try {
  assert.equal((await req(null,{'X-Admin-Pin':'wrong'})).status,401);
  assert.deepEqual(await (await req()).json(),{yahoo:null,sleeper:null});
  assert.equal((await req({provider:'sleeper',action:'remove'},{Origin:'https://untrusted.invalid'})).status,403);
  assert.equal((await req(null,{'x-forwarded-for':'127.0.0.1'})).status,403);
  const s=await save({provider:'sleeper',username:'alpha',league:'https://sleeper.com/leagues/'+L});assert.equal(s.sleeper.leagueId,L);
  const auth=await save({provider:'yahoo',clientId:'private-client',clientSecret:'private-secret',code:'one-time'});assert.equal(auth.yahoo.teamKey,'');assert.deepEqual(auth.yahoo.choices.map(t=>t.teamKey),[A,B]);
  const y=await save({provider:'yahoo',teamKey:A,clientId:'private-client',clientSecret:'private-secret',code:'one-time'});assert.deepEqual(y.yahoo,{teamKey:A,choices:[]});assert.doesNotMatch(JSON.stringify(y),/private|never-public/);
  assert.deepEqual((await save({provider:'yahoo',teamKey:B})).yahoo,{teamKey:B,choices:[]});
  assert.equal((await req({provider:'sleeper',action:'save',username:'nonexistent',league:L})).status,422);
  assert.equal((await (await req()).json()).sleeper.username,'alpha');
  const file=path.join(dir,'fantasy-connections.json');assert.equal((await stat(file)).mode&0o777,0o600);
  for(const p of ['yahoo','sleeper'])assert.equal((await req({provider:p,action:'remove'})).status,200);
  assert.deepEqual(JSON.parse(await readFile(file,'utf8')),{});assert.equal((await fetch(url.replace('/api/fantasy/connections','/fantasy-connections.json'))).status,404);
 } finally {await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
});
test('bottom panel defaults to the unchanged leaderboards',()=>{assert.equal(sanitizeConfig({}).bottomPanel,'leaderboards');assert.equal(sanitizeConfig({bottomPanel:'fantasy'}).bottomPanel,'fantasy');assert.throws(()=>sanitizeConfig({bottomPanel:'other'}));});

test('fantasy team marks prefer verified per-league art and only use approved CDNs',()=>{
 const users=[{...su[0],avatar:'f'.repeat(32),metadata:{...su[0].metadata,avatar:'https://sleepercdn.com/uploads/custom-logo.png'}},{...su[1],avatar:'e'.repeat(32),metadata:{avatar:'https://unrelated.test/pixel.png'}}];
 const s=sleeperFantasyMatchup({league:sc,matchups:sm,rosters:sr,users,catalog:pc,rosterId:1,week:13});
 assert.equal(s.sides[0].logo,'https://sleepercdn.com/uploads/custom-logo.png');
 assert.equal(s.sides[1].logo,'https://sleepercdn.com/avatars/thumbs/'+'e'.repeat(32));
 const yahoo=(key,name,url)=>[...team(key,name,18,109),{team_logos:[{team_logo:{url}}]}];
 const board={week:13,matchups:list('matchup',[{teams:list('team',[yahoo(B,'Opponent','https://s.yimg.com.unrelated.test/a.png'),yahoo(A,'Us','https://s.yimg.com/cv/apiv2/default/nfl/nfl_1.png')])}])};
 const y=yahooFantasyMatchup(yo,board,{[A]:yRoster,[B]:yRoster},A,13);
 assert.match(y.sides[0].logo,/^https:\/\/s\.yimg\.com\//);assert.equal(y.sides[1].logo,null);
 const extensionless='https://sleepercdn.com/uploads/'+'0'.repeat(32);
 users[0].metadata.avatar=extensionless;
 assert.equal(sleeperFantasyMatchup({league:sc,matchups:sm,rosters:sr,users,catalog:pc,rosterId:1,week:13}).sides[0].logo,extensionless);
 const html=renderFantasyMatchup({item:{...s,sides:[s.sides[0],{...s.sides[1],logo:'https://unrelated.test/pixel.png'}]},total:1},[]);
 assert.match(html,/class="fantasy-logo".*sleepercdn\.com/);assert.doesNotMatch(html,/unrelated|undefined/);
});
test('starter grid aligns shared positions even when the opponent uses a different order',()=>{
 const player=(slot,name)=>({slot,name});
 const pair=pairFantasyStarters([{players:[player('QB','A'),player('RB','B'),player('RB','C')]},{players:[player('RB','E'),player('RB','F'),player('QB','D'),player('TE','G')]}]);
 assert.deepEqual(pair.map(x=>x.map(p=>p?.name)),[['A','D'],['B','E'],['C','F'],[undefined,'G']]);
});

test('computed Sleeper totals combine finished points and league-scored starter projections only once',()=>{
 const teams='BUF KC NE WAS ARI ATL BAL CAR CHI CIN CLE DAL DEN DET GB HOU JAC LAC LAR LV MIA MIN NO NYG PHI PIT SEA SF TB TEN'.split(' ');
 const rows=Array.from({length:15},(_,i)=>({week:13,status:i?'pre_game':'complete',date:i?'2026-12-06':'2026-12-03',home:teams[i*2],away:teams[i*2+1],game_id:String(100+i)}));
 const row=(id,team,game,stats,injury_status)=>({week:13,season:2026,season_type:'regular',team,game_id:game,player_id:id,stats,player:{injury_status}});
 const projections=[row('11','BUF','100',{rec:8}),row('12','NE','101',{rec:3.05,rec_yd:75}),row('22','WAS','101',{rec:1,rec_yd:30})];
 const calc=(schedule=rows,p=projections)=>sleeperProjectionInputs(p,schedule,{rec:1,rec_yd:.1},2026,13,Date.parse('2026-12-04T20:00:00Z'));
 const make=inputs=>sleeperFantasyMatchup({league:sc,matchups:[sm[0],{...sm[1],custom_points:null}],rosters:sr,users:su,catalog:pc,rosterId:1,week:13,projectionInputs:inputs});
 const fit=make(calc());assert.equal(fit.sides[0].points,13);assert.equal(fit.sides[0].projection.toFixed(2),'23.55');
 assert.equal(fit.sides[0].players[0].gameStatus,'final');assert.equal(fit.sides[1].players[1].projection,undefined);
 const live=make(calc([rows[0],{...rows[1],status:'in_progress'},...rows.slice(2)]));
 assert.equal(live.sides[0].projection,null);assert.equal(live.sides[0].projectionStatus,'live');
 const missing=make(calc(rows,projections.map(x=>x.player_id==='12'?{...x,stats:{adp_dd_ppr:50}}:x)));
 assert.equal(missing.sides[0].projection,null);assert.equal(missing.sides[0].points,13);
 const bye=make(calc(rows,projections.map(x=>x.player_id==='22'?{...x,team:'IND',game_id:null,stats:{adp_dd_ppr:50}}:x)));
 assert.equal(bye.sides[1].players[0].gameStatus,'bye');
 const inactive=make(calc(rows,projections.map(x=>x.player_id==='12'?{...x,stats:{adp_dd_ppr:50},player:{injury_status:'Out'}}:x)));
 assert.equal(inactive.sides[0].projection,13);
 const [overlap]=decorateFantasyMatchups([fit],[{league:'NFL',nflWeek:13,season:{year:2026,type:2},status:'inprogress',teams:[{code:'NE'}]}]);assert.equal(overlap.sides[0].projection,null);
});

test('scoreboard separates estimates, displays the exact current lead, and quiets unplayed zeroes',()=>{
 const side=(name,points,projection,players)=>({name,points,projection,players});
 const player=(slot,name,points,gameStatus,startsAt)=>({slot,name,points,gameStatus,startsAt});
 const item={provider:'sleeper',status:'ready',week:13,sides:[
  side('Amon-Raw',6.4,121.96,[player('QB','Pregame',0,'scheduled','2026-12-06T18:00:00Z'),player('RB','Bye Week',0,'bye')]),
  side('Opponent',7,98.55,[player('QB','Legit zero',0,'final'),player('RB','Ongoing',0,'inprogress')])
 ]};
 const html=renderFantasyMatchup({item,index:0,total:2},[],{timeZone:'America/Toronto'});
 assert.match(html,/Opponent \+0\.60/);
 assert.match(html,/121\.96<\/strong><span>Projected finish · Estimate<\/span><strong>98\.55/);
 assert.match(html,/Pregame<\/b><\/span><span class="fantasy-player-values"><span[^>]+>Sun 1:00 PM<\/span><\/span>/);
 assert.match(html,/Bye Week<\/b><\/span><span class="fantasy-player-values"><span[^>]+>Bye<\/span><\/span>/);
 assert.match(html,/Legit zero[^]*?Final<\/span><strong>0\.00<\/strong>/);
 assert.match(html,/Ongoing[^]*?Live<\/span><strong>0\.00<\/strong>/);
 assert.doesNotMatch(html,/<header|<footer|Week 13|1 of 2|Starters only|Partial source coverage|Last reported scores/);
 assert.match(renderFantasyMatchup({item:{...item,status:'stale'}},[]),/showing cached scores/);
 item.sides.forEach(s=>{s.projection=null;s.projectionStatus='live';});
 assert.match(renderFantasyMatchup({item},[]),/fantasy-projection-muted"><span>Estimate paused during live games/);
 item.sides.forEach(s=>{s.projection=null;s.projectionStatus='final';});
 assert.match(renderFantasyMatchup({item},[]),/Final score<\/small><b>Opponent \+0\.60/);
});
