// Facts from the already-fetched exact ESPN summary; no lookups or inferred paths.
const id=v=>typeof v==='string'||typeof v==='number'?String(v):null;
const invalid=p=>p.noPlay||p.retracted||p.cancelled||p.overturned||p.isPenalty||p.scoringPlay||/\b(no[ -]play|nullified|overturned|reversed|penalt(?:y|ies)|touchdown)\b/i.test(p.text||'');
const teams=g=>(g.teams||[]).map(t=>String(t.id)).sort();
const owner=(value,g)=>teams(g).includes(id(value))?id(value):null;
const fp=p=>p?{x:p.x,teamId:p.teamId}:null;
const hp=p=>p?{x:p.x,y:p.y}:null;
export function normalizeSurfaceOutcome(p,g,{exact=false,players=new Map(),end=null,event=null,scoring=false}={}){
 if(!exact||!id(p.id)||invalid(p)||scoring)return null;
 const type=p.type?.text;let kind,teamId,actorId=null,point=null,fromTeamId=null,toTeamId=null;
 if(['NFL','NCAAF'].includes(g.league)){
  const kinds={'Pass Interception Return':'interception','Fumble Recovery (Own)':'fumble','Fumble Recovery (Opponent)':'fumble'};kind=kinds[type];if(!kind)return null;
  fromTeamId=owner(p.start?.team?.id,g);toTeamId=owner(p.end?.team?.id,g);if(!fromTeamId||!toTeamId)return null;
  const own=type==='Fumble Recovery (Own)';
  if(own?(p.isTurnover!==false||fromTeamId!==toTeamId):(p.isTurnover!==true||fromTeamId===toTeamId))return null;
  if(p.team?.id&&!owner(p.team.id,g))return null;
  teamId=toTeamId;point=fp(end);if(point&&point.teamId!==teamId)return null;
 }else if(g.league==='NHL'){
  const sourceTeam=owner(p.team?.id,g);if(!sourceTeam)return null;
  if(type==='Face Off'||type==='Faceoff'){
   const winners=(p.participants||[]).filter(a=>a.type==='face-off-winner');if(winners.length!==1||event&&(Math.abs(event.x)>80||Math.abs(event.y)>24)||p.isTurnover===true)return null;
   const a=winners[0],known=players.get(id(a.athlete?.id)),own=owner(a.athlete?.team?.id,g)||owner(known?.teamId,g);
   if(!own||own!==sourceTeam||a.athlete?.team?.id&&id(a.athlete.team.id)!==known?.teamId&&known?.teamId)return null;
   kind='faceoff';teamId=own;actorId=id(a.athlete?.id);
  }else if(type==='Giveaway'||type==='Takeaway'){
   kind=type.toLowerCase();teamId=sourceTeam;
   const role=kind==='giveaway'?'giver':'taker',actors=(p.participants||[]).filter(a=>a.type===role);
   if(actors.length>1)return null;
   if(actors.length===1){const a=actors[0],known=players.get(id(a.athlete?.id));if(a.athlete?.team?.id&&id(a.athlete.team.id)!==teamId||known?.teamId&&known.teamId!==teamId)return null;actorId=id(a.athlete?.id);}
  }else if(type==='Shot'||type==='Shot on Goal'){
   if(p.isTurnover===true)return null;
   const savers=(p.participants||[]).filter(a=>a.type==='saver');if(savers.length!==1)return null;
   const a=savers[0],known=players.get(id(a.athlete?.id));
   if(!known||known.role!=='G'||!owner(known.teamId,g)||known.teamId===sourceTeam||a.athlete?.team?.id&&id(a.athlete.team.id)!==known.teamId)return null;
   kind='save';teamId=known.teamId;actorId=id(a.athlete.id);
  }else return null;
  point=hp(event);
 }else return null;
 return {source:'ESPN',gameId:g.id,eventId:g.eventId,competitionId:g.competitionId,startsAt:g.startsAt,teamIds:teams(g),playId:id(p.id),type,kind,teamId,actorId,fromTeamId,toTeamId,point,...(kind==='save'?{period:Number.isInteger(p.period?.number)?p.period.number:null}:{})};
}
export function surfaceOutcome(g,p){
 const a=p?.surfaceOutcome;if(!a||a.source!=='ESPN'||a.gameId!==g.id||a.eventId!==g.eventId||a.competitionId!==g.competitionId||!g.startsAt||a.startsAt!==g.startsAt||JSON.stringify(a.teamIds)!==JSON.stringify(teams(g))||a.playId!==String(p.id)||a.type!==p.type||!owner(a.teamId,g))return null;
 const football=['NFL','NCAAF'].includes(g.league);
 if(football){
  const kinds={'Pass Interception Return':'interception','Fumble Recovery (Own)':'fumble','Fumble Recovery (Opponent)':'fumble'};
  if(kinds[p.type]!==a.kind||!owner(a.fromTeamId,g)||a.toTeamId!==a.teamId||JSON.stringify(a.point)!==JSON.stringify(fp(p.end)))return null;
  if(p.type==='Fumble Recovery (Own)'?a.fromTeamId!==a.toTeamId:a.fromTeamId===a.toTeamId)return null;
 }else if(g.league==='NHL'){
  if(!({Giveaway:'giveaway',Takeaway:'takeaway','Face Off':'faceoff',Faceoff:'faceoff',Shot:'save','Shot on Goal':'save'}[p.type]===a.kind)||JSON.stringify(a.point)!==JSON.stringify(hp(p.event)))return null;
  if(a.kind==='save'){
   const savers=(p.participants||[]).filter(q=>q.role==='saver');
   if(!a.actorId||savers.length!==1||savers[0].id!==a.actorId||savers[0].teamId!==a.teamId||p.teamId===a.teamId)return null;
  }else if(p.teamId!==a.teamId)return null;
  if(a.kind==='faceoff'){const winners=(p.participants||[]).filter(q=>q.role==='face-off-winner');if(winners.length!==1||winners[0].id!==a.actorId||winners[0].teamId!==a.teamId)return null;}
 }else return null;
 return a;
}

