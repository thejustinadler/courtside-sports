import {renderFootballPlayer} from './football-sprites.mjs';
import {safeTeamColor} from './images.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const typed=p=>String(p?.type?.text??p?.type??'').trim().toLowerCase().replace(/[’]/g,"'");
const corrected=/\b(?:nullified|overturned|reversed)\b/i;
const flagged=/\bpenalt(?:y|ies)\b/i;
const dead=/\bno[ -]play\b/i;
const reviewText=/\b(?:the previous play is under (?:automatic )?review|the replay official reviewed|challenged the [^.]{2,120} ruling)\b/i;
const reviewType=/^(?:replay review|official review|replay challenge|coach(?:'s|es')? challenge|review|play under review|ruling (?:stands|overturned))$/;
const clockTypes=new Map([['two-minute warning','warning'],['two minute warning','warning'],['2-minute warning','warning'],
 ['two-minute timeout','warning'],['end period','end-period'],['end of period','end-period'],['end of quarter','end-period'],
 ['end of half','end-half'],['end of regulation','end-regulation'],['end of game','end-game'],
 ['period start','start-period'],['start of period','start-period'],['start of overtime','start-period']]);
const puntTypes=new Set(['punt','punt return','blocked punt','punt blocked','muffed punt recovery (opponent)','muffed punt recovery (own)','punt downed','punt out of bounds','punt fair catch','punt touchback']);
const kickoffTypes=new Set(['kickoff','kickoff return','kickoff return (offense)','kick return','onside kick','onside kickoff','onside kick recovery','kickoff out of bounds','kickoff touchback','kickoff fair catch','muffed kickoff recovery (own)','muffed kickoff recovery (opponent)','free kick','safety kick']);
const handoffTypes=new Set(['fumble','sack opp fumble recovery','sack own fumble recovery','sack','rush']);
const pickTypes=new Set(['interception']);
const branchLabels={
 penalty:'Penalty flag',declined:'Penalty declined',offsetting:'Offsetting penalties','no-play':'No play',review:'Replay review',upheld:'Ruling stands',overturned:'Ruling overturned',
 warning:'Two-minute warning','end-period':'End of quarter','end-half':'End of half','end-regulation':'End of regulation','end-game':'End of game','start-period':'Start of period',
 kneel:'Quarterback kneel',spike:'Clock spike',downs:'Turnover on downs',safety:'Safety',interception:'Interception',fumble:'Loose ball',
 'blocked-punt':'Blocked punt','blocked-field-goal':'Blocked field goal','blocked-extra-point':'Blocked extra point',muff:'Muffed kick',onside:'Onside kick',
 downed:'Downed kick','out-of-bounds':'Kick out of bounds','fair-catch':'Fair catch',touchback:'Touchback',return:'Kick return',
 'try-pass':'Two-point pass attempt','try-run':'Two-point run attempt','try-defense':'Defensive conversion',
};
const signals=new Set(['penalty','declined','offsetting','no-play','review','upheld','overturned','warning','end-period','end-half','end-regulation','end-game','start-period','safety','downs','try-defense']);
const chooseTeam=(g,id)=>g.teams?.find(t=>String(t.id)===String(id??''));
const withPoint=(p,team)=>p&&team&&String(p.teamId)===String(team.id)&&Number.isFinite(p.x)&&p.x>=0&&p.x<=100?p.x:null;

