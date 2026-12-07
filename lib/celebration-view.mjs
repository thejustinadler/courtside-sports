import {renderTeamFinal} from './team-final.mjs';
import {safeHeadshot,safeTeamLogo,safeTeamColor} from './images.mjs';
import {ufcResultSignature} from './ufc-winner.mjs';

export const CELEBRATION_DURATION_MS=8000;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text=value=>typeof value==='string'?value.trim():'';
const score=value=>Number.isSafeInteger(value)&&value>=0?String(value):'—';
const hasValue=value=>((typeof value==='number'&&Number.isFinite(value))||typeof value==='string')&&!['','—','-','N/A','null','undefined'].includes(String(value).trim());
const initials=name=>text(name).split(/\s+/).slice(0,2).map(word=>word[0]).join('')||'?';

// Never promote a passer, receiver or the first participant to scorer. Only the
// explicit scorer identity emitted by the source can receive the player billing.
function scorerFor(event,game){
  const scorerId=event.play?.scorerId,player=event.player;
  if(!scorerId||player?.id!==scorerId||!text(player.name)||player.teamId&&player.teamId!==event.teamId)return null;
  const directory=game.liveDetails?.players?.find(p=>p.id===scorerId&&(!p.teamId||p.teamId===event.teamId));
  return {...directory,...player,stats:directory?.stats||player.stats||[]};
}
function relevantStats(player,team,game){
  if(game.statsStale)return {scope:'',rows:[]};
  const playerRows=(player?.stats||[]).filter(s=>text(s.label)&&hasValue(s.value)&&!/^ytd|season/i.test(text(s.category)));
  const priority=stat=>/^(TD|G|A|PTS|SOG|YDS|REC)$|goals|assists|points|yards|shots|touchdowns/i.test(stat.label)?0:1;
  const rows=playerRows.map((s,index)=>({...s,index})).sort((a,b)=>priority(a)-priority(b)||a.index-b.index).map(s=>({label:[text(s.category),text(s.label)].filter(Boolean).join(' '),value:String(s.value)}));
  if(rows.length)return {scope:'PLAYER GAME TOTALS',rows:rows.filter((s,i,a)=>a.findIndex(x=>x.label.toLowerCase()===s.label.toLowerCase())===i).slice(0,2)};
  const index=(game.teams||[]).findIndex(t=>t.id===team.id);
  const teamRows=(game.stats||[]).filter(s=>text(s.label)&&hasValue(s.values?.[index]));
  // The UFC adapter also reports significant strikes received. Prefer the
  // winner's landed total when supplied, keeping every source label intact.
  if(game.league==='UFC')teamRows.sort((a,b)=>Number(!/significant strikes landed|takedowns/i.test(a.label))-Number(!/significant strikes landed|takedowns/i.test(b.label)));
  return {scope:game.league==='UFC'?'WINNER BOUT TOTALS':`${text(team.code)||'TEAM'} GAME TOTALS`,rows:teamRows.slice(0,2).map(s=>({label:text(s.label),value:String(s.values[index])}))};
}