// Explicit NHL stoppage event types, never a stopped/missing clock. A generic
// Stoppage remains valid even if its reason is unknown. ESPN penalty rows also
// expose penaltyType + penaltyMinutes; do not classify by narrative keywords.
export function normalizeSurfaceStoppage(p,g,{exact=false,scoring=false}={}){
 if(!exact||g.league!=='NHL'||!id(p.id)||scoring||p.scoringPlay||p.noPlay||p.retracted||p.cancelled||p.overturned||p.isTurnover||/\b(no[ -]play|nullified|overturned|reversed)\b/i.test(p.text||''))return null;
 const type=p.type?.text,explicit=['Stoppage','Icing','Off-side','Offside','Offsides','Goalie Stopped','Puck Frozen','Timeout','TV Timeout','Official Timeout','Penalty'].includes(type);
 const minutes=typeof p.type?.penaltyMinutes==='string'&&/^\d+$/.test(p.type.penaltyMinutes)?Number(p.type.penaltyMinutes):p.type?.penaltyMinutes;
 const penalty=typeof p.type?.penaltyType==='string'&&['Minor','Major','Bench','Misconduct','Match','Game Misconduct','Penalty Shot'].includes(p.type.penaltyType)&&Number.isFinite(minutes)&&minutes>=0&&minutes<=20;
 if(!explicit&&!penalty)return null;
 const period=p.period?.number;if(!Number.isInteger(period)||period<1)return null;
 // ESPN sends these as exact Stoppage labels. Never match review prose or washouts.
 const call = /^(icing)$/i.test(type==='Stoppage'?String(p.text??'').trim():type)?'Icing':
   /^(off[- ]?side|offsides)$/i.test(type==='Stoppage'?String(p.text??'').trim():type)?'Offside':
   /^(?:goalie stopped|puck frozen|goalie froze (?:the )?puck)\.?$/i.test(type==='Stoppage'?String(p.text??'').trim():type)?'Puck Frozen':null;
 const reason=penalty?'Penalty':call??type;
 const {x,y}=p.coordinate||{};
 const creaseHint=reason==='Puck Frozen'&&Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)>=54&&Math.abs(x)<=100&&Math.abs(y)<=42.5?(x<0?'left':'right'):null;
 return {source:'ESPN',gameId:g.id,eventId:g.eventId,competitionId:g.competitionId,startsAt:g.startsAt,teamIds:teams(g),playId:id(p.id),type,period,reason,...(creaseHint?{creaseHint}:{})};
}
export function surfaceStoppage(g,p){
 const a=p?.surfaceStoppage;if(!a||g.league!=='NHL'||a.source!=='ESPN'||a.gameId!==g.id||a.eventId!==g.eventId||a.competitionId!==g.competitionId||a.startsAt!==g.startsAt||a.playId!==id(p.id)||a.type!==p.type||g.period!==`P${a.period}`||JSON.stringify(a.teamIds)!==JSON.stringify(teams(g))||p.scoringType||p.scoringPlay||p.noPlay||p.retracted||p.cancelled||p.overturned||p.isTurnover)return null;
 return a;
}
