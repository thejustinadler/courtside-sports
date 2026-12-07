// Presentation-only interpretation of reported events. Never tracking data.
const text=value=>typeof value==='string'?value:'';
const list=value=>Array.isArray(value)?value:[];
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const validGain=value=>finite(value)&&value>=-100&&value<=109?value:null;
const norm=value=>text(value).toLowerCase().trim().replace(/[_-]+/g,' ').replace(/\s+/g,' ');
const footballPoint=p=>p&&finite(p.x)&&p.x>=0&&p.x<=100&&typeof p.teamId==='string'?p:null;
const rinkPoint=p=>p&&finite(p.x)&&finite(p.y)&&Math.abs(p.x)<=100&&Math.abs(p.y)<=42.5?p:null;
const hockeyPenalties=new Set(['penalty','tripping','hooking','holding','holding the stick','high sticking','slashing','interference','roughing','boarding','charging','cross checking','fighting','misconduct','game misconduct','embellishment','delay game','delay game unsuccess chlg','delay game unsucc chlg','too many men on the ice','too many men/ice bench']);
export function hockeyPlayType(play){
  const type=norm(play?.type?.text??play?.type),code=norm(play?.type?.abbreviation??play?.typeCode);
  for(const value of [code,type]){
    if(['shot','shot on goal'].includes(value))return 'shot';
    if(['goal','shootout goal'].includes(value))return 'goal';
    if(['missed','missed shot','shot missed'].includes(value))return 'missed';
    if(['blocked','blocked shot','shot blocked'].includes(value))return 'blocked';
    if(['face off','faceoff'].includes(value))return 'faceoff';
    if(value==='hit')return 'hit';
    if(['giveaway','takeaway'].includes(value))return 'turnover';
    if(hockeyPenalties.has(value))return 'penalty';
    if(['stoppage','period start','period end','game end','timeout'].includes(value))return 'stoppage';
  }
  return 'unknown';
}
export function footballPlayType(play){
  const type=norm(play?.type?.text??play?.type),narrative=text(play?.text);
  // Narrative is only a safety veto; it never invents a route or participant.
  if(/\b(no[ -]play|nullified|overturned|play (?:was )?reversed)\b/i.test(narrative)||['no play','end of game','end period','end of period','period end','period start','two minute warning'].includes(type))return 'no-play';
  if(/time\s*out|timeout|clock|end of half/i.test(type))return 'clock';
  // Even declined/offsetting penalties stay static: endpoint displacement can
  // include enforcement, and the feed does not expose a separate ball path.
  if(/penalt/i.test(type)||/\bpenalt(?:y|ies)\b/i.test(narrative))return 'penalty';
  if(/intercept|fumble|turnover|muff/.test(type)||/\b(?:intercepted|fumbles?|turnover on downs)\b/i.test(narrative))return 'turnover';
  if(/kick|punt|field goal|extra point|pat\b/.test(type))return 'kick';
  if(/incomplete|pass incompletion/.test(type))return 'incomplete';
  if(/sack/.test(type))return 'sack';
  if(['rush','rushing touchdown','run','rushing','rush touchdown','qb kneel','kneel'].includes(type))return 'run';
  if(['pass','pass reception','passing touchdown','pass completion','completed pass','passing'].includes(type))return 'pass';
  return 'unknown';
}
const titles={'no-play':'No play',clock:'Clock update',penalty:'Penalty',turnover:'Turnover',kick:'Kick play',incomplete:'Incomplete pass',sack:'Sack',run:'Run',pass:'Pass',shot:'Shot',goal:'Goal',missed:'Missed shot',blocked:'Blocked shot',faceoff:'Faceoff',hit:'Hit',stoppage:'Stoppage',unknown:'Reported play'};
function participant(play,type){
  const roles={run:['rusher','runner'],pass:['receiver','passer'],sack:['passer','sacker'],incomplete:['passer'],goal:['scorer','goal-scorer'],shot:['shooter'],missed:['shooter'],blocked:['shooter','blocker'],faceoff:['face-off-winner'],hit:['hitter']};
  const participants=list(play?.participants).filter(p=>p&&text(p.id)&&text(p.name));
  for(const role of roles[type]||[]){const matches=participants.filter(p=>p.role===role);if(matches.length===1)return matches[0];}
  return type!=='goal'&&participants.length===1?participants[0]:null;
}
export function getPlayReplay(game={},displayPlay=null){
  const details=game?.liveDetails||{},surface=details.surface||{},play=displayPlay??list(details.plays??game?.plays)[0];
  const kind=game?.league==='NHL'?'rink':['NFL','NCAAF'].includes(game?.league)?'football':'octagon';
  const type=kind==='rink'?hockeyPlayType(play):kind==='football'?footballPlayType(play):'unknown';
  const active=game?.status!=='scheduled'&&Boolean(play)&&kind!=='octagon';
  const replay={kind,type,title:titles[type],state:active?'static':'unavailable',eligible:false,canMove:false,start:null,end:null,event:null,gain:null,player:active?participant(play,type):null,playId:play?.id||null,play:play||null,text:text(play?.text),time:text(play?.time),teamId:play?.teamId||null,scoringType:play?.scoringType||null,direction:null,lineOfScrimmage:null,firstDown:null,caption:kind==='rink'?'Reported event location; effects are illustrative, not puck tracking.':'Reported endpoints; route is illustrative, not player tracking.'};
  if(!active)return replay;
  if(type==='goal'&&play.scoringType!=='goal')replay.title='Reported goal event';
  if(kind==='rink'){
    replay.event=type==='unknown'?null:rinkPoint(Object.hasOwn(play,'event')?play.event:surface.event);
    replay.eligible=!['unknown','stoppage'].includes(type);
    replay.state=replay.eligible?(replay.event?'event':'callout'):'static';
    if(!replay.event)replay.caption='Event location not supplied; callout only, no puck tracking.';
    return replay;
  }
  replay.start=footballPoint(Object.hasOwn(play,'start')?play.start:surface.start);
  replay.end=footballPoint(Object.hasOwn(play,'end')?play.end:surface.end);
  replay.gain=Object.hasOwn(play,'statYardage')?validGain(play.statYardage):validGain(details.situation?.gain);
  if(['clock','no-play'].includes(type)){replay.start=null;replay.end=null;replay.gain=null;replay.state='no-play';replay.caption='No play movement shown.';return replay;}
  const teams=list(game.teams),start=replay.start,end=replay.end;
  const index=teams.findIndex(t=>t?.id===start?.teamId);
  const direction=index===0?1:index===1?-1:null;
  replay.direction=direction;
  // LOS and line-to-gain refer to this play's START, never the next down.
  const down=play.down,distance=play.distance;
  if(start&&direction&&Number.isInteger(down)&&down>=1&&down<=4&&finite(distance)&&distance>=0&&distance<=100&&!['penalty','kick','unknown'].includes(type)){
    replay.lineOfScrimmage=start.x;
    const target=start.x+direction*distance;
    if(target>=0&&target<=100)replay.firstDown=target;
  }
  replay.eligible=['run','pass','incomplete','sack','turnover','kick','penalty'].includes(type);
  replay.canMove=['run','pass'].includes(type)&&Boolean(start&&end&&direction&&start.teamId===end.teamId&&start.x!==end.x);
  replay.state=replay.canMove?'route':replay.eligible?(start||end?'event':'callout'):'static';
  if(!start&&!end)replay.caption='Play endpoints not supplied; callout only, no player tracking.';
  else if(!start||!end)replay.caption='Only one reported endpoint supplied; no route shown.';
  else if(!replay.canMove)replay.caption='Reported endpoints; no route shown.';
  return replay;
}