// Winner art must belong to this exact fighter, never a safe-host image of an
// opponent. Use only supplied stance/headshot URLs; do not manufacture sources.
function winnerPortrait(team){
  if(!/^\d+$/.test(String(team?.id||'')))return null;
  for(const value of [team.stanceImage,team.image]){
    const src=safeHeadshot(value);if(!src)continue;
    const match=new URL(src).pathname.match(/^\/i\/headshots\/mma\/players\/(?:stance\/(?:left|right)|full)\/(\d+)\.(?:png|jpe?g|webp)$/i);
    if(match?.[1]===String(team.id))return src;
  }
  return null;
}
export function celebrationModel(event,game){
  const team=game?.teams?.find(t=>t.id===event?.teamId);
  if(!team||!['touchdown','goal','win'].includes(event.kind))return null;
  if(game.league==='UFC'){
    const result=game.ufcResult,signature=ufcResultSignature(game);
    if(event.kind!=='win'||!signature||event.resultSignature!==signature||result.winnerId!==event.teamId)return null;
    const treatment=result.kind==='decision'?'decision':result.method==='Submission'?'submission':'stoppage';
    return {ufc:true,win:true,team,treatment,corner:game.teams.findIndex(t=>t.id===team.id)===0?'red':'blue',headline:'WINNER',name:text(team.name),portrait:winnerPortrait(team),
      color:game.teams.findIndex(t=>t.id===team.id)===0?'#cc5461':'#5689ca',detail:[result.method,result.detail].filter(Boolean).join(' · '),
      clock:result.kind==='finish'&&result.finish?`Round ${result.finish.round} · ${result.finish.elapsed}`:'',clockLabel:'ELAPSED FINISH TIME',stats:{scope:'',rows:[]}};
  }
  const ufc=game.league==='UFC',win=event.kind==='win';
  const player=win?(ufc?{id:team.id,name:team.name,image:team.image,stats:[]}:null):scorerFor(event,game);
  const stats=relevantStats(player,team,game);
  return {team,player,ufc,win,stats,portrait:safeHeadshot(player?.image),logo:safeTeamLogo(team.logo),color:safeTeamColor(team.color),
    headline:event.kind==='touchdown'?'TOUCHDOWN':event.kind==='goal'?'GOAL!':ufc?'WINNER':'VICTORY',
    name:text(player?.name)||text(team.name)||text(team.code)||'Team',
    role:win?(ufc?'CONFIRMED WINNER':'FINAL RESULT'):player?'CONFIRMED SCORER':'TEAM SCORE',
    detail:win?(ufc?text(game.detail)||text(game.statusLabel)||`${team.name} wins`:`${team.name} wins`):text(event.play?.text),
    clock:[text(game.period),text(game.clock)].filter(Boolean).join(' · '),
    snapshot:game.sample?'FICTIONAL DEMO · NOT A REAL RESULT':win?'CONFIRMED FINAL':'AT SCORE UPDATE',
    clockLabel:ufc&&win?'REPORTED FINISH':win?'FINAL':'SOURCE CLOCK'};
}

