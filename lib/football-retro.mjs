import {renderFootballKickParts} from './football-sprites.mjs';
import {surfaceBreak} from './surface-breaks.mjs';
import {safeTeamColor} from './images.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const FOOTBALL_KICK_MS=1600;
const kinds=new Map([['punt','punt'],['punt return','punt'],['kickoff','kickoff'],['kickoff return','kickoff'],['kick return','kickoff']]);
// Exact normalized provider type only. Narrative can veto a withdrawn ruling;
// it can never turn an unknown play into a kick. FG/PAT/blocked/muffed/scoring
// variants deliberately remain on their existing presentation.
export function footballKick(game){
 if(!['NFL','NCAAF'].includes(game?.league)||game.status!=='inprogress'||!game.id||surfaceBreak(game)||game.statsStale||game.scoreboardStale||game.displayFrozen)return null;
 const p=(game.liveDetails?.plays??game.plays??[])[0];
 const type=String(p?.type?.text??p?.type??'').trim().toLowerCase(),kind=kinds.get(type);
 if(!kind||!p.id||p.surfaceSketchInvalid||p.scoringType||p.scoringPlay===true||p.noPlay===true||p.retracted===true||p.cancelled===true||p.overturned===true||/\b(no[ -]play|nullified|overturned|reversed|penalt(?:y|ies)|touchdown)\b/i.test(p.text||''))return null;
 if(p.typeCode&&!['PUNT','K','KR','PR'].includes(p.typeCode))return null;
 if(p.typeCode==='PUNT'&&kind!=='punt'||p.typeCode==='K'&&kind!=='kickoff')return null;
 return {kind,play:p,key:JSON.stringify([game.league,game.id,game.startsAt||'',(game.teams||[]).map(t=>String(t.id)).sort(),String(p.id)])};
}
// Original rectangular pixel paths, no copied sprites. Sixteen-bit-era palette;
// the kicker and ball move in discrete steps inside the existing logo slot.
export function renderRetroKick(event,{participantSlot=false,colour='#316f79'}={}){
 return `<span class="football-retro-icon${participantSlot?' football-participant-slot':''}" data-football-kick="${esc(event.key)}" data-kick-banner-kind="${event.kind}" role="img" aria-label="${event.kind==='punt'?'Punt':'Kickoff'}"><svg viewBox="0 0 80 76" shape-rendering="crispEdges" aria-hidden="true">${renderFootballKickParts(colour,event.kind)}</svg></span>`;
}
export function retroCheerleader(colour='#d94d5e',index=0){
 const uniform=safeTeamColor(colour,'#d94d5e'),skin=index%2?'#ad7454':'#edc09b',hair=index%2?'#251e25':'#61422e';
 return `<g class="cheerleader" style="--dance-phase:${index%2?-400:0}ms" shape-rendering="crispEdges"><path fill="#11251b" d="M-10-32H8v4h4v14H8v6h4v18H8v12h8v6H2V12h-4v16h-14v-6h8V10h-8V-8h4v-8h-4v-12h4Z"/><path fill="${hair}" d="M-8-32H6v4h4v10H6v-6H-8Zm-4 8h4v10h-4Z"/><path fill="${skin}" d="M-6-24H6v10H2v4H-2v-4h-4Z"/><path fill="#251f26" d="M-4-22h2v2h-2Zm6 0h2v2H2Z"/><path fill="${uniform}" d="M-8-10H8V0h-16Zm0 14H8l4 6h-24Z"/><path fill="#f6efd3" d="M-8 0H8v4H-8Zm2-8h12v2H-6Z"/><path fill="${skin}" d="M-6 10h4v12h-4Zm8 0h4v12H2Z"/><path fill="#f6efd3" d="M-12 22h10v4h-10Zm14 0h10v4H2Z"/><g class="cheer-arms"><path fill="${skin}" d="M-16-18h4v4h6v4h-10Zm24 4h4v-4h4v8H8Z"/><g fill="#fff2b4"><path d="M-28-26h16v4h4v10h-4v4h-16v-4h-4v-10h4Zm40 0h16v4h4v10h-4v4H12v-4H8v-10h4Z"/></g><g fill="${uniform}"><path d="M-26-22h4v4h-4Zm10-2h4v4h-4Zm-8 10h4v4h-4Zm8-2h4v4h-4Zm30-6h4v4h-4Zm10-2h4v4h-4Zm-8 10h4v4h-4Zm8-2h4v4h-4Z"/></g></g></g>`;
}
export function renderRetroHalftime(game,{participantSlot=false}={}){
 const state=surfaceBreak(game);if(state?.kind!=='halftime'||game.statsStale||game.scoreboardStale||game.displayFrozen)return '';
 const home=(game.teams||[]).find(t=>t.homeAway==='home');
 return `<span class="football-retro-icon football-break-icon${participantSlot?' football-participant-slot':''}" data-surface-break="${esc(state.key)}" role="img" aria-label="Halftime pom-pom dance"><svg viewBox="0 0 72 72" shape-rendering="crispEdges" aria-hidden="true"><path fill="#304b39" d="M6 65h60v4H6Z"/><g transform="translate(36 38)">${retroCheerleader(home?.color)}</g></svg></span>`;
}

