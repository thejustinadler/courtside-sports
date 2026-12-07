import {confirmedFootballReturnScore,confirmedUntypedFootballFinish} from './football-score-beats.mjs';
import {isShootoutSource,normalizeHockeyAttempt} from './hockey-attempt-evidence.mjs';
import {confirmedFootballTry,confirmedAttachedExtraPoint,vetoMislabelledFumble} from './football-try-evidence.mjs';
import {normalizeFootballKickOutcome} from './football-retro.mjs';
import {normalizeSurfaceOutcome,normalizeSurfaceStoppage} from './surface-outcomes.mjs';
import {normalizeShotContext} from './rink-geometry.mjs';
import {normalizeNhlGoalLedger} from './hat-trick.mjs';
import {safeHeadshot} from './images.mjs';
import {hockeyPlayType,footballPlayType} from './play-replay.mjs';
const list=v=>Array.isArray(v)?v:[];
const text=v=>typeof v==='string'?v:'';
const id=v=>typeof v==='string'||typeof v==='number'?String(v):null;
const number=v=>(typeof v==='number'||typeof v==='string'&&v.trim()!==''&&/^-?\d+(?:\.\d+)?$/.test(v.trim()))&&Number.isFinite(Number(v))?Number(v):null;
const teamId=(value,game)=>list(game?.teams).some(t=>t.id===id(value))?id(value):null;
// Only explicit ISO timestamps are chronology evidence; IDs are opaque.
function sourceTimestamp(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&Number.isFinite(Date.parse(value))?Date.parse(value):null;}
function winner(game){const winners=game.teams.filter(t=>t.winner===true);return game.status==='final'&&winners.length===1?winners[0].id:null;}
export function emptyLiveDetails(game,note='Live details are not supplied yet.') {
  return {...(['NFL','NCAAF'].includes(game.league)?{fieldState:{gameId:String(game.id||''),spot:null,down:null,distance:null,phase:game.status==='inprogress'?'unknown':'break',label:'Ball position not supplied',sourcePlayId:null}}:{}),surface:{kind:game.league==='UFC'?'octagon':game.league==='NHL'?'rink':['NBA','NCAAB'].includes(game.league)?'court':'football',available:false,start:null,end:null,event:null,note},players:[],plays:[],situation:{text:'',down:null,distance:null,possessionTeamId:null,gain:null,drive:null},latestPlayId:null,latestScoringPlayId:null,winnerTeamId:winner(game)};
}
// Diagram orientation is fixed, not the stadium's changing direction of play.
// Team 0 defends x=0; team 1 defends x=100. ESPN yardsToEndzone is relative
// to endpoint possession. Never interpret ambiguous absoluteYardline/yardLine.
export function footballPosition(endpoint,game){
  const owner=teamId(endpoint?.team?.id,game),yards=number(endpoint?.yardsToEndzone);
  if(!owner||yards===null||yards<0||yards>100)return null;
  return {x:owner===game.teams[0].id?100-yards:yards,teamId:owner,label:text(endpoint.possessionText)||`${yards} yards to end zone`};
}
// Scoreboard situation is one atomic source snapshot. Ambiguous yardLine is
// never used; explicit field-side text or yardsToEndzone establishes position.
export function normalizeFootballSituation(s,teams,{gameId,competitionId,fetchedAt,period}={}){
  if(!s||!id(s.lastPlay?.id))return null;
  const owner=teamId(s.possession?.id??s.possession,{teams});if(!owner)return null;
  const label=text(s.possessionText).trim(),match=/^([A-Z0-9&]{1,8})\s+(\d{1,2})$/i.exec(label);
  const side=match&&teams.find(t=>String(t.code||'').toUpperCase()===match[1].toUpperCase());
  const textYards=label==='50'?50:side&&Number(match[2])<=50?(side.id===owner?100-Number(match[2]):Number(match[2])):null;
  const supplied=number(s.yardsToEndzone);
  if(supplied!==null&&textYards!==null&&supplied!==textYards)return null;
  const yards=supplied??textYards;if(yards===null||yards<=0||yards>=100)return null;
  const spot=footballPosition({team:{id:owner},yardsToEndzone:yards,possessionText:label},{teams});
  const down=number(s.down),distance=number(s.distance);
  return {gameId,competitionId,fetchedAt,period:number(period),sourcePlayId:id(s.lastPlay.id),spot,down:Number.isInteger(down)&&down>=1&&down<=4?down:null,distance:distance!==null&&distance>=0&&distance<=100?distance:null};
}
// Persistent football state is an atomic latest reported endpoint, not replay
// geometry. Never pair a previous play's START with a later down/possession.
export function footballFieldState(latest,game,competition,{now=Date.now()}={}){
  const state={gameId:String(game.id||''),spot:null,down:null,distance:null,phase:'unknown',label:'Ball position not supplied',sourcePlayId:id(latest?.id)};
  if(competition?.id&&game.competitionId&&String(competition.id)!==String(game.competitionId))return state;
  const status=[game.statusLabel,game.detail,competition?.status?.type?.name,competition?.status?.type?.description].filter(Boolean).join(' ').replaceAll('_',' ');
  const type=text(latest?.type?.text),narrative=text(latest?.text);
  if(game.status!=='inprogress'||competition?.status?.type?.state==='post'||/halftime|half time|end of (?:quarter|period|half|game|[1-4](?:st|nd|rd|th))|end period|intermission|delayed|suspended/i.test(status+' '+type))return {...state,phase:'break',label:'Field paused'};
  const currentPeriod=number(/^Q(\d+)$/.exec(game.period||'')?.[1]),playPeriod=number(latest?.period?.number);
  if(currentPeriod!==null&&playPeriod!==null&&currentPeriod!==playPeriod)return state;
  if(latest?.scoringPlay===true||/touchdown|safety|field goal good|extra point good/i.test(type))return {...state,phase:'special-teams',label:'After score · awaiting next reported spot'};
  const acceptedPenalty=latest?.isPenalty===true&&latest?.penalty?.status?.slug==='accepted'&&latest?.isTurnover!==true&&!/nullified|overturned|reversed/i.test(narrative);
  if(/\b(no[ -]play|nullified|overturned|play (?:was )?reversed)\b/i.test(narrative)&&!acceptedPenalty)return state;
  const category=footballPlayType(latest);
  if(category==='no-play'&&!acceptedPenalty&&!/^two[ -]minute warning$/i.test(type))return {...state,phase:'break',label:'Field paused'};
  let spot=footballPosition(latest?.end,game),down=number(latest?.end?.down),distance=number(latest?.end?.distance);
  if(spot&&(spot.x===0||spot.x===100))spot=null;
  const candidate=game.footballSituation,age=now-Date.parse(candidate?.fetchedAt||'');
  const usable=candidate&&candidate.gameId===game.id&&candidate.competitionId===game.competitionId&&!game.scoreboardStale&&candidate.fetchedAt===game.scoreboardFetchedAt&&Number.isFinite(age)&&age>=0&&age<90000&&Number.isInteger(candidate.period)&&candidate.period>0&&Number.isInteger(playPeriod)&&playPeriod>0&&Number.isInteger(currentPeriod)&&currentPeriod>0&&candidate.period===playPeriod&&candidate.period===currentPeriod;
  if(usable){
    // An asynchronously newer board cannot lend its down/spot to an old play.
    if(candidate.sourcePlayId!==id(latest?.id))return state;
    if(spot&&(spot.x!==candidate.spot.x||spot.teamId!==candidate.spot.teamId)||Number.isInteger(down)&&down>=1&&down<=4&&candidate.down!==null&&down!==candidate.down||Number.isInteger(down)&&down>=1&&down<=4&&distance!==null&&distance>=0&&candidate.distance!==null&&distance!==candidate.distance)return state;
    if(!spot||!Number.isInteger(down)||down<1||down>4||distance===null){spot=candidate.spot;down=candidate.down;distance=candidate.distance;}
  }
  const special=category==='kick';
  if(!spot)return {...state,phase:special?'special-teams':'unknown',label:special?'Special teams · spot not supplied':state.label};
  // A reported touchdown endpoint is not the next scrimmage location.
  if(spot.x===0||spot.x===100)return {...state,phase:special?'special-teams':'unknown'};
  const validDown=Number.isInteger(down)&&down>=1&&down<=4;
  const validDistance=distance!==null&&distance>=0&&distance<=100;
  return {...state,spot,down:!special&&validDown?down:null,distance:!special&&validDown&&validDistance?distance:null,phase:special?'special-teams':validDown?'scrimmage':'unknown',label:special?'Special teams · reported result':'Reported ball position'};
}
// ESPN NHL coordinates use rink feet around center ice. Preserve their source
// orientation: negative x is left, positive y is up. Do not flip by team/period
// or connect events: rink ends switch, and event points are not puck tracking.
export function hockeyPosition(play,game){
  const c=play?.coordinate,x=number(c?.x),y=number(c?.y);
  const kind=text(play?.type?.abbreviation),type=text(play?.type?.text);
  const located=hockeyPlayType(play)!=='unknown'&&!/^(period|game)[ -]/i.test(kind||type);
  if(!located||x===null||y===null||Math.abs(x)>100||Math.abs(y)>42.5)return null;
  return {x,y,teamId:teamId(play.team?.id,game),type:type||kind,playId:id(play.id)};
}
// Source score milestones are needed to match asynchronous scoreboard/play
// updates. Array order and narrative text cannot establish the scoring side.
function scoreMilestone(play,scoring,owner,game,competition){
  if(!owner)return null;
  const sides=new Map();
  for(const team of [...game.teams,...list(competition?.competitors)]){
    const key=id(team.id),side=team.homeAway;
    if(!key||!['home','away'].includes(side))continue;
    if(!sides.has(key))sides.set(key,new Set());
    sides.get(key).add(side);
  }
  const own=sides.get(owner);if(own?.size!==1)return null;
  const side=[...own][0];
  if([...sides].some(([key,values])=>key!==owner&&values.has(side)))return null;
  const field=side==='home'?'homeScore':'awayScore';
  const value=play[field]??scoring?.[field];
  if(!(typeof value==='number'||typeof value==='string'&&/^\d+$/.test(value)))return null;
  const score=Number(value);
  return Number.isSafeInteger(score)&&score>=0?score:null;
}
export function normalizeLiveDetails(raw,game,options={}){
  raw=raw&&typeof raw==='object'?raw:{};
  const result=emptyLiveDetails(game);
  const competition=list(raw.header?.competitions).find(c=>c&&String(c.id)===game.competitionId)||list(raw.header?.competitions)[0];
  if(game.status==='scheduled'||competition?.status?.type?.state==='pre')return {...result,winnerTeamId:null};
  if(game.league==='UFC'){
    result.surface.note='Bout totals only. Fighter positions and individual strikes are not tracked.';
    result.players=game.teams.map(t=>({id:t.id,name:t.name,teamId:t.id,image:safeHeadshot(t.image),jersey:null,role:'Fighter',stats:[]}));
    return result;
  }
  // Presentation-only provenance: never expands scoring triggers or player roles.
  // Bind any enlarged headshot to this exact event occurrence and both teams.
  const sourceTeams=list(competition?.competitors).map(c=>id(c.id)).sort();
  const exact=String(raw.header?.id||'')===String(game.eventId||'')&&String(competition?.id||'')===String(game.competitionId||'')&&Boolean(game.startsAt)&&competition?.date===game.startsAt&&sourceTeams.length===2&&new Set(sourceTeams).size===2&&JSON.stringify(sourceTeams)===JSON.stringify(game.teams.map(t=>t.id).sort());
  result.scoringContext=exact?{gameId:game.id,eventId:game.eventId,competitionId:game.competitionId,startsAt:game.startsAt,teamIds:sourceTeams,source:'ESPN'}:null;
  if(game.league==='NHL')result.nhlGoalLedger=normalizeNhlGoalLedger(raw,game,result.scoringContext);
  const players=new Map();
  for(const group of list(raw.boxscore?.players))for(const category of list(group?.statistics))for(const row of list(category?.athletes)){
    const athlete=row?.athlete,key=id(athlete?.id);if(!key||!text(athlete.displayName))continue;
    const player=players.get(key)||{id:key,name:athlete.displayName,teamId:teamId(group.team?.id,game),image:safeHeadshot(athlete.headshot?.href),jersey:text(athlete.jersey)||null,role:text(athlete.position?.abbreviation)||null,stats:[]};
    for(const [i,value]of list(row.stats).entries()){
      const statKey=text(category.keys?.[i]);
      // Season totals can coexist with game totals in NHL boxscores.
      if(/^ytd/i.test(statKey))continue;
      if((typeof value==='string'||typeof value==='number')&&text(category.labels?.[i]))player.stats.push({label:category.labels[i],value:String(value),category:text(category.name)});
    }
    players.set(key,player);
  }
  const drives=[...list(raw.drives?.previous),...(raw.drives?.current?[raw.drives.current]:[])];
  const source=Array.isArray(raw.plays)?raw.plays:drives.flatMap(d=>list(d?.plays));
  const scoringById=new Map(list(raw.scoringPlays).filter(p=>p&&id(p.id)).map(p=>[id(p.id),p]));
  const seen=new Set(),recent=[],nflTouchdownLedger=[],nhlScoringLedger=[];
  // NHL scoringPlays is often empty; the exact matching play plus the
  // skater's game goals and score milestone are corroborated by this ledger.
  const nhlGoals=new Map((result.nhlGoalLedger?.players||[])
    .filter(row=>row.goals>0&&row.credits.length<=row.goals)
    .flatMap(row=>row.credits.map(g=>[g.playId,g])));
  // Last occurrence wins for corrected/repeated source IDs. Missing IDs are
  // display-only: they must not become synthetic celebration identifiers.
  for(const p of [...source].reverse()){
    if(!p||!text(p.text))continue;
    const key=id(p.id),dedupe=key||JSON.stringify([p.period,p.clock,p.text]);if(seen.has(dedupe))continue;seen.add(dedupe);
    const scoring=scoringById.get(key),type=text(p.type?.text)||'PLAY';
    // Always keep the frontend playback at eight rows. Separately retain
    // scoring-summary matches beyond that window without extra provider calls.
    if(recent.length===8&&!(exact&&(game.league==='NFL'&&scoring&&nflTouchdownLedger.length<24||
      game.league==='NHL'&&nhlGoals.has(key)&&nhlScoringLedger.length<12)))continue;
    const explicitScore=p.scoringPlay===true||Boolean(scoring);
    const scoreName=text(p.scoringType?.name||scoring?.scoringType?.name).toLowerCase();
    const scoringType=explicitScore&&!isShootoutSource(p,game)?(game.league==='NHL'&&(/^(goal|shootout goal)$/i.test(type)||scoreName==='goal')?'goal':['NFL','NCAAF'].includes(game.league)&&(scoreName==='touchdown'||/touchdown/i.test(type))?'touchdown':null):null;
    const participants=list(p.participants).map(part=>{
      const athlete=part?.athlete||{},key=id(athlete.id),known=players.get(key);
      return {id:key,name:text(athlete.displayName)||known?.name||'',role:text(part.type),teamId:teamId(athlete.team?.id,game)||known?.teamId||null,image:safeHeadshot(athlete.headshot?.href)||known?.image||null};
    }).filter(part=>part.id&&part.name);
    for(const part of participants)if(recent.length<8&&!players.has(part.id))players.set(part.id,{...part,jersey:null,stats:[]});
    const scorer=participants.filter(part=>/^(scorer|goal-scorer|touchdown-scorer)$/.test(part.role));
    const scoringTeam=teamId(scoring?.team?.id,game)||teamId(p.team?.id,game)||(scoringType&&scorer.length===1?scorer[0].teamId:null);
    const owner=scoringType?scoringTeam:teamId(p.team?.id,game)||teamId(p.start?.team?.id,game);
    const play={id:key,time:[p.period?.displayValue||p.period?.number&&`${game.league==='NHL'?'P':'Q'}${p.period.number}`,p.clock?.displayValue].filter(Boolean).join(' · '),type,text:p.text,teamId:owner,scoringType,scoreAfter:scoringType?scoreMilestone(p,scoring,owner,game,competition):null,participants,scorerId:scoringType&&scorer.length===1?scorer[0].id:null,revision:text(p.modified)||null,
      typeCode:text(p.type?.abbreviation),statYardage:number(p.statYardage),
      start:footballPosition(p.start,game),end:footballPosition(p.end,game),event:game.league==='NHL'?hockeyPosition(p,game):null,
      down:number(p.start?.down),distance:number(p.start?.distance),
      sourceSequence:Number.isSafeInteger(number(p.sequenceNumber))&&number(p.sequenceNumber)>=0?number(p.sequenceNumber):null,
      sourceTimestamp:sourceTimestamp(p.wallclock),revisionTimestamp:sourceTimestamp(p.modified)};
    if(['NFL','NCAAF'].includes(game.league)){
      if(p.retracted||p.cancelled)play.footballCallCancelled=true;
      if(p.noPlay||p.overturned)play.footballCallNoPlay=true;
      if(explicitScore)play.footballCallScoring=true;
      if(exact&&p.scoringPlay===true&&scoreName==='safety')play.footballCallSafety=true;
      if(p.isPenalty)play.footballCallPenalty=true;
      const returnScore=confirmedFootballReturnScore(p,scoring,play,game,{exact});
      if(returnScore)play.footballReturnScore=returnScore;
      const otherScore=confirmedUntypedFootballFinish(p,scoring,play,game,{exact});
      if(otherScore)play.footballScoringFinish=otherScore;
      if(p.scoringPlay===false)play.footballCallNonScore=true;
      const from=teamId(p.start?.team?.id,game),to=teamId(p.end?.team?.id,game);
      if(exact&&!explicitScore&&!p.isTurnover&&!p.isPenalty&&!p.noPlay&&!p.retracted&&!p.cancelled&&!p.overturned&&
        from&&to&&from!==to&&number(p.start?.down)===4&&number(p.end?.down)===1&&
        (type==='Pass Incompletion'||type==='Sack'||['Rush','Pass Reception'].includes(type)&&number(p.start?.distance)>0&&
          play.statYardage!==null&&play.statYardage<number(p.start.distance)))play.footballDownsTurnover=true;
    }
    const hockeyAttempt=normalizeHockeyAttempt(p,game,{exact,players});
    if(hockeyAttempt)play.hockeyAttempt=hockeyAttempt;
    if(isShootoutSource(p,game))play.shootoutPhase=true;
    // Preserve explicit invalidation even when the provider leaves its old text.
    if(p.noPlay||p.retracted||p.cancelled||p.overturned||p.isPenalty||p.isTurnover||explicitScore&&!['Field Goal Good','Extra Point Good'].includes(type))play.surfaceSketchInvalid=true;
    if(scoringType==='goal'&&(p.noPlay||p.retracted||p.cancelled||p.overturned||p.isPenalty||p.isTurnover))play.surfaceSketchInvalidReason='invalid-source';
    const kickOutcome=normalizeFootballKickOutcome(p,game,{exact,scoring:explicitScore});if(kickOutcome)play.kickOutcome=kickOutcome;
    const tryEvidence=confirmedFootballTry(p,{league:game.league,exact});
    if(tryEvidence?.teamId===owner)play.footballTry={...tryEvidence,gameId:game.id,startsAt:game.startsAt};
    else if(['NFL','NCAAF'].includes(game.league)){const pat=confirmedAttachedExtraPoint(p,play,game,{exact});if(pat)play.footballTry=pat;}
    if(scoringType==='touchdown'&&(p.noPlay||p.retracted||p.cancelled||p.overturned||p.isTurnover||/\b(no[ -]play|nullified|overturned|reversed)\b/i.test(p.text)))play.surfaceSketchInvalidReason='invalid-source';
    const ownFumbleVeto=['NFL','NCAAF'].includes(game.league)&&vetoMislabelledFumble(p);
    if(ownFumbleVeto)play.surfaceSketchInvalid=true;
    const outcome=ownFumbleVeto?null:normalizeSurfaceOutcome(p,game,{exact,players,end:play.end,event:play.event,scoring:explicitScore});
    if(outcome){play.surfaceOutcome=outcome;if(p.isTurnover===true)play.surfaceSketchInvalidReason='verified-turnover';}
    const stoppage=normalizeSurfaceStoppage(p,game,{exact,scoring:explicitScore});if(stoppage){play.surfaceStoppage=stoppage;if(p.isPenalty)play.surfaceSketchInvalidReason='verified-stoppage';}
    const shotContext=!explicitScore&&normalizeShotContext(p,game,exact,play.event);if(shotContext)play.shotContext=shotContext;
    // Existing summary response only: exact event-bound completion + supplied
    // YAC, never total gain used as air yards. Missing/contradictory values omit
    // the split; no additional request and no derived lateral/catch coordinate.
    const yac=number(p.yardsAfterCatch),gain=play.statYardage,direction=game.teams[0]?.id===play.start?.teamId?1:-1;
    if(exact&&['NFL','NCAAF'].includes(game.league)&&key&&type==='Pass Reception'&&!explicitScore&&!p.isPenalty&&!p.isTurnover&&!/penalt|fumble|intercept|no[ -]play|nullified|overturned|reversed/i.test(p.text)&&yac!==null&&yac>=0&&yac<=109&&gain!==null&&play.start&&play.end&&play.start.teamId===play.end.teamId&&Math.abs((play.end.x-play.start.x)*direction-gain)<.01){
      const catchDepth=play.end.x-direction*yac;
      if(catchDepth>=0&&catchDepth<=100)play.passSplit={source:'ESPN',sourceField:'yardsAfterCatch',gameId:game.id,playId:key,teamId:play.start.teamId,totalYards:gain,yardsAfterCatch:yac};
    }
    if(game.league==='NFL'&&exact&&key&&scoring&&scoringType==='touchdown'&&
      p.scoringPlay===true&&p.scoringType?.name==='touchdown'&&scoring.scoringType?.name==='touchdown'&&
      owner&&(p.team?.id==null||owner===teamId(p.team.id,game))&&owner===teamId(scoring.team?.id,game)&&
      Number.isFinite(play.scoreAfter)&&play.sourceTimestamp&&
      !p.noPlay&&!p.cancelled&&!p.retracted&&!p.overturned&&!p.isPenalty&&
      !scoring.noPlay&&!scoring.cancelled&&!scoring.retracted&&!scoring.overturned&&!scoring.isPenalty&&
      !/\b(no[ -]play|nullified|overturned|reversed|disallowed)\b/i.test(p.text+' '+(scoring.text||''))&&nflTouchdownLedger.length<24){
      nflTouchdownLedger.push({...play,nflLedgerProof:true});
    }
    const goalCredit=nhlGoals.get(key);
    if(goalCredit&&nhlScoringLedger.length<12&&scoringType==='goal'&&owner===goalCredit.teamId&&
      play.scorerId===goalCredit.scorerId&&play.scoreAfter===goalCredit.scoreAfter&&play.sourceTimestamp&&
      play.surfaceSketchInvalidReason!=='invalid-source'&&!play.shootoutPhase&&
      !/\b(no[ -](?:play|goal)|nullified|overturned|reversed|disallowed|rescinded)\b/i.test(p.text))
      nhlScoringLedger.push(play);
    if(recent.length<8)recent.push({play,source:p});
    if(recent.length===8&&(!exact||(!['NFL','NHL'].includes(game.league))||
      game.league==='NFL'&&nflTouchdownLedger.length>=24||
      game.league==='NHL'&&(!nhlGoals.size||nhlScoringLedger.length>=Math.min(nhlGoals.size,12))))break;
  }
  if(nflTouchdownLedger.length)result.nflTouchdownLedger=nflTouchdownLedger;
  if(nhlScoringLedger.length)result.nhlScoringLedger=nhlScoringLedger;
  result.plays=recent.map(r=>r.play);result.latestPlayId=result.plays[0]?.id||null;result.latestScoringPlayId=result.plays.find(p=>p.scoringType&&p.id)?.id||null;
  // Surface latest known event, never a historic scoring play used as live position.
  const latest=recent[0]?.source;
  if(['NFL','NCAAF'].includes(game.league)){
    result.fieldState=footballFieldState(latest,game,competition,options);
    result.surface.start=footballPosition(latest?.start,game);result.surface.end=footballPosition(latest?.end,game);
    result.surface.available=Boolean(result.surface.start||result.surface.end);
    result.surface.note='Reported play endpoints, not player tracking. Left team attacks right; right team attacks left.';
    const end=latest?.end;
    result.situation={text:text(end?.downDistanceText)||text(latest?.start?.downDistanceText),down:number(end?.down)>0?number(end.down):null,distance:number(end?.distance),possessionTeamId:teamId(end?.team?.id,game),gain:number(latest?.statYardage),drive:text(drives.at(-1)?.description)||null};
  }else {result.surface.event=hockeyPosition(latest,game);result.surface.available=Boolean(result.surface.event);result.surface.note='Reported event location in source rink orientation. No puck or player tracking.';}
  const featured=result.plays.flatMap(p=>p.participants.map(a=>a.id));
  result.players=[...new Set([...featured,...players.keys()])].map(key=>players.get(key)).filter(Boolean).slice(0,24);
  return result;
}
