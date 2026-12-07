// Pure, conservative adapters for confirmed ESPN summary records. These do
// not advance the scoreboard, classify a touchdown, or alter celebrations.
const tdTypes=new Map([['67','Passing Touchdown'],['68','Rushing Touchdown']]);
const methods=new Map([['15',['Two Point Pass','pass']],['16',['Two Point Rush','rush']]]);
const invalid=/\b(?:no[ -]play|nullified|overturned|reversed|offsetting)\b/i;
const code=(obj)=>String(obj?.id??'');
const matchingTeam=p=>{
 const owner=String(p?.start?.team?.id??''),end=String(p?.end?.team?.id??'');
 const offenses=(p.teamParticipants??[]).filter(r=>r?.type==='offense');
 return owner&&end===owner&&offenses.length===1&&String(offenses[0].id)===owner?owner:null;
};
const procedure=(t)=>{const meta=methods.get(code(t));return meta&&meta[0]===t?.text?meta[1]:null;};

// Type 9 alone is insufficient where the feed explicitly describes a failed
// pass/rush attempt without saying "fumble." Do not turn the veto into a try.
export function vetoMislabelledFumble(p){
 return code(p?.type)==='9'&&p?.type?.text==='Fumble Recovery (Own)'&&
  /\b(?:pass|rush|run) attempt failed\b/i.test(p.text??'')&&!/\bfumbl(?:e|ed|es|ing)\b/i.test(p.text??'');
}

export function confirmedFootballTry(p,{league,exact=false}={}){
 if(!exact||!p?.id||p.noPlay||p.retracted||p.cancelled||p.overturned||p.isTurnover||!['NFL','NCAAF'].includes(league))return null;
 const playId=String(p.id),type=p.type,text=String(p.text??''),teamId=matchingTeam(p);
 if(!teamId||invalid.test(text))return null;
 if(league==='NFL'){
  if(tdTypes.get(code(type))!==type?.text||p.scoringPlay!==true||p.scoringType?.name!=='touchdown')return null;
  const meta=p.pointAfterAttempt,method=procedure(meta);
  if(!method||![0,2].includes(meta.value))return null;
  // ESPN appends the try to the same TD row. A between-downs penalty in
  // the TD portion (observed DAL–TEN) does not itself invalidate the try.
  const marker=/\bTWO[- ]POINT CONVERSION ATTEMPT[.]\s*/ig;
  const matches=[...text.matchAll(marker)];
  if(matches.length!==1||! /\bTOUCHDOWN\b/i.test(text.slice(0,matches[0].index)))return null;
  const tail=text.slice(matches[0].index+matches[0][0].length);
  if(/\bpenalt(?:y|ies)\b/i.test(tail))return null;
  const outcome=meta.value===2?'good':'failed';
  const ruling=/\bATTEMPT (SUCCEEDS|FAILS)\.?\s*$/i.exec(tail)?.[1]?.toLowerCase();
  if(ruling!==(outcome==='good'?'succeeds':'fails'))return null;
  return {playId,teamId,method,outcome,source:'espn-attached',attachedToTouchdown:true};
 }
 // Verified example: standalone collegiate Two Point Pass type 15 in
 // alternating-try OT. Do not extrapolate an unfamiliar failed-play type.
 if(code(type)!=='15'||procedure(type)!=='pass'||p.scoringPlay!==true||p.isPenalty||p.period?.number<7||
  !Number.isInteger(p.period?.number)||p.start?.down!==0||p.start?.yardsToEndzone!==3||
  !/\bfor (?:a )?Two[- ]Point Conversion\b/i.test(text))return null;
 return {playId,teamId,method:'pass',outcome:'good',source:'espn-standalone',attachedToTouchdown:false};
}

// A bundled extra point is a separate visual, not a new scoring event. The
// authoritative ESPN attempt metadata must agree with explicit result wording.
export function confirmedAttachedExtraPoint(p,play,game,{exact=false}={}){
 const meta=p?.pointAfterAttempt, text=String(p?.text??'').split('**')[0];
 if(!exact||!p?.id||p.scoringPlay!==true||p.scoringType?.name!=='touchdown'||play?.scoringType!=='touchdown'||
    !play.teamId||p.noPlay||p.cancelled||p.retracted||p.overturned||p.isPenalty||invalid.test(text)||!/^\d+$/.test(code(meta)))return null;
 const result=meta.text==='Extra Point Good'&&meta.value===1&&code(meta)==='61'?'good':
   meta.text==='Extra Point Missed'&&meta.value===0?'failed':meta.text==='Extra Point Blocked'&&meta.value===0?'blocked':null;
 if(!result)return null;
 const resultText=result==='good'?/(?:\bextra point is good\b|\bkick attempt good\b|\([a-z .'-]+ kick\)\s*$)/i:
   result==='failed'?/\b(?:extra point (?:is )?(?:no good|missed)|kick attempt (?:no good|failed))\b/i:
   /\b(?:extra point|kick attempt) (?:is )?blocked\b/i;
 if(!resultText.test(text))return null;
 return {playId:String(p.id),teamId:play.teamId,method:'kick',outcome:result,source:'espn-attached-pat',attachedToTouchdown:true,gameId:game.id,startsAt:game.startsAt};
}
