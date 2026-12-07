const str=v=>typeof v==='string'?v.trim():'';
const id=v=>typeof v==='string'||typeof v==='number'?String(v):null;
const ids=g=>(g.teams??[]).map(t=>id(t.id)).sort();
const invalid=p=>p.noPlay||p.retracted||p.cancelled||p.overturned||p.isPenalty||p.isTurnover||
 /\b(no[ -]play|nullified|overturned|reversed)\b/i.test(str(p.text));
const tag=(x,number,label)=>
 id(x?.id)===number&&str(x?.text).toLowerCase()===label;
const emptyMarker=x=>tag(x,'903','empty net')&&(!x.abbreviation||x.abbreviation==='empty-net');
const markerPeriod=p=>p?.period?.number===5&&str(p.period.displayValue).toUpperCase()==='SO';
const markerGoal=p=>tag(p.shotInfo,'905','shootout');
export function isShootoutSource(p,g){
 return Boolean(g?.league==='NHL'&&(markerPeriod(p)||p?.period?.number===5&&markerGoal(p)));
}
const binding=(g,p,owner)=>({source:'ESPN',gameId:g.id,eventId:g.eventId,competitionId:g.competitionId,
 startsAt:g.startsAt,teamIds:ids(g),playId:id(p.id),teamId:owner});
const roles=(p,role)=>(Array.isArray(p.participants)?p.participants:[]).filter(a=>a.type===role);
const actor=(p,role)=>{const xs=roles(p,role);return xs.length===1&&id(xs[0]?.athlete?.id)?xs[0].athlete:null;};

export function normalizeHockeyAttempt(p,g,{exact,players}={}){
 if(!exact||g?.league!=='NHL'||!id(p?.id)||invalid(p))return null;
 const team=id(p.team?.id),all=ids(g);
 if(all.length!==2||!all.includes(team))return null;
 const type=id(p.type?.id),typeText=str(p.type?.text),period=p.period?.number;
 if(isShootoutSource(p,g)){
  if(!markerPeriod(p))return null;
  const role=type==='505'?'scorer':'shooter',shooter=actor(p,role);
  if(!shooter||id(shooter.team?.id)&&id(shooter.team?.id)!==team||
      players?.get(id(shooter.id))?.teamId&&players.get(id(shooter.id)).teamId!==team)return null;
  let result=null;
  if(type==='505'&&typeText==='Goal'&&p.scoringPlay===true&&p.scoreValue===1&&markerGoal(p)){
   result='goal';
  }else if(type==='506'&&typeText==='Shot'&&p.scoringPlay===false){
   const saver=actor(p,'saver'),known=players?.get(id(saver?.id)),defending=all.find(t=>t!==team);
   if(saver&&id(saver.id)!==id(shooter.id)&&(!saver.team?.id||id(saver.team.id)===defending)&&
      (!known?.teamId||known.teamId===defending)&&(!known?.role||known.role==='G'))result='save';
  }else if(type==='507'&&typeText==='Missed'&&p.scoringPlay===false&&!roles(p,'saver').length){
   result=/\b(?:off (?:the )?(?:crossbar|(?:left |right )?post)|hit(?:s)? (?:the )?(?:crossbar|(?:left |right )?post))\b/i.test(str(p.text))?'iron':'miss';
  }
  if(result)return {...binding(g,p,team),kind:'shootout',result,period,actorId:id(shooter.id),role};
  return null; // Unknown/failed attempt is not a save or miss.
 }
 if(type==='505'&&typeText==='Goal'&&p.scoringPlay===true&&Number.isInteger(period)&&period>=1&&period<=4&&
    (emptyMarker(p.shotInfo)||!p.shotInfo&&emptyMarker(p.strength))&&!roles(p,'saver').length){
  return {...binding(g,p,team),kind:'empty-net',result:'goal',period};
 }
 return null;
}
export function renderedHockeyAttempt(g,p){
 const a=p?.hockeyAttempt;if(!a||!g?.startsAt||g.league!=='NHL'||a.source!=='ESPN'||a.teamId!==p.teamId)return null;
 const expected=binding(g,p,p.teamId);
 if(!Object.keys(expected).every(k=>JSON.stringify(expected[k])===JSON.stringify(a[k])))return null;
 if(a.kind==='empty-net')return a.result==='goal'&&a.period>=1&&a.period<=4&&p.type==='Goal'&&p.scoringType==='goal'&&g.period==='P'+a.period?a:null;
 if(a.kind==='shootout'&&a.period===5&&['P5','SO','Shootout'].includes(g.period)&&!p.scoringType&&
     ['goal','save','miss','iron'].includes(a.result)&&p.type===({goal:'Goal',save:'Shot',miss:'Missed',iron:'Missed'}[a.result])){
  const shooter=p.participants?.find(x=>x.id===a.actorId&&x.role===a.role);
  return shooter&&(!shooter.teamId||shooter.teamId===p.teamId)?a:null;
 }
 return null;
}
