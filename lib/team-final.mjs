import {verifiedBasketballBuzzer} from './basketball.mjs';
import {renderFootballPlayer} from './football-sprites.mjs';
import {renderHockeySkater} from './hockey-sprites.mjs';
import {safeTeamLogo} from './images.mjs';
// Original geometric pixel art. No third-party sprites, uniform or athlete claim.
const leagues=['NFL','NCAAF','NHL','NBA','NCAAB'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hex=v=>typeof v==='string'&&/^#?[0-9a-f]{6}$/i.test(v)?'#'+v.replace('#','').toLowerCase():null;
export function teamFinalIdentity(game){
  if(!leagues.includes(game?.league)||!game.id||!game.eventId||!game.competitionId||!Number.isFinite(Date.parse(game.startsAt))||game.teams?.length!==2||game.teams.some(t=>!t.id)||game.teams[0].id===game.teams[1].id)return null;
  return JSON.stringify([game.league,game.id,game.eventId,game.competitionId,game.startsAt,game.teams.map(t=>t.id).sort()]);
}
export function verifiedTeamFinal(game){
  if(!teamFinalIdentity(game)||game.status!=='final'||game.completionConfirmed!==true)return null;
  const teams=game.teams,winners=teams.filter(t=>t.winner===true);
  if(winners.length!==1||teams.some(t=>!Number.isSafeInteger(t.score)||t.score<0))return null;
  const team=winners[0],opponent=teams.find(t=>t.id!==team.id);
  // The official scoreboard supplies the explicit winner. Missing game details
  // are not contradictory; if they do name another team, wait for agreement.
  const detailWinner=game.liveDetails?.winnerTeamId;
  return (detailWinner==null||detailWinner===team.id)&&team.score>opponent.score?team:null;
}
const bracketSeed=value=>Number.isInteger(value)&&value>=1&&value<=16;
// ESPN's curated rank is a bracket seed only inside the specified NCAA
// men's championship competition. Never use regular-season rankings.
export function normalizeMarchMadnessSeeds(event,competition){
  const note=Array.isArray(competition?.notes)&&competition.notes.some(n=>n?.type==='event'&&
    /^Men['’]s Basketball Championship(?:\s*[-–—]\s+\S.{0,120})?$/i.test(String(n.headline??'').trim()));
  if(event?.season?.type!==3||!note||competition?.type?.id!=='6'||competition.type.abbreviation!=='TRNMNT')return null;
  const teams=competition.competitors;
  if(!Array.isArray(teams)||teams.length!==2||!teams.every(t=>/^\d+$/.test(String(t.id))&&String(t.id)===String(t.team?.id)&&bracketSeed(t.curatedRank?.current))||String(teams[0].id)===String(teams[1].id))return null;
  return {source:'espn-mens-tournament',eventId:String(event.id),competitionId:String(competition.id),
    teams:teams.map(t=>({id:String(t.id),seed:t.curatedRank.current}))};
}
export function marchMadnessUpset(game){
  const evidence=game?.marchMadnessSeeds;
  if(game?.league!=='NCAAB'||game.season?.type!==3||evidence?.source!=='espn-mens-tournament'||evidence.eventId!==game.eventId||
    evidence.competitionId!==game.competitionId||!Array.isArray(evidence.teams)||evidence.teams.length!==2||new Set(evidence.teams.map(t=>t?.id)).size!==2)return null;
  const winner=verifiedTeamFinal(game);
  if(!winner)return null;
  const loser=game.teams.find(t=>t.id!==winner.id);
  const winnerSeed=evidence.teams.find(t=>t?.id===winner.id)?.seed,loserSeed=evidence.teams.find(t=>t?.id===loser?.id)?.seed;
  return bracketSeed(winnerSeed)&&bracketSeed(loserSeed)&&winnerSeed>loserSeed?{winnerSeed,loserSeed}:null;
}
export function normalizeCelebrationPalette(team,league,competitorId){
  if(!leagues.includes(league)||!team?.id||String(team.id)!==String(competitorId))return null;
  const primary=hex(team.color);if(!primary)return null;
  return {source:'espn-scoreboard',teamId:String(team.id),primary,secondary:hex(team.alternateColor)};
}
export function teamFinalPalette(team){
  const p=team?.celebrationPalette,primary=hex(p?.primary),secondary=hex(p?.secondary);
  const verified=p?.source==='espn-scoreboard'&&p.teamId===team.id&&primary&&primary===hex(team.color);
  // Light palettes keep the actual primary, with a dark border and leg stripe.
  // Home/away designation does not establish which uniform was worn.
  const fill=verified?primary:'#9daab7',rgb=fill.slice(1).match(/../g).map(x=>parseInt(x,16));
  const light=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>165;
  return {primary:fill,accent:verified&&secondary&&secondary!==fill?secondary:light?'#203044':'#f1ecd9',trim:light?'#203044':'#f1ecd9',verified:Boolean(verified)};
}
function player(hockey,index,palette){
  if(hockey)return `<g class="pixel-player"><g transform="translate(14 26) scale(.6)">${renderHockeySkater(palette.primary,'celebrate',{trim:palette.trim,accent:palette.accent,skin:['#d8a079','#a86c4f','#e4bc96','#8c5844','#c68b61','#b77b5b'][index]})}</g></g>`;
  return `<g class="pixel-player" style="--hop:${index%2?'-2px':'-3px'}"><g transform="translate(14 29) scale(.6)">${renderFootballPlayer(palette.primary,'celebrate',{trim:palette.trim,accent:palette.accent,skin:['#d8a079','#a86c4f','#e4bc96','#8c5844','#c68b61','#b77b5b'][index]})}</g></g>`;
}
export const TEAM_FINAL_SURFACE_DURATION_MS=6400;
export function renderTeamFinalSurface(event,game){
  const team=verifiedTeamFinal(game);if(!team||event?.kind!=='win'||team.id!==event.teamId)return '';
  const p=teamFinalPalette(team),hockey=game.league==='NHL',positions=hockey?[[315,102,-45],[365,85,-30],[415,85,30],[465,102,45],[365,120,-25],[415,120,25]]:[[254,132,-30],[318,120,-20],[382,110,0],[446,120,20],[510,132,30],[382,145,0]];
  return `<g class="surface-team-final" data-team-final="${esc(event.key)}" aria-hidden="true" style="--pixel-primary:${p.primary};--pixel-accent:${p.accent};--pixel-trim:${p.trim}"${hockey?' clip-path="url(#rink-bounds)"':''} shape-rendering="crispEdges">${positions.map(([x,y,from],i)=>`<g transform="translate(${x} ${y})"><g class="pixel-arrival" style="--from:${from}px;--arrive:${i*50}ms"><ellipse cx="14" cy="40" rx="17" ry="3" fill="${hockey?'#819ead':'#103e35'}" opacity=".5"/>${player(hockey,i,p)}</g></g>`).join('')}</g>`;
}
// Two composited particle tracks, with static decorations inside each track.
const victoryBits=[
 [[5,14,-18],[15,39,50],[28,24,31],[8,65,43],[24,73,-25],[39,8,18],[47,88,34],[76,11,-31],[87,38,53],[92,72,19],[69,78,-48],[96,21,14]],
 [[3,33,47],[13,83,32],[24,13,-32],[31,52,20],[52,15,-24],[61,83,34],[73,38,-20],[83,65,55],[92,16,28],[97,49,-18]]
].map(points=>`<span class="victory-particles">${points.map(([x,y,tilt],i)=>`<b style="--x:${x}%;--y:${y}%;--tilt:${tilt}deg" class="victory-bit victory-bit-${i%3}"></b>`).join('')}</span>`).join('');
export function renderTeamFinal(event,game){
  const team=verifiedTeamFinal(game);if(!team||event?.kind!=='win'||team.id!==event.teamId)return '';
  const p=teamFinalPalette(team),hockey=game.league==='NHL',logo=safeTeamLogo(team.logo),rgb=p.primary.slice(1).match(/../g).map(v=>parseInt(v,16)).join(',');
  const accent=p.accent.slice(1).match(/../g).map(v=>parseInt(v,16)).join(',');
  const buzzer=verifiedBasketballBuzzer(game,team),proof=marchMadnessUpset(game);
  const upset=event.marchMadnessUpset&&proof&&JSON.stringify(proof)===JSON.stringify(event.marchMadnessUpset)?proof:null;
  const strip=game.teams.map(t=>`<span class="score-takeover-team"><span>${esc(t.code||t.name)}</span><b>${t.score}</b></span>`).join('<i aria-hidden="true">–</i>');
  return `<article class="celebration-card score-takeover team-final-reveal${upset?' team-final-upset':''} ${hockey?'score-takeover-goal':'score-takeover-touchdown'}" style="--celebration-color:${p.primary};--scoring-rgb:${rgb};--victory-accent:${accent}" aria-label="Final: ${esc(team.name)} win${upset?' (tournament upset)':''}"><div class="score-takeover-effects victory-effects" aria-hidden="true"><i class="victory-wash"></i><i class="victory-beams"></i>${victoryBits}</div><div class="score-takeover-strip"><div class="score-takeover-brand">COURTSIDE<span aria-hidden="true">/</span></div><div class="score-takeover-kicker">${esc(game.league)} · CONFIRMED FINAL</div><div class="score-takeover-scores">${strip}</div><span class="score-takeover-clock">FINAL</span></div><h2>${upset?'UPSET':buzzer?'BUZZER BEATER':'VICTORY'}</h2><div class="team-final-logo celebration-team-art ${logo?'has-logo':''}">${logo?`<img class="celebration-logo" src="${esc(logo)}" alt="${esc(team.name)}" referrerpolicy="no-referrer" decoding="async">`:''}<span class="celebration-monogram">${esc(team.code||team.name)}</span></div><div class="score-takeover-caption"><p class="score-takeover-name ${team.name.length>28?'score-takeover-long-name':''}">${esc(team.name)}</p><p class="score-takeover-detail"> ${upset?'NO. '+upset.winnerSeed+' OVER NO. '+upset.loserSeed+' · ':buzzer?.player?.name?esc(buzzer.player.name)+' · ':''}FINAL · ${game.teams.map(t=>`${esc(t.code||t.name)} ${t.score}`).join(' – ')}</p>${game.sample?'<small class="score-takeover-fictional">FICTIONAL REVIEW · NOT A REAL RESULT</small>':''}</div></article>`;
}