// An exact ESPN play identity plus the provider's actual result phrasing.
// Generic Punt/Kickoff types also contain dead-ball and ordinary return outcomes.
// Keep unrecognized, penalty, downed, muffed and overturned plays on old artwork.
export function normalizeFootballKickOutcome(p,g,{exact=false,scoring=false}={}){
 if(!exact||scoring||!['NFL','NCAAF'].includes(g?.league)||!p?.id||
   p.scoringPlay||p.isPenalty||p.isTurnover||p.noPlay||p.retracted||p.cancelled||p.overturned)return null;
 const t=String(p.type?.id??''),type=p.type?.text,abbr=p.type?.abbreviation;
 const kind=t==='52'&&type==='Punt'&&abbr==='PUNT'||t==='14'&&type==='Punt Return'&&!abbr?'punt':t==='53'&&type==='Kickoff'&&abbr==='K'?'kickoff':null;
 if(!kind)return null;
 const ids=(g.teams??[]).map(x=>String(x.id)),fromTeamId=String(p.start?.team?.id??''),toTeamId=String(p.end?.team?.id??'');
 if(ids.length!==2||!ids.includes(fromTeamId)||!ids.includes(toTeamId)||fromTeamId===toTeamId||
   (p.team?.id&&!ids.includes(String(p.team.id))))return null;
 // Injury notes and side annotations do not establish outcomes. Only match
 // a token in the documented kick clause, not in any trailing note.
 const text=String(p.text??'').split('**')[0].trim();
 if(/\b(?:no[ -]play|nullified|overturned|reversed|penalt(?:y|ies)|muff\w*|fumbl\w*|block\w*|touchdown|downed)\b/i.test(text))return null;
 const prefix=kind==='punt'?/\bpunts?\s+\d+\s+yards\s+to\b/i:/\b(?:kicks\s+\d+\s+yards\s+from|kickoff\s+\d+\s+yards\s+to)\b/i;
 if(!prefix.test(text))return null;
 const branch=/,\s*touchback(?:\.|\s+to\s+the\s+[A-Z]{2,4}\s+\d+\.?)?\s*$/i.test(text)?'touchback'
  :/\bfair catch by\s+(?:#[0-9]+\s+)?[a-z]/i.test(text)?'fair-catch'
  :/(?:\breturn\s+\d+\s+yards\s+to\s+the\b|\.\s+[A-Z][\w.'-]+\s+(?:to|pushed ob at|ran ob at)\s+[A-Z]{2,4}\s+-?\d+\s+for\s+\d+\s+yards\b)/i.test(text)?'return':null;
 return branch?{source:'ESPN',gameId:g.id,playId:String(p.id),type,kind,branch,fromTeamId,toTeamId}:null;
}