// An allowlisted type or a narrow provider phrase in the correct type family
// selects a scene. Raw prose cannot turn arbitrary rows into motion.
export function footballCallPlan(g,p,{context=null,verifiedOutcome=false}={}){
 if(!['NFL','NCAAF'].includes(g?.league)||g.teams?.length!==2||!p?.id||!context||p.retracted||p.cancelled||p.footballCallCancelled)return null;
 const type=typed(p),text=String(p.text??'').split('**')[0].trim();
 const invalid=Boolean(p.noPlay||p.overturned||p.footballCallNoPlay||corrected.test(text)||dead.test(text));
 const penaltyType=/^(?:penalty|penalties|flag|penalty declined|offsetting penalties)$/.test(type);
 const exact=g.liveDetails?.scoringContext?.gameId===g.id&&g.liveDetails.scoringContext.startsAt===g.startsAt;
 const clausePenalty=flagged.test(text)||/\bpenalt(?:y|ies)\b/i.test(String(p.text??'').split('**').slice(1).join(' ** '));
 const scored=Boolean(p.scoringType==='touchdown'||p.scoringPlay||p.footballCallScoring);
 let branch,variant,actor=chooseTeam(g,p.teamId)||chooseTeam(g,p.start?.teamId);
 const defender=g.teams?.find(t=>t!==actor);
 const review=reviewType.test(type)||reviewText.test(text);
 if(review&&(!scored||invalid)){
  branch=corrected.test(text)||p.overturned||type==='ruling overturned'?'overturned':/\b(?:upheld|stands|confirmed)\b/i.test(text)||type==='ruling stands'?'upheld':'review';
 }else if((penaltyType&&(p.footballCallPenalty||p.isPenalty||flagged.test(text)))||(!scored&&clausePenalty&&!/^penalty accepted[.!]?$/i.test(text))){
  branch=/\boffset(?:ting)?\b/i.test(type+' '+text)?'offsetting':/\bdeclined\b/i.test(type+' '+text)?'declined':'penalty';
  variant=invalid&&!corrected.test(text)?'no-play':null;
 }else if(/^(?:no play|dead ball|dead-ball|false start|delay of game|inadvertent whistle)$/.test(type))branch='no-play';
 else if(clockTypes.has(type)&&!invalid&&!scored)branch=clockTypes.get(type);
 else if(type==='timeout'&&/^two[- ]minute (?:timeout|warning)\b/i.test(text)&&!invalid&&!scored)branch='warning';
 else if((type==='safety'||p.footballCallSafety)&&!invalid&&!flagged.test(text)&&(p.footballCallScoring===true||p.scoringPlay===true))branch='safety';
 else if(!invalid&&!flagged.test(text)&&p.scoringType!=='touchdown'){
  if(!scored&&(/^(?:qb |quarterback )?kneel(?: down)?$/.test(type)||/^(?:rush|run)$/.test(type)&&/\b(?:kneel(?:s|ed| down)|takes? a knee)\b/i.test(text)))branch='kneel';
  else if(!scored&&(/^(?:qb |clock )?spike$/.test(type)||type==='pass incompletion'&&/\b(?:spike[sd]? the ball|incomplete,\s*spike)\b/i.test(text)))branch='spike';
  else if(!scored&&(type==='turnover on downs'||p.footballDownsTurnover===true||/^(?:rush|pass incompletion|pass reception|sack)$/.test(type)&&/\bturnover on downs\b/i.test(text)))branch='downs';
  else if(!scored&&/^(?:blocked field goal)$/.test(type))branch='blocked-field-goal';
  else if(!scored&&/^(?:blocked extra point|blocked pat)$/.test(type))branch='blocked-extra-point';
  else if(!scored&&exact&&!p.surfaceOutcome&&!p.footballCallPenalty&&!verifiedOutcome&&pickTypes.has(type)&&/\bintercept(?:ed|ion)\b/i.test(text))branch='interception';
  else if(!scored&&exact&&!p.surfaceOutcome&&!p.footballCallPenalty&&!verifiedOutcome&&handoffTypes.has(type)&&/\bfumbl(?:e[sd]?|ing)\b/i.test(text)){
   // Do not infer recovery from a fumble: it may go out of bounds or be
   // mislabelled. A recovery is already covered by the verified planner.
   branch='fumble';
  }else if(!scored&&type==='kickoff return touchdown'&&p.footballCallNonScore&&/\bonside\b/i.test(text)){branch='onside';variant='kickoff';
  }else if(!scored&&(puntTypes.has(type)||kickoffTypes.has(type))){
   const punt=puntTypes.has(type);
   if(/^(?:blocked punt|punt blocked)$/.test(type))branch='blocked-punt';
   else if(/^muffed /.test(type)||/\bmuff(?:s|ed|ing)?\b/i.test(text))branch='muff';
   else if(/^onside /.test(type)||/\bonside\b/i.test(text))branch='onside';
   else if(/\bdowned\b/i.test(type+' '+text))branch='downed';
   else if(/\bout of bounds\b/i.test(type)||/\b(?:punt(?:s|ed)?|kick(?:s|ed|off)?)\b[^.!?]{0,85}\bout of bounds\b/i.test(text)&&!/\b(?:return(?:s|ed)? (?:for )?\d+|(?:ran|pushed) out of bounds)\b/i.test(text))branch='out-of-bounds';
   else if(!p.kickOutcome){
    if(/\bfair catch\b/i.test(type+' '+text))branch='fair-catch';
    else if(/\btouchback\b/i.test(type+' '+text))branch='touchback';
    else if(/^(?:punt return|kickoff return(?: \(offense\))?|kick return)$/.test(type)||/\breturns? (?:for )?\d+ (?:yds|yards)\b/i.test(text))branch='return';
   }
   if(branch)variant=punt?'punt':'kickoff';
  }else if(/^(?:defensive (?:two[ -]point|2[ -]point) (?:conversion|return)|conversion return|pat return)$/.test(type))branch='try-defense';
  else if(/^(?:two[ -]point|2[ -]point) (?:pass|rush|run)(?: (?:attempt|good|failed|no good))?$/.test(type)&&!(p.footballTry?.source==='espn-standalone'&&p.footballTry.gameId===g.id&&p.footballTry.startsAt===g.startsAt&&p.footballTry.playId===String(p.id))){
   branch=/\bpass\b/.test(type)?'try-pass':'try-run';
  }
 }
 if(!branch)return null;
 const signal=signals.has(branch);
 const label=branchLabels[branch]+(variant==='no-play'?' · No play':'');
 const anchor=['kneel','spike'].includes(branch)?withPoint(p.start,actor):null;
 const direction=actor&&actor===g.teams[1]?-1:1;
 const colour=safeTeamColor(actor?.color,'#7f9ca9'),other=safeTeamColor(defender?.color,'#a7aeb1');
 const call={branch,variant:variant??null,signal,label,anchor,direction,colour,other,periodBreak:clockTypes.has(type)};
 const playId=String(p.id);
 return {kind:'football-call',football:true,key:JSON.stringify([context,playId]),signature:JSON.stringify([call,p.revision,p.text]),context,playId,play:p,duration:1900,call,caption:label+' · illustrative cue'};
}

