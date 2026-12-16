import {footballCallPlan} from './football-call-scenes.mjs';
import {validProjectedLineup,watchStarterIds,basketballPositionAbbr,lineupPositionKind} from './projected-lineups.mjs';
import {renderBoxingBoutPanel,renderBoxingMatchupPreview} from './boxing-view.mjs';
import {basketballClock,basketballWatchPlayer,isBasketball,renderBasketballCourt} from './basketball.mjs';
import {renderRinkNets,renderRinkFaceoffDots,rinkFaceoffDot} from './rink-geometry.mjs';
import {surfacePlay,renderSurfacePlay,footballTimeoutPlan,surfacePlayContext} from './surface-retro.mjs';
import {footballKick,renderRetroKick,retroCheerleader,renderRetroHalftime} from './football-retro.mjs';
import {surfaceBreak,renderFullIceZamboni,renderRetroIceSweeper,postgameSkaterKey,renderRetroHockeySkater} from './surface-breaks.mjs';
import {validPositionSeasonLeaders,positionWatchRows} from './position-season-leaders.mjs';
import {currentOffenseRedZone} from './field-status.mjs';
import {renderStatComparison,comparisonColors} from './stat-comparison.mjs';
import {safeHeadshot,safeTeamLogo,safeTeamColor} from './images.mjs';
import {getPlayReplay} from './play-replay.mjs';
import {renderUfcSurface} from './ufc-surface.mjs';
import {renderUfcMatchupPreview} from './ufc-preview-view.mjs';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const short=value=>String(value||'').slice(0,8);
const initials=name=>String(name||'?').trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('');
function portrait(player,large=false){const src=safeHeadshot(player?.image);return `<span class="player-photo ${large?'large-player-photo':''} ${src?'has-photo':''}">${src?`<img src="${esc(src)}" alt="" referrerpolicy="no-referrer" decoding="async">`:''}<span class="player-initials">${esc(initials(player?.name))}</span></span>`;}
const teamFor=(game,id)=>game.teams.find(t=>t.id===id);
const svgText=(x,y,text,extra='')=>`<text x="${x}" y="${y}" ${extra}>${esc(text)}</text>`;
const homeTeam=game=>(game.teams||[]).find(t=>t.homeAway==='home');
const isRams=team=>String(team?.code||'').toUpperCase()==='LAR'||String(team?.name||'').toUpperCase()==='LOS ANGELES RAMS';
function surfaceLogo(team,x,y,width,height,{rotate=0,ice=false,ramsYellow=false}={}){
  const src=safeTeamLogo(team?.logo),label=short(team?.code||'HOME');
  const transform=rotate?` transform="rotate(${rotate} ${x+width/2} ${y+height/2})"`:'';
  return `<g class="surface-brand ${ice?'ice-brand':'endzone-brand'}"${transform} aria-label="${esc(team?.name||'Home team')}"><text class="surface-brand-fallback" x="${x+width/2}" y="${y+height/2+5}" text-anchor="middle" fill="${ramsYellow?'#ffd100':ice?'#365864':'#f4f8f1'}" font-size="${ice?18:16}" font-weight="800">${esc(label)}</text>${src?`<foreignObject${ramsYellow?' class="endzone-rams-yellow"':''} x="${x}" y="${y}" width="${width}" height="${height}"><div xmlns="http://www.w3.org/1999/xhtml" class="surface-brand-frame"><img class="surface-brand-image" src="${esc(src)}" alt="" referrerpolicy="no-referrer" decoding="async"></div></foreignObject>`:''}</g>`;
}
const fieldX=p=>100+p.x*6;
const coordinate=n=>Math.round(n*100)/100;
const luminance=hex=>hex.slice(1).match(/../g).map(h=>parseInt(h,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0);
function paintContrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
function endzoneTeams(game){
 const teams=game.teams||[],home=teams.filter(t=>t.homeAway==='home'),away=teams.filter(t=>t.homeAway==='away');
 if(home.length!==1)return [null,null];
 // The source's designated home side still labels scoreboards at many neutral venues.
 // Split paint only on an explicit neutral competition, not from venue or playoff text.
 return game.neutralSite===true&&teams.length===2&&away.length===1&&String(away[0].id)!==String(home[0].id)?
  [away[0],home[0]]:[home[0],home[0]];
}
function endzoneStyle(team,league){
 const palette=team?.celebrationPalette;
 const primary=safeTeamColor(team?.color,'#244331').toLowerCase();
 const verified=palette?.source==='espn-scoreboard'&&String(palette.teamId)===String(team?.id)&&safeTeamColor(palette.primary,'').toLowerCase()===primary;
 const paint=league==='NFL'&&team?.code==='PIT'?'#20242a':luminance(primary)<.01?'#20242a':primary;
 const cream='#fff3cf',ink='#171c21',letter=paintContrast(paint,cream)>=4.5?cream:paintContrast(paint,ink)>=4.5?ink:paintContrast(paint,'#ffffff')>=4.5?'#ffffff':'#000000';
 const secondary=league==='NFL'&&team?.code==='PIT'?'#efb844':verified?safeTeamColor(palette.secondary,'').toLowerCase():'';
 return {paint,letter,stripe:secondary&&paintContrast(paint,secondary)>=3?secondary:letter};
}
function endzoneLabel(team,league){
 if(!team)return 'HOME';
 const meta=team.headerName,valid=meta&&String(meta.teamId)===String(team.id)&&meta.league===league&&meta.fullName===team.name&&['espn-scoreboard','espn-catalog'].includes(meta.source);
 const clean=x=>typeof x==='string'?x.trim().replace(/\s+/g,' ').toUpperCase():'';
 const code=clean(team.code);
 const values=[valid?(league==='NCAAF'?meta.location:meta.nickname):'',clean(team.name),code];
 return values.map(clean).find(x=>x.length<=14&&/^[\p{L}\p{N}][\p{L}\p{N} .'&-]*$/u.test(x))||'HOME';
}
function endzonePaint(team,side,league){
 const {paint,stripe}=endzoneStyle(team,league),left=side==='left',x=left?46:754;
 const shape=left?'M40 38Q40 28 50 28H100V254H50Q40 254 40 244Z':'M700 28H750Q760 28 760 38V244Q760 254 750 254H700Z';
 return `<g data-endzone-paint="${side}" aria-hidden="true"><path d="${shape}" fill="${paint}"/><path d="M${x} 44V238" stroke="${stripe}" stroke-width="2.5" opacity=".9"/></g>`;
}
function endzoneBrand(team,side,league){
 const x=side==='left'?70:730,angle=side==='left'?-90:90;
 const name=endzoneLabel(team,league),hasLogo=Boolean(safeTeamLogo(team?.logo));
 const letter=endzoneStyle(team,league).letter;
 // Size the complete group in SVG units, leaving space on both sides.
 // Tighten only long labels and never enlarge small labels to a fixed width.
 const weights=[...name].reduce((sum,c)=>sum+(c===' '?0.38:/[I1.'-]/.test(c)?0.38:/[MW]/.test(c)?.91:.68),0);
 const textMax=hasLogo?150:182, font=name.length<=8?29:Math.max(19,Math.min(28,Math.floor((textMax-name.length*1.5)/weights)));
 const width=Math.min(textMax,Math.ceil(weights*font+name.length*1.5));
 const gap=hasLogo?9:0, logoSize=hasLogo?30:0, start=-(width+gap+logoSize)/2;
 const mark=hasLogo?surfaceLogo(team,start,-15,30,30,{ramsYellow:isRams(team)}):'';
 return `<g class="endzone-lockup" data-endzone-side="${side}" data-endzone-team="${esc(team?.id??'')}" transform="translate(${x} 142) rotate(${angle})">${mark}<text class="endzone-wordmark" x="${start+logoSize+gap+width/2}" y="${font*.34}" text-anchor="middle" fill="${letter}" font-family="system-ui,sans-serif" font-size="${font}" font-weight="900" letter-spacing="1.5" textLength="${width}" lengthAdjust="spacingAndGlyphs">${esc(name)}</text></g>`;
}
function replayCallout(replay,game,animate){
  if(!replay.playId&&!replay.play?.text)return '';
  const player=replay.player,colour=safeTeamColor(teamFor(game,replay.teamId||replay.play?.teamId)?.color);
  return `<div class="replay-callout ${animate&&replay.eligible?'replay-callout-enter':''}" style="--replay-color:${colour}"><span class="replay-type">${esc(replay.title||'Reported play')}</span><span class="replay-identity">${player?`${portrait(player)}<span class="replay-person"><strong>${esc(player.name)}</strong><small>${esc(player.role?player.role.replace(/[-_]/g,' '):'Reported participant')}</small></span>`:`<strong>${esc(replay.state==='no-play'?'No play movement':replay.type==='turnover'?'Possession changed':replay.kind==='rink'&&!replay.event?'Location not supplied':'Latest reported play')}</strong>`}</span>${Number.isFinite(replay.gain)?`<span class="replay-gain"><b data-replay-gain="${replay.gain}">${replay.gain>0?'+':''}${replay.gain}</b><small>YDS</small></span>`:''}</div>`;
}
// Remove only an exact repeated source clock from the secondary live cue.
// Keep sport-specific situation/break text, and leave unknown/mismatched facts alone.
// Some ESPN basketball frames provide tenths only in the exact clock-and-period label.
function basketballGameCue(game){
 const detail=String(game?.detail||'').trim(),period=String(game?.period||'');
 const m=/^([^–—-]+?)\s*[-–—]\s*(.+)$/.exec(detail);
 const n=/^([QH])(\d+)$/.exec(period);
 const quarter=n&&new RegExp('^'+n[2]+'(?:st|nd|rd|th)? '+(n[1]==='Q'?'quarter':'half')+'$','i');
 const matched=m&&(quarter?.test?.(m[2])||period==='OT'&&/^overtime$/i.test(m[2])||/^\d+OT$/.test(period)&&m[2].replace(/\s+/g,'').replace(/(?:st|nd|rd|th)?overtime$/i,'OT')===period);
 const declared=basketballClock(game?.clock),fromDetail=matched?basketballClock(m[1]):'';
 return {clock:declared||fromDetail,hide:Boolean(fromDetail&&(!declared||declared===fromDetail))};
}
export function featuredGameClock(game){
 return game?.status==='inprogress'&&isBasketball(game.league)?basketballGameCue(game).clock:game?.clock||'';
}
export function featuredGameDetail(game){
  const detail=String(game?.detail||game?.statusLabel||'');
  if(game?.status==='inprogress'&&isBasketball(game.league)&&basketballGameCue(game).hide)return '';
  if(!['NHL','NFL','NCAAF'].includes(game?.league)||game?.status!=='inprogress')return detail;
  const clock=String(game.clock||'').trim();
  if(!/^\d{1,2}:\d{2}(?:\.\d+)?$/.test(clock))return detail;
  const escaped=clock.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const prefix=new RegExp('^'+escaped+'\\s*(?:[-–—·•|]\\s*|\\s+)(.+)$');
  const suffix=new RegExp('^(.+?)\\s*[-–—·•|]\\s*'+escaped+'$');
  const trimmed=detail.trim(),match=prefix.exec(trimmed)||suffix.exec(trimmed);
  if(match)return match[1].trim();
  if(trimmed===clock)return String(game.statusLabel&&game.statusLabel!==clock?game.statusLabel:game.period||'');
  return detail;
}
// Suppress only a period/quarter fact already expressed by the visible cue.
// Football down-and-distance and UFC round/finish facts remain independent.
export function featuredPeriodLabel(game){
  const label=String(game?.period||'VS');
  if(game?.status!=='inprogress'||!['NHL','NFL','NCAAF'].includes(game?.league))return label;
  const detail=featuredGameDetail(game).trim().toLowerCase(),hockey=game.league==='NHL';
  const numbered=new RegExp('^'+(hockey?'P':'Q')+'([1-9]\\d*)$','i').exec(label.trim());
  if(numbered){
    const n=Number(numbered[1]),unit=hockey?'period':'quarter';
    if(new RegExp('^(?:end of (?:the )?)?'+n+'(?:st|nd|rd|th)? '+unit+'$').test(detail))return '';
    const overtime=n-(hockey?3:4);
    if(overtime>0&&(detail===(overtime===1?'overtime':overtime+' overtime')||detail===overtime+({1:'st',2:'nd',3:'rd'}[overtime]||'th')+' overtime'))return '';
    if(hockey&&n===5&&detail==='shootout')return '';
  }
  if(/^OT$/i.test(label)&&detail==='overtime'||/^SO$/i.test(label)&&detail==='shootout')return '';
  return label;
}
export function isNflHalftime(game){
  return game?.league==='NFL'&&surfaceBreak(game)?.kind==='halftime';
}
export function persistentFootballField(game,override){
  const state=override===undefined?game?.liveDetails?.fieldState:override;
  const empty={spot:null,lineOfScrimmage:null,firstDown:null,phase:'unknown',label:'Ball spot not supplied'};
  if(!['NFL','NCAAF'].includes(game?.league))return empty;
  const breakState=game.status!=='inprogress'||/(?:HALFTIME|END_PERIOD|END_OF_PERIOD|SUSPENDED|DELAYED)/i.test(game.scheduleStatus||'')||/^(?:halftime|end of (?:quarter|period|half)|suspended|delayed)/i.test(game.statusLabel||'');
  if(breakState&&!state?.allowQuarterHold||state?.phase==='break')return {...empty,phase:'break',label:'Play paused'};
  if(game.statsStale||game.scoreboardStale)return {...empty,label:'Waiting for a fresh ball spot'};
  if(!state||String(state.gameId||'')!==String(game.id||'')||!game.id)return empty;
  const phase=['scrimmage','special-teams'].includes(state.phase)?state.phase:'unknown';
  const label=phase==='special-teams'?'Special teams · '+(state.spot?'reported ball spot':'ball spot not supplied'):state.label||empty.label;
  const p=state.spot,index=(game.teams||[]).findIndex(t=>t.id===p?.teamId);
  if(!p||typeof p.x!=='number'||!Number.isFinite(p.x)||p.x<0||p.x>100||index<0||index>1)return {...empty,phase,label};
  const result={spot:p,lineOfScrimmage:null,firstDown:null,phase,label};
  if(phase==='scrimmage'&&Number.isInteger(state.down)&&state.down>=1&&state.down<=4){
    result.lineOfScrimmage=p.x;
    if(typeof state.distance==='number'&&Number.isFinite(state.distance)&&state.distance>=0&&state.distance<=100){const target=p.x+(index===0?1:-1)*state.distance;if(target>=0&&target<=100)result.firstDown=target;}
  }
  return result;
}
function persistentFootballMarks(state,{held=false}={}){
  if(!state.spot)return '';
  let marks='';
  if(state.lineOfScrimmage!==null)marks+=`<path class="line-of-scrimmage" d="M${100+state.lineOfScrimmage*6} 34V248" stroke="#9bc8ff" stroke-width="2" opacity=".8"/>`;
  if(state.firstDown!==null)marks+=`<path class="first-down-line" d="M${100+state.firstDown*6} 34V248" stroke="#f4d77c" stroke-width="3" stroke-dasharray="6 4"/>`;
  return marks+`<g class="reported-ball persistent-football-ball" transform="translate(${fieldX(state.spot)} 142)" aria-label="${held?'Last reported ball spot':'Reported ball spot'}"><ellipse rx="12" ry="8" fill="#b96636" stroke="#fff0ce" stroke-width="2"/><path d="M-6 0h12m-9-3v6m3-6v6m3-6v6" stroke="#fff3dc" stroke-width="1.4"/></g>`;
}
// Original, small SVG characters: no downloaded GIFs or external media.
function breakDecoration(state,home){
  if(!state)return '';
  const colour=safeTeamColor(home?.color,'#d94d5e');
  const zamboni=state.kind==='intermission'?renderFullIceZamboni():'';
  const cheerleaders=[268,334,400,466,532].map((x,i)=>`<g transform="translate(${x} 153)"><path d="M-16 22h32v4h-32Z" fill="#122b19" opacity=".3"/>${retroCheerleader(colour,i)}</g>`).join('');
  return `<g class="surface-break-decoration${state.kind==='halftime'?' football-break-scene':''}" data-surface-break="${esc(state.key)}" aria-hidden="true"${state.kind==='intermission'?' clip-path="url(#rink-bounds)"':''}><g class="break-cast">${state.kind==='intermission'?zamboni:cheerleaders}</g></g>`;
}
function hockeyAccent(type,tint){
  if(type==='blocked'||type==='hit')return `<path class="hockey-impact" d="M-17-5l9 1-3-11 11 9 8-11-1 13 13-1-9 9 9 8-14-2-1 11-7-10-10 7 4-12-11-1Z" fill="none" stroke="${tint}" stroke-width="2.5"/>`;
  if(type==='faceoff')return `<path class="hockey-faceoff-cross" d="M-25 0h10M15 0h10M0-25v10M0 15v10" stroke="${tint}" stroke-width="2.5"/><circle class="hockey-drop" r="5" fill="#20313a"/>`;
  if(['shot','missed','goal'].includes(type))return `<g class="hockey-ice-spray" fill="#fff" stroke="${tint}" stroke-width=".7">${[[-21,-10],[-9,-23],[12,-19],[24,-3],[15,18],[-13,20]].map(([x,y])=>`<path d="M${x} ${y-3}l3 5h-6Z"/>`).join('')}</g>`;
  return '';
}
export function renderSurface(game,{animate=false,confirmedScore=false,strikeHighlights=[],withCallout=true,footballState,hockeyGoalPlan,resumePlayer,standbyArt,tvProfile=false}={}) {
  if(isBasketball(game.league))return renderBasketballCourt(game,{animate,tvProfile});
  if(game.league==='UFC')return renderUfcSurface(game,{strikeHighlights});
  const details=game.liveDetails||{},surface=details.surface||{},teams=game.teams||[],kind=surface.kind||(['NFL','NCAAF'].includes(game.league)?'football':game.league==='NHL'?'rink':'octagon');
  const sketch=hockeyGoalPlan||resumePlayer||surfacePlay(game,{confirmedGoal:confirmedScore});
  // Clearing a prior scrimmage series for a kick must not erase that kick's
  // own reported-start pose. The held ball/first-down markers stay cleared.
  const breakState=surfaceBreak(game),halftime=breakState?.kind==='halftime',intermission=breakState?.kind==='intermission',replay=getPlayReplay(game),retro=footballState?.suppressReplay&&!['kick','kick-story','field-goal','extra-point','interception','fumble','football-timeout','football-call'].includes(sketch?.kind)?null:sketch,fieldState=persistentFootballField(game,footballState),hasFieldState=footballState!==undefined||Object.hasOwn(details,'fieldState'),fieldBlocked=kind==='football'&&(fieldState.phase==='break'||game.statsStale||game.scoreboardStale||(hasFieldState&&String(details.fieldState?.gameId||'')!==String(game.id||''))),playAnimate=animate&&!retro&&!footballState?.suppressReplay&&replay.eligible&&!breakState&&!game.statsStale&&!game.scoreboardStale&&!game.displayFrozen&&!fieldBlocked;
  const goalLight=kind==='rink'&&retro?.kind!=='goal'&&confirmedScore&&replay.type==='goal'&&game.status==='inprogress'&&!breakState&&!game.statsStale&&!game.scoreboardStale&&!game.displayFrozen;
  const home=homeTeam(game);
  const defs=`<defs><linearGradient id="pitch-shade" x2="0" y2="1"><stop stop-color="#3f7d43"/><stop offset="1" stop-color="#285c33"/></linearGradient><linearGradient id="ice-shade" x2="0" y2="1"><stop stop-color="#f6fcff"/><stop offset="1" stop-color="#c8e2e8"/></linearGradient><clipPath id="rink-bounds"><rect x="45" y="30" width="710" height="224" rx="90"/></clipPath></defs>`;
  let drawing;
  if(kind==='football') {
    const [leftBrand,rightBrand]=endzoneTeams(game);
    const start=replay.start,end=replay.end,stroke=safeTeamColor(teamFor(game,replay.teamId||start?.teamId)?.color);
    let marks='';
    if(start&&replay.lineOfScrimmage!==null&&replay.lineOfScrimmage!==undefined)marks+=`<path class="line-of-scrimmage" d="M${fieldX(start)} 34V248" stroke="#9bc8ff" stroke-width="2" opacity=".8"/>`;
    if(Number.isFinite(replay.firstDown))marks+=`<path class="first-down-line" d="M${100+replay.firstDown*6} 34V248" stroke="#f4d77c" stroke-width="3" stroke-dasharray="6 4"/>`;
    if(replay.canMove&&start&&end&&!retro){
      const sx=fieldX(start),ex=fieldX(end),delta=ex-sx,pass=replay.type==='pass',d=pass?`M${sx} 142 Q${coordinate((sx+ex)/2)} 48 ${ex} 142`:`M${sx} 142 C${coordinate(sx+delta*.24)} 142 ${coordinate(sx+delta*.42)} 111 ${coordinate(sx+delta*.6)} 124 S${coordinate(ex-delta*.1)} 142 ${ex} 142`;
      marks+=`<path class="illustrative-route route-${esc(replay.type)}" data-replay-path d="${d}" pathLength="1" fill="none" stroke="${stroke}" stroke-width="5" stroke-linecap="round"/><circle class="reported-start" cx="${sx}" cy="142" r="5" fill="#ebf3e9"/><circle class="reported-end" cx="${ex}" cy="142" r="13" fill="none" stroke="${stroke}" stroke-width="2"/><g class="reported-ball" data-replay-marker transform="translate(${ex} 142)"><ellipse rx="12" ry="8" fill="#b96636" stroke="#fff0ce" stroke-width="2"/><path d="M-6 0h12m-9-3v6m3-6v6m3-6v6" stroke="#fff3dc" stroke-width="1.4"/></g>`;
    }else{
      if(start)marks+=`<circle class="reported-start static-endpoint" cx="${fieldX(start)}" cy="142" r="7" fill="#ebf3e9"/>`;
      if(end)marks+=`<circle class="reported-end static-endpoint" cx="${fieldX(end)}" cy="142" r="10" fill="none" stroke="#f4d77c" stroke-width="3"/>`;
    }
    if(hasFieldState&&!playAnimate)marks=persistentFootballMarks(fieldState,{held:footballState?.held===true});
    if(fieldBlocked)marks='';
    drawing=`<rect x="40" y="28" width="720" height="226" rx="10" fill="url(#pitch-shade)" stroke="#c2d8b9" stroke-width="2"/>${Array.from({length:10},(_,i)=>`<rect x="${100+i*60}" y="28" width="60" height="226" fill="${i%2?'#6b9f63':'#2b683a'}" opacity=".22"/>`).join('')}${standbyArt?'':endzonePaint(leftBrand,'left',game.league)+endzonePaint(rightBrand,'right',game.league)}${Array.from({length:11},(_,i)=>`<path d="M${100+i*60} 28V254" stroke="#d1e1ce" opacity="${i===0||i===10?.85:.3}"/>${i>0&&i<10?svgText(100+i*60,62,String(Math.min(i,10-i)*10),'text-anchor="middle" fill="#d6e4d8" font-size="14"')+svgText(100+i*60,236,String(Math.min(i,10-i)*10),'text-anchor="middle" fill="#d6e4d8" font-size="14"'):''}`).join('')}${Array.from({length:49},(_,i)=>`<path d="M${112+i*12} 103v7m0 62v7" stroke="#d0dfce" opacity=".4"/>`).join('')}${standbyArt?'':endzoneBrand(leftBrand,'left',game.league)+endzoneBrand(rightBrand,'right',game.league)}${halftime?'':marks}${!fieldBlocked||retro?.call?.periodBreak?renderSurfacePlay(game,{plan:retro}):''}${breakDecoration(breakState,home)}`;
  } else if(kind==='rink') {
    const event=replay.event,located=event&&Number.isFinite(event.x)&&Math.abs(event.x)<=100&&Number.isFinite(event.y)&&Math.abs(event.y)<=42.5;
    const faceoffMarker=replay.type==='faceoff'&&located?rinkFaceoffDot(event,replay.play):null;
    const ex=faceoffMarker?.x??(located?coordinate(45+(event.x+100)*3.55):0),ey=faceoffMarker?.y??(located?coordinate(142-event.y*224/85):0);
    const tint=safeTeamColor(teamFor(game,event?.teamId)?.color,'#172c35');
    // All accents originate at this event's reported location. No path or
    // travelling puck is synthesized between events or toward either net.
    const marker=located&&!hockeyGoalPlan&&!intermission&&retro?.kind!=='shootout'&&!(replay.type==='faceoff'&&retro?.faceoffDot)?`<g clip-path="url(#rink-bounds)"><g class="reported-hockey-event ${playAnimate?'animate-hockey-event':''} event-${esc(replay.type)}" transform="translate(${ex} ${ey})"><circle class="hockey-event-ring" r="18" fill="none" stroke="${tint}" stroke-width="3"/><circle class="hockey-event-inner" r="10" fill="none" stroke="${tint}" opacity=".6"/>${hockeyAccent(replay.type,tint)}${replay.type==='hit'?`<path d="M-6-6L6 6M6-6L-6 6" stroke="${tint}" stroke-width="3"/>` :retro?.shotScene?'':`<circle class="hockey-puck" r="6" fill="${tint}" stroke="#fff" stroke-width="2"/>`}</g></g>`:'';
    drawing=`<rect class="rink-edge" x="45" y="39" width="710" height="224" rx="90" fill="#60858f" stroke="#9bb9bf" stroke-width="4"/><rect x="45" y="30" width="710" height="224" rx="90" fill="url(#ice-shade)" stroke="#7e9b9b" stroke-width="4"/><path d="M400 32V252" stroke="#c95b61" stroke-width="4" stroke-dasharray="8 5"/><path d="M270 32V252M530 32V252" stroke="#4c7ca5" stroke-width="7"/><path d="M128 52V233M672 52V233" stroke="#b76b72" stroke-width="2"/>${renderRinkFaceoffDots()}${renderRinkNets()}${standbyArt?'':surfaceLogo(home,365,107,70,70,{ice:true})}${marker}${renderSurfacePlay(game,{plan:retro})}${goalLight?'<rect class="rink-goal-light" x="45" y="30" width="710" height="224" rx="90" fill="none" stroke="#ff354f" stroke-width="10"/>':''}${breakDecoration(breakState,home)}`;
  } else {
    drawing=`<path d="M285 32H515L620 100V196L515 264H285L180 196V100Z" fill="#263537" stroke="#69817b" stroke-width="6"/><path d="M294 49H506L600 110V186L506 247H294L200 186V110Z" fill="#344548" stroke="#9aae9c" stroke-width="2"/><path d="M305 66H495L578 120V176L495 230H305L222 176V120Z" fill="none" stroke="#b1c6bc" stroke-opacity=".15"/>${svgText(400,133,'OCTAGON','text-anchor="middle" fill="#d5e6db" font-size="20" font-weight="800" letter-spacing="5"')}${svgText(400,165,game.period||'BOUT','text-anchor="middle" fill="#b1c6bc" font-size="17" letter-spacing="2"')}<path d="M180 100V196" stroke="${aColor}" stroke-width="10"/><path d="M620 100V196" stroke="${bColor}" stroke-width="10"/>`;
  }
  const caption=['football-timeout','football-call'].includes(retro?.kind)?'':retro&&kind==='football'?retro.caption:kind==='rink'? (game.sample?'Fictional demo':'') :breakState?`${breakState.label==='HALFTIME'?'Halftime':'Intermission'} · decorative break, awaiting play`:kind==='football'&&hasFieldState&&!playAnimate?'':game.sample?`Fictional demo · ${replay.caption||'Illustration only'}`:kind==='octagon'?'Latest reported bout update':replay.caption||'Latest reported play';
  const visibleCaption=kind==='football'&&!fieldState.spot&&/(?:ball (?:spot|position) not supplied|waiting for a (?:confirmed|fresh) ball spot)/i.test(caption)?'':caption;
  const description=kind==='football'?'Football field with reported endpoints. Any curved route is illustrative, not actual player tracking.':kind==='rink'?'Hockey rink with the latest source-reported event location when available. Local effects are illustrative accents, not puck or player tracking.':'Octagon illustration, no fighter positions';
  const svg=`<svg ${kind==='football'?'class="football-field-plane" ':kind==='rink'?'class="hockey-rink-plane" ':''}viewBox="${kind==='football'||kind==='rink'?'30 20 740 250':'0 0 800 285'}" role="img" aria-label="${esc(standbyArt?'Decorative arena preparations. No game is selected.':description)}">${defs}${drawing}${standbyArt||''}</svg>`;
  const scene=kind==='football'?`<div class="football-field-scene${halftime?' is-halftime':''}">${currentOffenseRedZone(game)?'<span class="field-redzone-badge">RED ZONE</span>':''}${svg}</div>`:kind==='rink'?`<div class="hockey-rink-scene${intermission?' is-intermission':''}">${svg}</div>`:svg;
  const rinkKey=kind==='rink'?JSON.stringify([game.id,game.startsAt,game.status,game.period,game.statsStale,game.scoreboardStale,game.displayFrozen,breakState?.key,retro?.key,retro?.signature,replay.playId,replay.play?.revision,replay.event,home?.id,short(home?.code||'HOME'),safeTeamLogo(home?.logo),teams.map(t=>[t.id,safeTeamColor(t.color)])]):null;
  return `<div${rinkKey?' data-rink-key="'+esc(rinkKey)+'"':''} class="sport-surface ${kind}-surface ${playAnimate||goalLight?'replay-ready':''} ${confirmedScore&&kind!=='rink'?'confirmed-score-surface':''}" data-replay-kind="${kind}">${scene}${!withCallout||kind==='octagon'||breakState?'':replayCallout(replay,game,playAnimate)}${visibleCaption&&!standbyArt?`<div class="surface-caption">${esc(visibleCaption)}</div>`:''}</div>`;
}
export function renderPlayers(game) {
  const details=game.liveDetails||{},latest=details.plays?.[0]||game.plays?.[0],all=details.players||[];
  const participants=(latest?.participants||[]).map(p=>({...all.find(a=>a.id===p.id),...p}));
  const balanced=game.teams.map(t=>all.find(p=>p.teamId===t.id)).filter(Boolean);
  const candidates=[...participants,...balanced,...all].filter((p,i,arr)=>p?.name&&arr.findIndex(a=>a.id===p.id)===i).slice(0,2);
  if(!candidates.length)return `<div class="players-unavailable"><span>PLAYER UPDATES</span><p>${game.league==='UFC'?'Fighter totals appear when the source supplies them.':'Player details and portraits have not been supplied for this update.'}</p></div>`;
  return `<div class="player-updates">${candidates.map(p=>{const team=teamFor(game,p.teamId);return `<article class="player-update">${portrait(p)}<div><span class="player-role">${esc(p.role||team?.code||(game.league==='UFC'?'FIGHTER':'PLAYER TOTALS'))}</span><h4>${esc(p.name)}</h4><p>${esc((p.stats||[]).slice(0,2).map(s=>`${s.value} ${s.label}`).join(' · ')||(!safeHeadshot(p.image)?'Portrait not supplied':participants.some(part=>part.id===p.id)?'Reported play participant':game.league==='UFC'?'Fighter details':'Game player details'))}</p></div></article>`;}).join('')}</div>`;
}
// Stable layers keep the team comparison and positional season panels in the
// same space. All metrics use the existing two-team order and bar semantics.
export function renderPositionSeasonPanel(category,leaders,game){
  const rows=category.rows;
  const metricIds=[...new Set(rows.flatMap(row=>(row.stats||[]).map(stat=>stat.id)))];
  const stats=metricIds.map(id=>{
    const entries=rows.map(row=>(row.stats||[]).find(stat=>stat.id===id));
    return {label:entries.find(Boolean)?.label||id,values:entries.map(stat=>stat?.displayValue??null)};
  });
  const stamp=new Date(leaders.fetchedAt).toISOString().replace('T',' ').slice(0,16)+' UTC';
  const selection=rows[0].selection?.label||'Season stat leader';
  const projected=rows.some(r=>r.watchProvenance);
  const metric={qb:'Passing yards',rb:'Rushing yards',wr:'Receiving yards',forward:'Points',defense:'Points',goalie:'Season starts'}[category.id];
  const context=`${leaders.season.label} · ${selection}`;
  const source=`ESPN · ${leaders.status==='held'?'Held pregame snapshot · ':''}Checked ${stamp}`;
  const footer=game.status==='scheduled'?'':`<p class="season-player-source">${esc(context)} · ${esc(source)}</p>`;
  return `<section class="stat-pane season-leader-pane position-season-pane" data-stat-pane="${esc(category.id)}" aria-hidden="true">${game.status==='scheduled'?`<div class="preview-team-headings preview-player-headings">${rows.map((row,i)=>`<div>${portrait(row,true)}<strong>${esc(row.name)}</strong><small>${esc(game.teams[i].code||game.teams[i].name)} · ${esc(row.position)}${projected?' · '+esc(row.watchProvenance||'Season leader'):''}${row.tied?' · Co-leader':''}</small></div>`).join('')}</div><h4>${esc(category.label)}</h4><p class="season-player-source">${projected?esc(metric||'Players to Watch'):'Season Leaders'}</p>`:`<h4>${esc(category.label)}</h4><div class="season-player-pair">${rows.map((row,i)=>`<article class="season-player">${portrait(row)}<div><span>${esc(game.teams[i].code||game.teams[i].name)} · ${esc(row.position)}${row.tied?' · Co-leader':''}</span><strong>${esc(row.name)}</strong></div></article>`).join('')}</div>`}<div class="season-player-stats">${stats.map(stat=>renderStatComparison(stat,game.teams)).join('')}</div>${footer}</section>`;
}
function renderBasketballPlayers(page,game,now){
 const provenance=game.league==='NCAAB'?'Last-game starter':'Projected starter';
 const players=page.players.map((leader,i)=>basketballWatchPlayer(leader,page.ranked?.[i],watchStarterIds(game,'basketball',i,now),provenance));
 return `<section class="stat-pane season-leader-pane position-season-pane" data-stat-pane="${esc(page.id)}" aria-hidden="true"><div class="preview-team-headings preview-player-headings">${players.map((p,i)=>`<div>${portrait(p,true)}<strong>${esc(p.name)}</strong><small>${esc(game.teams[i].code)} · ${esc(p.watchProvenance||'Season leader')}</small></div>`).join('')}</div><h4>${esc(page.label)}</h4><div class="season-player-stats">${renderStatComparison({label:page.label,values:players.map(p=>p.value)},game.teams)}</div></section>`;
}
const lineupPositionText={'G':'Guard','PG':'Point guard','SG':'Shooting guard','F':'Forward','SF':'Small forward','PF':'Power forward','C':'Center','G/F':'Guard / forward','F/C':'Forward / center','G/C':'Guard / center'};
function lineupRole(row,game,lineup){
 const tag=(value,kind)=>kind?`<span class="lineup-role-tag" data-position-kind="${kind}">${esc(value)}</span>`:esc(value);
 const labeled=(value)=>tag(value,lineupPositionKind(game.league,value));
 if(game.league==='NCAAB'&&lineup.displayKind==='last-game'&&Array.isArray(row.positions)&&row.positions.length===2){
  const [left,right]=row.positions.map(basketballPositionAbbr);
  if(left&&left===right)return `<span class="lineup-role" role="group" aria-label="${esc(lineupPositionText[left])}">${labeled(left)}</span>`;
  if(left||right){
   const description=[left,right].map((position,i)=>`${game.teams[i].code||game.teams[i].name}: ${lineupPositionText[position]||'position not supplied'}`).join('; ');
   return `<span class="lineup-role lineup-role-split" role="group" aria-label="${esc(description)}">${labeled(left||'—')}<span aria-hidden="true" class="lineup-role-separator">·</span>${labeled(right||'—')}</span>`;
  }
 }
 return `<span class="lineup-role">${labeled(row.label)}</span>`;
}
function renderLineupPane(page,lineup,game){
  const [left,right]=comparisonColors(game.teams,game.league);
  const side=(team,i)=>{
    const logo=safeTeamLogo(team.logo);
    return `<div class="lineup-team lineup-side-${i}"><span class="lineup-team-logo" aria-hidden="true">${logo?`<img src="${esc(logo)}" alt="" referrerpolicy="no-referrer" decoding="async">`:`<b>${esc(short(team.code||initials(team.name)))}</b>`}</span><strong>${esc(team.name)}</strong></div>`;
  };
  const players=(row,i)=>row.players[i].map((name,j)=>{
    const src=safeHeadshot(row.portraits?.[i]?.[j]);
    return `<div class="lineup-player">${src?`<span class="lineup-headshot" aria-hidden="true"><img src="${esc(src)}" alt="" referrerpolicy="no-referrer" decoding="async"></span>`:''}<b>${esc(name)}</b></div>`;
  }).join('');
  return `<section class="stat-pane projected-lineup-pane" data-stat-pane="${esc(page.id)}" aria-hidden="true"><div class="projected-lineup-inner" data-lineup-sport="${esc(game.league.toLowerCase())}" style="--lineup-left:${left};--lineup-right:${right}">
   <header><div><h4>${lineup.displayKind==='last-game'?'Last Game Starters':'Projected Lineups'}</h4><p>${esc(page.label)}</p></div><span class="lineup-flag">${esc(game.league)} · PREGAME</span></header>
   <div class="lineup-heading">${game.teams.map(side).join('<span class="lineup-vs" aria-hidden="true">VS</span>')}</div>
   <div class="lineup-rows">${page.rows.map(row=>`<div class="lineup-row" style="--lineup-weight:${Math.max(1,...row.players.map(names=>names.length))}"><div class="lineup-players lineup-side-0">${players(row,0)}</div>${lineupRole(row,game,lineup)}<div class="lineup-players lineup-side-1">${players(row,1)}</div></div>`).join('')}</div>
   <small class="lineup-source">${esc(lineup.source)} <span aria-hidden="true">·</span> ${lineup.displayKind==='last-game'?'Upcoming lineup not confirmed':'Not confirmed starters'}</small></div></section>`;
}
export function renderStatRotation(game,comparison,{now=Date.now()}={}){
  // Matchup season players belong exclusively to the pregame preview. Live
  // Game Center keeps reported game totals and current-play participants.
  if(game.status!=='scheduled')return comparison;
  const leaders=validPositionSeasonLeaders(game,{now}),lineup=validProjectedLineup(game,now);
  if(!leaders&&game.league==='UFC')return comparison;
  return `<div class="stat-rotator has-position-panels" data-stat-key="${esc(game.id)}"><div class="stat-pane stat-pane-active" data-stat-pane="comparison" aria-hidden="false">${comparison}</div>${(lineup?.pages||[]).map(page=>renderLineupPane(page,lineup,game)).join('')}${(isBasketball(game.league)&&!game.preview?.stale?game.preview?.playerPages||[]:[]).map(page=>renderBasketballPlayers(page,game,now)).join('')}${(leaders?.categories||[]).map(category=>renderPositionSeasonPanel({...category,rows:positionWatchRows(category,game,{now})},leaders,game)).join('')}</div>`;
}
// Original 16-bit-style whistle. Pixel-aligned geometry and stepped CSS motion
// keep the stoppage cue small, silent, and independent of the sports feed.
function stoppageWhistle(){
  return `<span class="latest-stoppage-icon" role="img" aria-label="Stoppage whistle"><svg viewBox="0 0 64 56" aria-hidden="true" shape-rendering="crispEdges"><g class="retro-whistle"><path fill="#10272f" d="M8 24h6v-6h22v-4h17v15h-8v12h-6v5H17v-5h-6V30H8Z"/><path fill="#76a6b6" d="M14 24h5v-4h19v-3h12v9h-9v13h-5v4H19v-4h-5Z"/><path fill="#d8f3e9" d="M18 23h19v-3h11v4H35v4H18Z"/><path fill="#effff2" d="M19 20h15v4H19Z"/><path fill="#365f75" d="M16 32h6v6h14v-7h5v8h-5v4H20v-4h-4Z"/><path fill="#10272f" d="M23 28h10v9H23Z"/><path fill="#b5dfdf" d="M25 28h8v3h-5v6h-3Z"/><path fill="#10272f" d="M4 31h9v4H8v4h8v4H5v-4H1v-5h3Z"/></g><g class="whistle-puff whistle-puff-one" fill="#e3f7bd"><path d="M39 4h4v7h-4Z M48 6h4v4h-4Z M51 10h4v4h-4Z"/></g><g class="whistle-puff whistle-puff-two" fill="#b0d8cd"><path d="M52 2h4v4h-4Z M58 7h4v4h-4Z M57 16h6v4h-6Z"/></g></svg></span>`;
}
// Match the on-field ref's white cap, ink outline, and striped shirt.
function officialTimeoutPortrait(){
  return `<span class="latest-team-photo official-timeout-portrait" aria-hidden="true"><svg viewBox="0 0 48 44" shape-rendering="crispEdges">
    <path fill="#0c1418" d="M5 42v-7h3v-3h5v-4h-3v-5H8v-9h2V8h3V5h5V3h11v2h5v3h3v8h-3v4h2v4h-3v4h-4v4h5v3h3v7z"/>
    <path fill="#b87e5d" d="M12 15h19v5h2v3h-3v4h-4v5H16v-5h-3v-5h-3v-4h2z"/>
    <path fill="#f1c09b" d="M15 15h15v6h2v2h-4v4h-5v2h-5v-4h-4v-4h-2v-3h3z"/>
    <path fill="#d69b74" d="M23 21h5v3h-5zM14 24h3v3h-3z"/>
    <path fill="#f3f4eb" d="M12 9h3V7h4V5h9v2h5v3h2v4H11V9z"/>
    <path fill="#b7c1bc" d="M13 11h5V8h3v3h13v3H13z"/>
    <path fill="#192329" d="M10 13h28v3H10zM25 17h3v2h-3zM28 24h4v2h-4z"/>
    <path fill="#f3f4eb" d="M8 36h4v-2h4v-3h2v2h7v-2h3v3h4v2h3v6H8z"/>
    <path fill="#192329" d="M11 35h4v7h-4zM19 35h5v7h-5zM28 35h4v7h-4zM17 31h3v2h4v-2h3v3H17z"/>
    <path fill="#0c1418" d="M30 23h5v-2h6v5h-3v2h-6v-2h-2z"/>
    <path fill="#b5dfdf" d="M32 24h4v-2h4v3h-3v2h-4v-2h-1z"/>
    <path fill="#e3f7bd" d="M42 22h4v2h-4z"/>
    <path class="official-whistle-burst" fill="#e3f7bd" d="M41 17h2v2h-2zM44 15h2v2h-2zM44 27h2v2h-2z"/>
  </svg></span>`;
}
const playMarks={
 clock:['M18 8h28v4h8v8h4v24h-4v8h-8v4H18v-4h-8v-8H6V20h4v-8h8z','M29 17h6v15h12v6H29z'],
 flag:['M13 8h6v44h-6z M22 10h26v4h9v18h-9v-4H22z','M25 12h17v5H25z M42 22h12v5H42z'],
 review:['M8 10h48v35H8z M24 47h16v5H24z','M30 16h7v5h6v12h-6v5H25v-5h-6V21h6v-5zm-5 8v6h12v-6z M42 34h7v6h-7z'],
 whistle:['M7 25h9v-7h21v-5h18v15h-8v13h-6v6H17v-6h-7V31H7z','M19 24h21v-5h11v5H39v5H19z M20 33h13v8H20z'],
 football:['M9 29h6V18h10v-6h28v5h3v10h-6v11H39v8H12v-4H8z','M19 34l26-14 3 5-26 14z M26 26l4-2 6 11-4 2z M34 22l4-2 6 11-4 2z'],
 hockey:['M13 18h38v4h7v20h-7v5H13v-5H6V22h7z','M13 25h38v5H13z M12 35h40v5H12z'],
 basketball:['M19 7h26v5h8v9h5v23h-5v8h-8v5H19v-5h-8v-8H6V21h5v-9h8z','M29 10h6v44h-6z M9 29h46v6H9z M18 15h5v10h-5z M18 39h5v10h-5z M42 15h5v10h-5z M42 39h5v10h-5z'],
};
const bannerTiming=/^(?:(?:start|end)(?: of)? (?:period|quarter|half|game|regulation|overtime)|(?:period|quarter|half|game) (?:start|end)|(?:two|2)[ -]minute (?:warning|timeout))$/;
function bannerEventMark(game,play,replay){
 if(!play?.id||play.retracted||play.cancelled||play.footballCallCancelled)return '';
 const type=String(play.type?.text??play.type??'').trim().toLowerCase().replace(/[-_]+/g,' ');
 const branch=footballCallPlan(game,play,{context:surfacePlayContext(game)})?.call.branch;
 if(['penalty','declined','offsetting'].includes(branch))return 'flag';
 if(['review','upheld','overturned'].includes(branch))return 'review';
 if(branch==='warning'||branch?.startsWith('end-')||branch?.startsWith('start-')||bannerTiming.test(type))return 'clock';
 if(branch==='no-play')return 'whistle';
 if(game.league==='NHL'){
  if(replay.type==='penalty')return 'whistle';
  if(type==='stoppage'&&safeHeadshot(replay.player?.image))return '';
  if(replay.type==='stoppage'||['icing','offside','off side'].includes(type))return 'whistle';
 }
 if(isBasketball(game.league)){
  if(type==='instant replay'||['replay review','official review'].includes(type))return 'review';
  if(play.basketball?.kind==='tip'||type==='jump ball')return 'basketball';
  if(play.basketball?.kind==='whistle')return 'whistle';
 }
 return '';
}
function playArtTile(league,mark,player,logo){
 const sport=league==='NHL'?'hockey':isBasketball(league)?'basketball':'football';
 const kind=playMarks[mark]?mark:sport,[base,detail]=playMarks[kind];
 const headshot=safeHeadshot(player?.image);
 const img=src=>'<img src="'+esc(src)+'" alt="" referrerpolicy="no-referrer" decoding="async">';
 return '<span class="latest-team-photo play-art-tile'+(headshot?' play-art-portrait':'')+'" aria-hidden="true" data-play-art="'+kind+'">'+
 (headshot?'<span class="play-art-face">'+img(headshot)+'</span>':'')+
 '<span class="play-art-backup">'+(logo?'<span class="play-art-crest">'+img(logo)+'</span>':'')+
 '<svg viewBox="0 0 64 64" shape-rendering="crispEdges" focusable="false"><path fill="#101d29" stroke="#101d29" stroke-width="5" d="'+base+'"/><path fill="'+({football:'#c78857',hockey:'#7094a9',basketball:'#ee9b55',flag:'#f4cb5d'}[kind]||'#9ec3d5')+'" d="'+base+'"/><path fill="'+(kind==='basketball'?'#5d3326':'#23394a')+'" d="'+detail+'"/></svg></span></span>';
}
// Only the current source play owns the banner portrait and headline. Never
// borrow a boxscore leader or an earlier event when participants are absent.
export function renderLatestPlay(game,{animate=false,hockeyGoalPlay=null}={}) {
  const details=game.liveDetails||{},latest=hockeyGoalPlay??(details.plays||game.plays||[])[0],replay=getPlayReplay(game,hockeyGoalPlay);
  const originalType=typeof latest?.type==='string'?latest.type:latest?.type?.text;
  const officialAnnouncement=/^(?:Official|Official['’]s|Officials['’])\s+Time[ -]?out\b/i.test(String(latest?.text??'').trim());
  const timeoutPlay=officialAnnouncement&&/^(?:(?:Official|Official['’]s|Officials['’]) )?Time[ -]?out$/i.test(String(originalType??'').trim())?
    {...latest,type:'Official Timeout',text:String(latest.text).replace(/[’]/g,"'")}:latest;
  const timeout=footballTimeoutPlan(game,timeoutPlay);
  const player=timeout?null:isBasketball(game.league)?latest?.player:replay.player,team=teamFor(game,timeout?timeout.teamId:player?.teamId||latest?.teamId||replay.teamId),logo=safeTeamLogo(team?.logo);
  const eventMark=bannerEventMark(game,latest,replay);
  const intermissionPlaceholder=!logo&&!team?.code&&surfaceBreak(game)?.kind==='intermission';
  const postgamePlaceholder=!logo&&!team?.code&&postgameSkaterKey(game);
  const kick=footballKick(game),halftimeArt=renderRetroHalftime(game,{participantSlot:Boolean(player)});
  const photo=halftimeArt||
    (kick&&surfacePlay(game)?.kind!=='kick-story'?renderRetroKick(kick,{participantSlot:Boolean(player),colour:safeTeamColor(team?.color,'#316f79')}):null)||
    (timeout?.timeout.status==='official'?officialTimeoutPortrait():
     eventMark==='whistle'||timeout&&!logo?stoppageWhistle():
     intermissionPlaceholder&&!player?renderRetroIceSweeper():postgamePlaceholder&&!player?renderRetroHockeySkater(game):
     eventMark?playArtTile(game.league,eventMark,null,null):playArtTile(game.league,timeout?'whistle':'',player,latest?logo:null));
  const headline=latest?.text||game.playsNote||'Waiting for the next reported play.';
  const label=originalType||'Latest update',time=latest?.time||game.period||'';
  const football=['NFL','NCAAF'].includes(game.league),situation=details.situation||{};
  // Keep meaningful source situation context, without another copy of the play.
  const context=football?(situation.text||game.detail||''):'';
  const detail=context&&!headline.toLowerCase().includes(context.toLowerCase())?context:replay.type==='faceoff'&&surfacePlay(game)?.faceoffDot?.estimated?'Faceoff location estimated':'';
  return `<section class="latest-play-banner${animate&&replay.eligible?' replay-callout-enter':''}" style="--replay-color:${safeTeamColor(team?.color,'#8da8bd')}" aria-label="${hockeyGoalPlay?'Confirmed goal replay':'Latest reported play'}">${photo}<div class="latest-play-copy"><div class="latest-play-meta"><strong>${esc(label)}</strong>${time?`<span>${esc(time)}</span>`:''}</div><p class="latest-play-headline" title="${esc(headline)}">${esc(headline)}</p>${detail?`<p class="latest-play-detail">${esc(detail)}</p>`:''}</div>${football&&Number.isFinite(replay.gain)?`<span class="replay-gain"><b data-replay-gain="${replay.gain}">${replay.gain>0?'+':''}${replay.gain}</b><small>YDS</small></span>`:''}</section>`;
}
const powerPlayStat=/^power\s*plays?(?: goals? \/ opportunities)?$/i;
const turnoverStat=/^turnovers$/i;
const liveStatPriorities={
 NBA:[/^field goal %$/i,/^three-pointers$/i,/^rebounds$/i,/^assists$/i,/^turnovers$/i],
 NCAAB:[/^field goal %$/i,/^three-pointers$/i,/^rebounds$/i,/^assists$/i,/^turnovers$/i],
 NHL:[/^(?:shots|shots on goal|sog)$/i,powerPlayStat,/face.?off.*(?:%|percent|won)/i,/^hits$/i],
 NFL:[/(?:total|live) yards|^yards$/i,/third.?down|3rd.?down/i,turnoverStat,/possession/i],
 NCAAF:[/(?:total|live) yards|^yards$/i,/third.?down|3rd.?down/i,turnoverStat,/possession/i],
 UFC:[/^significant strikes(?: landed)?$/i,/^takedowns(?: landed)?$/i,/control/i,/^knockdowns$/i],
};
const suppliedStat=value=>(typeof value==='number'&&Number.isFinite(value)||typeof value==='string')&&!/^(?:|—|–|-|n\/a|unavailable)$/i.test(String(value).trim());
export function keyLiveStats(game){
 const liveUfc=game.league==='UFC'&&game.status==='inprogress';
 const input=liveUfc?[{...(game.stats||[]).find(s=>s.sourceField==='totalStrikesLanded'&&s.scope==='bout'&&s.label==='Strikes'),label:'Strikes',sourceField:'totalStrikesLanded',values:(game.stats||[]).find(s=>s.sourceField==='totalStrikesLanded'&&s.scope==='bout'&&s.label==='Strikes')?.values||['—','—']},...(game.stats||[]).filter(s=>s.label!=='Strikes'&&!/^significant strikes(?: landed)?$/i.test(s.label||''))]:game.stats||[];
 const rows=input.filter(row=>Array.isArray(row.values)&&(row.values.some(suppliedStat)||liveUfc&&row.sourceField==='totalStrikesLanded')&&!/^Sig\. (?:head|body|leg) strikes received$/i.test(row.label||''));
 const chosen=[];
 for(const pattern of (liveUfc?[/^Strikes$/i,...liveStatPriorities.UFC.slice(1)]:liveStatPriorities[game.league]||[])){const row=rows.find(row=>pattern.test(row.label||''));if(row&&!chosen.includes(row))chosen.push(row);}
 // Preserve provider-specific useful totals if the source uses unfamiliar labels.
 for(const row of rows)if(chosen.length<4&&!chosen.includes(row))chosen.push(row);
 const selected=chosen.slice(0,isBasketball(game.league)?5:4);
 // Display order is independent of selection priority, so the same
 // source rows still qualify when provider data is sparse.
 const bottom=game.league==='NHL'?powerPlayStat:
  game.status==='inprogress'&&['NFL','NCAAF'].includes(game.league)?turnoverStat:null;
 if(!bottom)return selected;
 const last=row=>bottom.test(String(row.label||'').trim());
 return selected.filter(row=>!last(row)).concat(selected.filter(last));
}
export function renderLivePanel(game,{animate=false,confirmedScore=false,showStats=true,showPlays=true,strikeHighlights=[],footballState,hockeyGoalPlan,resumePlayer,tvProfile=false}={}) {
  if(game?.league==='BOXING')return renderBoxingBoutPanel(game);
  const panelStats=keyLiveStats(game),teams=game.teams||[],breakState=surfaceBreak(game);
  const statColors=comparisonColors(teams);
  const neutralTrack=['inprogress','final'].includes(game.status)&&['NFL','NCAAF','NHL','NBA','NCAAB'].includes(game.league);
  const stats=showStats?`<div class="center-stats" aria-label="${game.statsStale?'Last reported game totals':'Game totals'}"><div class="center-stats-teams"><small class="center-stats-context">${game.statsStale?'Last reported totals':'Game totals'}</small>${teams.slice(0,2).map((t,i)=>`<span style="--stat-team:${statColors[i]}">${esc(t.code||t.name||'Team')}</span>`).join('')}</div><div class="center-stats-grid" style="--stat-count:${Math.max(1,panelStats.length)}">${panelStats.map(stat=>renderStatComparison(game.league==='UFC'&&game.status==='inprogress'&&stat.sourceField==='totalStrikesLanded'?{...stat,label:'Total Strikes Landed'}:stat,teams,{neutralTrack,hideNoRateLabel:game.league==='NHL'})).join('')||`<p class="unavailable">${esc(game.statsNote||'Game statistics have not been supplied.')}</p>`}</div></div>`:'';
  return `<article class="panel live-panel ${isBasketball(game.league)?'basketball-live-panel':''} ${showPlays&&['NFL','NCAAF','NHL','NBA','NCAAB'].includes(game.league)?'surface-game-center':''} ${animate?'new-source-update':''} ${showPlays?'':'stats-only'}"><div class="section-heading"><h3>${game.league==='UFC'?(game.status==='inprogress'?'Inside the Octagon':'Inside the octagon'):'Game Center'}</h3><span${breakState?' class="surface-break-label"':''}>${breakState?esc(breakState.label):game.sample?'FICTIONAL DEMO':game.statsStale?'STALE DETAILS':game.status==='final'?'FINAL':showPlays?'PLAY-BY-PLAY':'GAME STATS'}</span></div>${showPlays?`${renderSurface(game,{animate,confirmedScore,strikeHighlights,withCallout:false,footballState,hockeyGoalPlan,resumePlayer,tvProfile})}${game.league==='UFC'?'':renderLatestPlay(game,{animate,hockeyGoalPlay:hockeyGoalPlan?.play??null})}`:''}${stats}${!showPlays&&!showStats?'<div class="center-hidden"><h2>Just the score.</h2><p>Game details are hidden. Turn them on from the remote.</p></div>':''}</article>`;
}
export function renderPlayHistory(game) {
  const plays=(game.liveDetails?.plays||game.plays||[]).slice(1,3);
  return plays.length?`<article class="panel history-panel"><div class="section-heading"><h3>Earlier plays</h3><span>${game.sample?'SAMPLE':game.statsStale?'STALE':'SOURCE'}</span></div>${plays.map(p=>`<div class="history-play"><time>${esc(p.time)}</time><p>${esc(p.text)}</p></div>`).join('')}</article>`:'';
}
export {renderCelebration} from './celebration-view.mjs';

export function renderMatchupPreview(game,{startLabel='',timeZone='UTC',now=Date.now(),tvPreview=false}={}){
  if(game?.league==='BOXING')return renderBoxingMatchupPreview(game,{startLabel,tvPreview});
  if(game.league==='UFC')return renderUfcMatchupPreview(game,{startLabel,timeZone,tvPreview});
  const preview=game.preview||{},teams=game.teams||[],rows=Array.isArray(preview.rows)?preview.rows:teams.every(t=>t.record)?[{label:'Record',values:teams.map(t=>t.record)}]:[];
  const scope=game.sample?'FICTIONAL DEMO':preview.stale?'STALE PREVIEW':preview.kind==='fighters'?'FIGHTER PROFILES':'SEASON COMPARISON';
  return `<article class="panel matchup-preview team-matchup-preview ${isBasketball(game.league)?'basketball-preview-panel':''} ${tvPreview?'tv-broadcast-preview ':''}${game.league==='NFL'?'nfl-matchup-preview ':''}${rows.length>5?'extended-comparison':''}"><div class="section-heading"><h3>Matchup Preview</h3><span class="preview-default-scope">${scope}</span><span class="preview-lineup-scope">LINEUPS</span></div>${!tvPreview&&startLabel?`<p class="preview-start">${esc(startLabel)}</p>`:''}${tvPreview?'':`<p class="preview-season">${esc(preview.seasonLabel||'Season statistics unavailable')}</p>`}${renderStatRotation(game,`<div class="preview-team-headings">${teams.map(t=>`<div>${game.league==='UFC'?portrait({name:t.name,image:t.image}):`<span class="preview-team-logo ${safeTeamLogo(t.logo)?'has-logo':''}"><span>${esc(t.code)}</span>${safeTeamLogo(t.logo)?`<img class="preview-logo-normalize" crossorigin="anonymous" src="${esc(safeTeamLogo(t.logo))}" alt="" referrerpolicy="no-referrer">`:''}</span>`}<strong>${esc(t.name)}</strong></div>`).join('')}</div><div class="preview-rows">${rows.map(row=>renderStatComparison(row,teams)).join('')||'<p class="unavailable">Season comparisons are unavailable.</p>'}</div>`,{now})}</article>`;
}