// New score takeovers use only the existing delayed game's explicit source roles.
// Missing attribution stays team-only; a passer or assist is never promoted.
export function scoringTakeoverModel(event,game){
  if(!(['NFL','NCAAF'].includes(game?.league)&&event?.kind==='touchdown'||game?.league==='NHL'&&event?.kind==='goal'))return null;
  const base=celebrationModel(event,game);if(!base)return null;
  const context=game.liveDetails?.scoringContext;
  const exact=!game.statsStale&&!game.scoreboardStale&&!game.displayFrozen&&context?.source==='ESPN'&&context.gameId===game.id&&context.eventId===game.eventId&&context.competitionId===game.competitionId&&context.startsAt===game.startsAt&&JSON.stringify(context.teamIds)===JSON.stringify(game.teams.map(t=>t.id).sort());
  const rows=(game.liveDetails?.plays||[]).filter(p=>p.id===event.play?.id),play=rows.length===1?rows[0]:null;
  const same=exact&&play?.scoringType===event.kind&&play.teamId===event.teamId&&play.scorerId===event.play?.scorerId&&play.text===event.play?.text;
  const people=same?(play.participants||[]):[],scorers=people.filter(p=>p.id===play.scorerId&&/^(scorer|goal-scorer|touchdown-scorer)$/.test(p.role));
  const p=scorers.length===1?scorers[0]:null;
  const conflictingRole=p&&people.some(q=>q.id===p.id&&(/^(assister|assist)$/.test(q.role)||event.play?.type==='Passing Touchdown'&&q.role==='passer'));
  const verified=p&&!conflictingRole&&p.teamId===event.teamId&&p.name&&event.player?.id===p.id&&event.player.teamId===p.teamId&&event.player.name===p.name;
  const player=verified?p:null;
  const sport={NFL:'nfl',NCAAF:'college-football',NHL:'nhl'}[game.league],url=safeHeadshot(player?.image);
  // A safe hostname alone cannot prove whose image this is. Only the explicit
  // source headshot and exact athlete filename/sport are eligible. No action
  // photo or game-uniform claim is supported by this feed.
  const portrait=url&&/^\d+$/.test(player.id)&&new URL(url).pathname===`/i/headshots/${sport}/players/full/${player.id}.png`?url:null;
  const assists=verified&&event.kind==='goal'?people.filter(p=>p.role==='assister'&&p.teamId===event.teamId&&p.id!==player.id&&text(p.name)):[];
  const safeAssists=assists.length<=2&&new Set(assists.map(p=>p.id)).size===assists.length?assists.map(p=>p.name):[];
  const type=event.play?.type,knownType=typeof type==='string'&&/^(Passing|Rushing|Punt Return|Kickoff Return|Interception Return|Fumble Return|Blocked Punt Return|Blocked Field Goal Return) Touchdown$/i.test(type)?type:'';
  const yards=Number.isSafeInteger(event.play?.statYardage)&&event.play.statYardage>=0&&event.play.statYardage<=109?event.play.statYardage:null;
  const detail=event.kind==='goal'?(safeAssists.length?`Assists · ${safeAssists.join(' · ')}`:''):[knownType,yards!==null?`${yards} yards`:''].filter(Boolean).join(' · ');
  return {...base,player,portrait,name:player?.name||base.team.name,headline:event.kind==='goal'?'GOAL':'TOUCHDOWN',detail,artKind:portrait?'source-headshot':'team',role:player?'CONFIRMED SCORER':'TEAM SCORE'};
}
function renderScoringTakeover(event,game){
  const m=scoringTakeoverModel(event,game);if(!m)return '';
  const rgb=m.color.slice(1).match(/../g).map(v=>parseInt(v,16)).join(',');
  const strip=game.teams.map(t=>`<span class="score-takeover-team"><span>${esc(text(t.code)||t.name)}</span><b>${score(t.score)}</b></span>`).join('<i aria-hidden="true">–</i>');
  const crestTile=m.portrait&&m.logo?`<img class="score-crest-tile" src="${esc(m.logo)}" alt="" referrerpolicy="no-referrer" decoding="async">`:'';
  const crestRows=crestTile?`<div class="score-crest-rows" aria-hidden="true"><div class="score-crest-track">${crestTile.repeat(8)}</div><div class="score-crest-track">${crestTile.repeat(8)}</div></div>`:'';
  return `<article class="celebration-card score-takeover score-takeover-scoring score-takeover-${event.kind} ${m.portrait?'score-takeover-photo':'score-takeover-fallback'}" style="--celebration-color:${m.color};--scoring-rgb:${rgb}" aria-label="${m.headline}: ${esc(m.name)}"><div class="score-takeover-effects" aria-hidden="true"><i class="score-takeover-light"></i>${event.kind==='goal'?'<i class="score-takeover-ice"></i>':'<i class="score-takeover-ribbon"></i>'}</div><div class="score-takeover-strip"><div class="score-takeover-brand">COURTSIDE<span aria-hidden="true">/</span></div><div class="score-takeover-kicker">${esc(game.league)} · ${game.sample?'FICTIONAL REVIEW':'AT SCORE UPDATE'}</div><div class="score-takeover-scores">${strip}</div><span class="score-takeover-clock">${esc(m.clock||'—')}</span></div><h2>${m.headline}</h2><div class="score-takeover-art celebration-visual ${m.portrait?'has-portrait':''}">${crestRows}${teamArt(m)}${m.portrait?`<img class="celebration-portrait score-takeover-headshot" src="${esc(m.portrait)}" alt="${esc(m.name)} source headshot" referrerpolicy="no-referrer" decoding="async">`:''}</div><div class="score-takeover-caption"><div class="score-takeover-identity">${m.portrait&&m.logo?`<span class="score-takeover-team-mark"><img class="score-takeover-team-logo" src="${esc(m.logo)}" alt="${esc(m.team.name||m.team.code)} logo" referrerpolicy="no-referrer" decoding="async"></span>`:''}<div class="score-takeover-identity-copy"><p class="score-takeover-name ${m.name.length>22?'score-takeover-long-name':''}">${esc(m.name)}</p>${m.detail?`<p class="score-takeover-detail">${esc(m.detail)}</p>`:''}${game.sample?'<small class="score-takeover-fictional">FICTIONAL DEMO · NOT A REAL RESULT</small>':''}</div></div></div></article>`;
}