const ball='<path d="M-8-2h3v-2H5v2h3v4H5v2H-5V2h-3Z" fill="#bc7947" stroke="#fff0ca" stroke-width="1.5"/><path d="M-3 0h6" stroke="#fff0ca"/>';
const burst='<path d="M-10-8l-8-5m10 13h-10m26-8 8-5M9 0h10M0-12v-9" stroke="#f6e5a3" stroke-width="3" fill="none"/>';
const ref='<g shape-rendering="crispEdges"><path fill="#111b22" d="M-13-21h26v29h-4v17h-8V9h-2v16h-8V8h-4zM-8-35H7v4h4v12H-9v-12h1Z"/><path fill="#edbb91" d="M-6-28H8v9H-6z"/><path fill="#f3f4eb" d="M-9-32h3v-4h12v3h4v4h-19zM-11-19h22V5h-22zM-10 23H0v4h-10zM0 23h10v4H0z"/><path fill="#192329" d="M-8-19h4V5h-4zm7 0h4V5h-4zm7 0h4V5H6z"/><path fill="#47616b" d="M5-24h7v3H5z"/></g>';
const arms=(a,b)=>'<path d="'+a+' '+b+'" stroke="#142129" stroke-width="8" fill="none"/><path d="'+a+' '+b+'" stroke="#eef1e6" stroke-width="4" fill="none"/>';
const prop=(name,x,y,art)=>`<g transform="translate(${x} ${y})"><g class="fb-call-${name}">${art}</g></g>`;
function official(c){
 const {branch}=c;
 let pose=arms('M-11-15l-10 14','M11-15l12-8'),props='';
 if(['penalty','declined','offsetting'].includes(branch)){
  pose=branch==='declined'?arms('M-11-15l-17-1','M11-15l17-1'):arms('M-11-15l-8 14','M11-15l12-15');
  props=prop('flag',21,-29,'<path fill="#745321" d="M-4-3h12v13H-4z"/><path fill="#ffdf58" d="M-3-5h8v4h4v7H-3z"/>');
  if(branch==='offsetting')props+=prop('flag second',-18,-28,'<path fill="#ffd543" d="M-4-4h9v4h3v7H-4z"/>');
 }
 if(branch==='safety')pose=arms('M-11-15l-5-13 13-16','M11-15l5-13-13-16');
 if(branch==='no-play')pose=arms('M-11-15l18 9','M11-15l-18 9');
 if(branch==='downs')pose=arms('M-11-15l-12-1','M11-15l19-1');
 if(['review','upheld','overturned'].includes(branch)){
  pose=arms('M-11-15l-8-9 10-6','M11-15l9 10');
  const mark=branch==='upheld'?'M-9 0l6 7L10-7':branch==='overturned'?'M-10-3h17l-5-5M8 4H-9l5 5':'M-9-7h18v14H-9zM-5 4h10';
  props=prop('screen',54,-9,`<path d="M-18-14h36v28h-36z" fill="#17252d" stroke="#a9c7c5" stroke-width="2"/><path d="${mark}" stroke="#fbe69d" stroke-width="2.5" fill="none"/>`);
 }
 if(branch==='warning'||c.periodBreak)props=prop('clock',49,-11,`<circle r="14" fill="#1b3537" stroke="#e3f0df" stroke-width="2"/><path d="M0-8v8h7" stroke="#f7df86" stroke-width="3" fill="none"/>`);
 if(!props)props=prop('whistle',18,-28,burst);
 return `<g transform="translate(400 133)"><g class="fb-call-ref">${ref}${pose}</g>${props}</g>`;
}
const at=(x,y,d,inner)=>`<g transform="translate(${x} ${y}) scale(${d} 1)">${inner}</g>`;
function field(c){
 const d=c.direction,branch=c.branch;
 const art=(kind,color=c.colour)=>renderFootballPlayer(color,kind);
 const main=(pose,cls='actor')=>`<g class="fb-call-${cls}">${art(pose)}</g>`;
 const x=c.anchor===null?400:Math.min(635,Math.max(165,100+6*c.anchor));
 const loose=(x=18,y=-22)=>prop('ball',x,y,ball);
 if(branch==='kneel')return at(x,133,d,`${main('idle','kneel-ready')}${main('kneel','kneel-down')}${prop('tick',35,-3,'<path d="M-10 5h20" stroke="#f2e3a4" stroke-width="2"/>')}`);
 if(branch==='spike')return at(x,133,d,main('throw-follow')+loose(21,-19));
 if(branch==='interception'){
  return at(400,134,d,`<g transform="translate(-80 0)">${main('throw-follow')}</g><g transform="translate(51 0) scale(-1 1)"><g class="fb-call-other">${art('catch-ready',c.other)}</g></g>${loose(-52,-23)}`);
 }
 if(branch==='fumble')return at(400,134,d,main('ball-lost')+loose(22,-12)+prop('spark',42,24,burst));
 if(branch==='try-pass'||branch==='try-run'){
  return at(400,132,d,main(branch==='try-pass'?'throw-follow':'run')+(branch==='try-pass'?loose(23,-20):'')+prop('tick',72,17,'<path d="M0-45v68" stroke="#f2e3a4" stroke-dasharray="4 4" stroke-width="2"/>'));
 }
 const blocked=branch.startsWith('blocked'),land=branch==='onside'?38:branch==='muff'?77:branch==='touchback'?112:branch==='out-of-bounds'?91:101;
 const pose=branch==='fair-catch'?'fair-catch':branch==='downed'?'recover-ready':branch==='muff'?'catch-ready':'idle';
 const receiver=branch!=='touchback'&&branch!=='out-of-bounds';
 return at(400,137,d,`<g transform="translate(-84 0)">${main('field-goal','kicker')}</g>${receiver?`<g transform="translate(${blocked?-24:land} 0) scale(-1 1)"><g class="fb-call-other">${art(blocked?'celebrate':pose,c.other)}</g></g>`:''}${prop('ball',-60,-3,ball)}${blocked?prop('spark',-24,-22,burst):''}${branch==='out-of-bounds'?prop('tick',97,25,'<path d="M-20 8h40" stroke="#f2e3a4" stroke-dasharray="4 4" stroke-width="2"/>'):''}`);
}
export function renderFootballCallScene(plan){
 const c=plan.call;
 return `<g class="surface-retro-layer football-call-scene" data-surface-retro="${esc(plan.key)}" data-surface-retro-signature="${esc(plan.signature)}" data-retro-kind="football-call" data-football-call="${c.branch}" data-football-call-variant="${c.variant??''}" data-football-location="${c.anchor===null?'schematic':'reported-snap'}" aria-label="${esc(plan.caption)}">${c.signal?official(c):field(c)}</g>`;
}