function teamArt(model){
  return `<span class="celebration-team-art ${model.logo?'has-logo':''}">${model.logo?`<img class="celebration-logo" src="${esc(model.logo)}" alt="" referrerpolicy="no-referrer" decoding="async">`:''}<span class="celebration-monogram">${esc(model.ufc?initials(model.name):text(model.team.code).slice(0,8)||initials(model.name))}</span></span>`;
}
export function renderCelebration(event,game){
  const m=celebrationModel(event,game);if(!m)return '';
  if(m.ufc)return `<article class="celebration-card celebration-broadcast celebration-ufc-reveal ufc-finish-spotlight ufc-win-${m.treatment} ufc-corner-${m.corner}" style="--celebration-color:${m.color}" aria-label="Winner: ${esc(m.name)}"><div class="ufc-finish-lights" aria-hidden="true"><i class="ufc-finish-sweep"></i></div><div class="ufc-finish-strip"><span>UFC <b>OCTAGON SPOTLIGHT</b></span><strong>${m.treatment==='decision'?'DECISION':'FINISH'}</strong></div><h2>WINNER</h2><div class="ufc-winner-art celebration-visual ${m.portrait?'has-portrait':''}"><span class="celebration-team-art"><span class="celebration-monogram">${esc(initials(m.name))}</span></span>${m.portrait?`<img class="celebration-portrait ufc-finish-portrait" src="${esc(m.portrait)}" alt="${esc(m.name)}" referrerpolicy="no-referrer" decoding="async">`:''}</div><div class="ufc-finish-caption"><p class="ufc-winner-name ${m.name.length>28?'ufc-winner-long-name':''}">${esc(m.name)}</p><p class="ufc-winner-method">${esc(m.detail)}</p>${m.clock?`<p class="ufc-winner-finish"><strong>${esc(m.clock)}</strong><span>${m.clockLabel}</span></p>`:''}<p class="ufc-winner-source">${game.sample?'FIXTURE REVIEW · NOT LIVE':'RESULT REPORTED BY ESPN'}</p></div></article>`;
  if(['touchdown','goal'].includes(event.kind)&&['NFL','NCAAF','NHL'].includes(game.league))return renderScoringTakeover(event,game);
  if(event.kind==='win'&&['NFL','NCAAF','NHL','NBA','NCAAB'].includes(game.league))return renderTeamFinal(event,game);
  const art=teamArt(m),teams=game.teams||[];
  // The team art remains behind the headshot. An unavailable/failed portrait
  // falls back to an actual team logo, then readable team initials, without a
  // guessed player photo or a manufactured image URL.
  const visual=`<div class="celebration-visual ${m.portrait?'has-portrait':''}">${art}${m.portrait?`<img class="celebration-portrait" src="${esc(m.portrait)}" alt="" referrerpolicy="no-referrer" decoding="async">`:''}</div>`;
  const scoreStrip=m.ufc?`<div class="celebration-bout"><b>${esc(m.name)}</b><span>WINNER</span><small>vs. ${esc(teams.find(t=>t.id!==m.team.id)?.name||'Opponent')}</small></div>`:teams.map(t=>`<div class="celebration-score-team ${t.id===m.team.id?'scoring-team':''}"><span>${esc(text(t.code)||text(t.name))}</span><b>${score(t.score)}</b></div>`).join('<i class="celebration-score-divider">:</i>');
  return `<article class="celebration-card celebration-broadcast celebration-${esc(event.kind)} ${m.ufc?'celebration-ufc':''}" style="--celebration-color:${m.color}"><div class="celebration-topline"><span class="celebration-kicker">${game.sample?'FICTIONAL DEMO':m.win?'CONFIRMED FINAL':'CONFIRMED SCORE'}</span><span class="celebration-league">${esc(game.league)}</span></div><div class="celebration-hero">${visual}<div class="celebration-identity"><span class="celebration-role">${esc(m.role)}</span><p class="celebration-name ${m.name.length>28?'long-celebration-name':''}">${esc(m.name)}</p>${m.player&&!m.ufc?`<p class="celebration-team-name">${esc(m.team.name)}</p>`:''}<span class="celebration-identity-rule"></span></div></div><div class="celebration-message"><h2>${m.headline}</h2>${m.detail?`<p class="celebration-detail">${esc(m.detail)}</p>`:''}</div><div class="celebration-scoreboard"><div class="celebration-score">${scoreStrip}</div><div class="celebration-clock"><strong>${esc(m.clock|| (m.win?'FINAL':'—'))}</strong><span>${esc(m.clockLabel)}</span></div></div>${m.stats.rows.length?`<div class="celebration-stats"><span class="celebration-stats-scope">${esc(m.stats.scope)}</span><div class="celebration-stat-values">${m.stats.rows.map(stat=>`<div class="celebration-stat"><b>${esc(stat.value)}</b><span>${esc(stat.label)}</span></div>`).join('')}</div></div>`:''}<p class="celebration-footer">${esc(m.snapshot)}<span>${m.win?'RESULT REPORTED BY SOURCE':'SCORE &amp; TOTALS ARE SOURCE SNAPSHOTS'}</span></p></article>`;
}
