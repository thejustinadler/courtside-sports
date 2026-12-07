import {boxingPromotionMark,basketballMatchupConferences,collegeMatchupConferences,safeHeadshot,safeTeamLogo,safeTeamColor,previewLogoTransform,tvHeaderLogoTransform} from '/images.mjs';
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function teamMark(team, {fighter = false, large = false, tvHeader = false} = {}) {
  const src = fighter ? safeHeadshot(team.image) : safeTeamLogo(team.logo);
  const code = fighter&&!large?String(team.name||team.code||'?').trim().split(/\s+/).map(word=>word[0]).slice(0,2).join('').toUpperCase():String(team.code || team.name || '?').slice(0, fighter ? 16 : 5);
  return `<span class="team-mark ${large ? 'team-mark-large' : ''} ${fighter ? 'fighter-mark' : ''} ${src ? 'has-image' : ''}" style="--team:${safeTeamColor(team.color)}">${src ? `<img${tvHeader&&large&&!fighter?' class="tv-header-logo-normalize" crossorigin="anonymous"':''} src="${escapeHtml(src)}" alt="" referrerpolicy="no-referrer" decoding="async">` : ''}<span class="mark-fallback">${escapeHtml(code)}</span></span>`;
}
export function teamIdentity(team, options = {}) {
  return `<span class="team-identity">${teamMark(team, options)}<span class="team-name">${escapeHtml(team.name || 'Team not supplied')}</span></span>`;
}
export function matchupNames(game) {
  return game.teams.map(team => teamIdentity(team, {fighter: game.league === 'UFC'})).join('<span class="matchup-vs">vs</span>');
}
const previewLogoCache=new Map();
function normalizePreviewLogo(image) {
  const tvHeader=Boolean(image?.classList?.contains('tv-header-logo-normalize'));
  if((!tvHeader&&!image?.classList?.contains('preview-logo-normalize'))||!image.complete||!image.naturalWidth)return;
  try {
    const key=(tvHeader?'tv-header:':'')+(image.currentSrc||image.src);let transform=previewLogoCache.get(key);
    if(!transform){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
      const context=canvas.getContext('2d',{willReadFrequently:true});if(!context)return;
      const ratio=128/Math.max(image.naturalWidth,image.naturalHeight),width=image.naturalWidth*ratio,height=image.naturalHeight*ratio;
      context.drawImage(image,(128-width)/2,(128-height)/2,width,height);
      const pixels=context.getImageData(0,0,128,128).data;let left=128,top=128,right=0,bottom=0;
      for(let y=0;y<128;y++)for(let x=0;x<128;x++)if(pixels[(y*128+x)*4+3]>16){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);}
      transform=(tvHeader?tvHeaderLogoTransform:previewLogoTransform)({left:left/128,top:top/128,right:right/128,bottom:bottom/128});
      if(previewLogoCache.size>=64)previewLogoCache.delete(previewLogoCache.keys().next().value);previewLogoCache.set(key,transform);
    }
    image.style.transform=`translate(${transform.x}%,${transform.y}%) scale(${transform.scale})`;
    if(tvHeader)image.dataset.tvHeaderLogoNormalized='true';
    else image.dataset.previewLogoNormalized='true';
  } catch { /* Unsupported/tainted images keep their original safe layout. */ }
}
export function installImageFallbacks() {
  document.addEventListener('load',event=>normalizePreviewLogo(event.target),true);

  document.addEventListener('load',event=>{if(event.target?.classList?.contains('league-logo-image'))event.target.closest('.league-mark')?.classList.add('league-logo-loaded');},true);
  document.addEventListener('error',event=>{if(event.target?.classList?.contains('league-logo-image')){event.target.hidden=true;event.target.closest('.league-mark')?.classList.remove('league-logo-loaded');}},true);
  document.addEventListener('load',event=>{if(event.target?.classList?.contains('conference-mark-image'))event.target.parentElement.classList.add('conference-mark-ready');},true);
  document.addEventListener('error',event=>{if(event.target?.classList?.contains('conference-mark-image'))event.target.parentElement.classList.remove('conference-mark-ready');},true);
  // SVG surface artwork keeps its home-team text until the real logo loads.
  document.addEventListener('load', event => {
    if(event.target?.classList?.contains('surface-brand-image'))event.target.closest('.surface-brand')?.classList.add('surface-logo-loaded');
  },true);
  document.addEventListener('error', event => {
    if(event.target?.classList?.contains('surface-brand-image')){
      event.target.style.display='none';event.target.closest('.surface-brand')?.classList.remove('surface-logo-loaded');
    }
  },true);
  document.addEventListener('error', event => {
    if (event.target instanceof HTMLImageElement && event.target.closest('.team-mark')) {
      event.target.hidden = true;
      event.target.parentElement.classList.add('image-missing');
    }
  }, true);
}

// Official league assets observed in ESPN scoreboard league metadata.
const leagueMarks=Object.freeze({NFL:'https://a.espncdn.com/i/teamlogos/leagues/500-dark/nfl.png',NHL:'https://a.espncdn.com/i/teamlogos/leagues/500-dark/nhl.png',NCAAF:'https://a.espncdn.com/redesign/assets/img/icons/NCAASports_Football.png',NBA:'/nba-league.png',UFC:'https://a.espncdn.com/i/teamlogos/leagues/500/ufc.png'});
export function leagueMark(league){
  const label=String(league||'Sport'),src=Object.hasOwn(leagueMarks,label)?leagueMarks[label]:null;
  return `<span class="league-mark" role="img" aria-label="${escapeHtml(label)}">${src?`<img class="league-logo-image" src="${src}" alt="" referrerpolicy="no-referrer" decoding="async">`:''}<span class="league-mark-fallback">${escapeHtml(label)}</span></span>`;
}

// Original stepped-corner glove for unbranded or unavailable boxing art.
// A regular fallback remains until the existing image load handler confirms a mark.
const boxingGlove='<svg class="boxing-pixel-glove" viewBox="0 0 32 32" shape-rendering="crispEdges" aria-hidden="true"><path fill="#120f18" d="M8 3h14v2h4v3h3v11h-2v3h-3v7H10v-3H7v-2H4V13h2V7h2z"/><path fill="#dc524e" d="M9 5h12v2h4v3h2v8h-2v3h-3v3H11v-2H8v-2H6v-5h2V9h1z"/><path fill="#f58b72" d="M10 7h10v2h4v2h-3v-1h-9v2h-2zM7 15h3v2h2v4H9v-2H7z"/><path fill="#a73341" d="M24 14h3v4h-2v3h-3v3H12v-3h10v-2h2zM11 16h3v4h-2v-2h-1z"/><path fill="#b5454d" d="M12 25h10v3H12z"/><path fill="#fcbda0" d="M13 26h8v1h-8z"/></svg>';
function boxingPreviewMark(game){
 const mark=boxingPromotionMark(game);
 const asset=mark?`<img class="league-logo-image boxing-promotion-image" src="${mark.src}" width="${mark.width}" height="${mark.height}" alt="${mark.name}" referrerpolicy="no-referrer" decoding="async">`:'';
 return `<span class="league-mark boxing-promotion-mark">${asset}<span class="league-mark-fallback boxing-glove-fallback" role="img" aria-label="Boxing">${boxingGlove}</span></span>`;
}

// A matchup's emblem differs from navigation, which still identifies NCAAF.
export function matchupLeagueMark(game){
  if(game?.league==='BOXING'&&game.status==='scheduled')return boxingPreviewMark(game);
  const basketball=game?.league==='NCAAB';
  const rows=basketball?basketballMatchupConferences(game):collegeMatchupConferences(game);
  if(!rows.length)return leagueMark(game?.league);
  const key=rows.map(r=>r.id+':'+(r.team?.id||'')).join('/');
  const assets=rows.map(r=>`<span class="conference-mark-slot" data-conference-id="${r.id}" title="${escapeHtml(r.team?r.team.name+': '+r.name:r.name)}"><img class="conference-mark-image" src="${r.src}" alt="${escapeHtml(r.team?r.team.name+': '+r.name:r.name)}" decoding="async"></span>`).join('');
  return `<span class="league-mark conference-game-mark${rows.length===2?' conference-game-pair':''}" data-conference-badge="${key}"><span class="conference-mark-pieces">${assets}</span><span class="league-mark-fallback conference-mark-fallback">${basketball?'NCAAB':'NCAAF'}</span></span>`;
}

// Use only the already-selected delayed snapshot. Never join live standings
// here: a completed raw game can update a record before the TV reaches it.
export function renderTeamStanding(team,game){
  if(!game||game.league==='UFC'||game.displayFrozen||game.scoreboardStale||game.displayBuffering)return '';
  const record=typeof team?.record==='string'?team.record.trim():'';
  if(!/^\d{1,3}\s*[-–]\s*\d{1,3}(?:\s*[-–]\s*\d{1,3})?$/.test(record))return '';
  return `<span class="featured-team-standing" aria-label="Season record ${escapeHtml(record)}">${escapeHtml(record.replace(/\s*[-–]\s*/g,'–'))}</span>`;
}

// An icon is evidence of CURRENT delayed possession, never the held/replay spot.
export function confirmedHeaderPossession(game,now=Date.now()){
 if(!['NFL','NCAAF'].includes(game?.league)||game.status!=='inprogress'||game.displayFrozen||game.displayBuffering||game.scoreboardStale||game.statsStale)return null;
 if(/half.?time|intermission|end.?period|end of|suspend|delay|kickoff|extra point|two.point conversion/i.test([game.scheduleStatus,game.statusLabel,game.detail].join(' ')))return null;
 const delay=Number.isFinite(game.displayDelaySeconds)?Math.max(0,Math.min(120,game.displayDelaySeconds))*1000:0,clock=now-delay;
 const fresh=stamp=>{const age=clock-Date.parse(stamp||'');return Number.isFinite(age)&&age>=0&&age<90000;};
 if(!fresh(game.scoreboardFetchedAt)||!fresh(game.statsFetchedAt))return null;
 const s=game.footballSituation,f=game.liveDetails?.fieldState,latest=game.liveDetails?.latestPlayId,period=/^Q([1-9]\d*)$/.exec(game.period||'')?.[1]*1;
 if(!game.id||!game.competitionId||game.teams?.length!==2||game.teams[0].id===game.teams[1].id||!s||s.gameId!==game.id||s.competitionId!==game.competitionId||s.fetchedAt!==game.scoreboardFetchedAt||s.period!==period||!period||!latest||s.sourcePlayId!==latest)return null;
 if(!f||f.gameId!==game.id||f.held||f.phase!=='scrimmage'||f.sourcePlayId!==latest||!Number.isInteger(f.down)||f.down<1||f.down>4||s.down!==f.down)return null;
 const owner=s.spot?.teamId;
 if(typeof owner!=='string'||game.teams.filter(t=>t.id===owner).length!==1||f.spot?.teamId!==owner||!Number.isFinite(s.spot?.x)||s.spot.x<=0||s.spot.x>=100||f.spot.x!==s.spot.x)return null;
 const board=game.scoringSituation;if(board&&(!board.stale&&board.fetchedAt===game.scoreboardFetchedAt)&&board.possessionTeamId!==owner)return null;
 return owner;
}
export function liveTeamNameLines(team,game){
 const full=String(team?.name||'Team not supplied').trim().replace(/\s+/g,' '),p=team?.headerName;
 if(p&&p.teamId===team.id&&p.league===game.league&&p.fullName===full&&['espn-scoreboard','espn-catalog'].includes(p.source)&&typeof p.location==='string'&&typeof p.nickname==='string'&&`${p.location} ${p.nickname}`.toLowerCase()===full.toLowerCase())return [p.location,p.nickname];
 // Pure visual balance for unknown metadata: both lines still contain the
 // unchanged full name, without claiming either fragment is a market/mascot.
 const words=full.split(' ');let split=words.length>1?1:words.length,best=Infinity;
 for(let i=1;i<words.length;i++){const a=words.slice(0,i).join(' '),b=words.slice(i).join(' '),cost=Math.max(a.length,b.length);if(cost<best){best=cost;split=i;}}
 return [words.slice(0,split).join(' '),words.slice(split).join(' ')];
}
export function renderLiveTeamName(team,game){
 const [first,second]=liveTeamNameLines(team,game),football=['NFL','NCAAF'].includes(game.league),owns=football&&confirmedHeaderPossession(game)===team.id;
 const icon=football?`<span class="header-possession-slot${owns?' has-possession':''}"${owns?' role="img" aria-label="Possession"':' aria-hidden="true"'}><svg viewBox="0 0 28 18" aria-hidden="true"><path d="M1 9C7-1 21-1 27 9C21 19 7 19 1 9Z" fill="#f6dfad" stroke="#111a18" stroke-width="2"/><path d="M8 9H20M11 6V12M14 6V12M17 6V12" fill="none" stroke="#56351f" stroke-width="1.7"/></svg></span>`:'';
 return `<h2 class="two-line-team-name" title="${escapeHtml(team.name)}"><span class="header-name-line"><span class="header-name-text">${escapeHtml(first)}</span></span><span class="header-name-line header-nickname">${icon}<span class="header-name-text">${escapeHtml(second)||'&#160;'}</span></span></h2>`;
}
export function renderPreviewTeamName(team,game){
 const [first,second]=liveTeamNameLines(team,game);
 const rank=game.league==='NCAAB'&&Number.isInteger(team.rank)&&team.rank>=1&&team.rank<=25?`<sup class="basketball-rank">#${team.rank}</sup> `:'';
 return `<h2 class="two-line-team-name preview-two-line-team-name" title="${escapeHtml(team.name)}"><span class="header-name-line"><span class="header-name-text">${escapeHtml(first)}</span></span><span class="header-name-line header-nickname"><span class="header-name-text">${rank}${escapeHtml(second)||'&#160;'}</span></span></h2>`;
}
export function fitLiveTeamNames(root=document){
 for(const h of root.querySelectorAll('.two-line-team-name')){
  h.style.fontSize='';let size=parseFloat(getComputedStyle(h).fontSize);
  // Re-measure after each bounded fit: variable/system font metrics need not
  // scale linearly with font size. Parent scrollWidth misses leftward overflow
  // on the right-aligned home row, so measure each actual text item instead.
  for(let pass=0;pass<4;pass++){
   let ratio=1;
   for(const line of h.querySelectorAll('.header-name-line')){const text=line.querySelector('.header-name-text'),slot=line.querySelector('.header-possession-slot'),space=line.clientWidth-(slot?slot.offsetWidth+5:0)-1,width=text?Math.max(text.scrollWidth,text.offsetWidth):0;if(width>space&&space>0)ratio=Math.min(ratio,space/width);}
   if(ratio>=1)break;size=Math.floor(size*ratio*100)/100;h.style.fontSize=`${size}px`;
  }
 }
}

// Missing-provider sentinels are not venue names; leave genuine names intact.
export function venueLabel(value){
  if(typeof value!=='string')return '';
  const label=value.trim();
  return /^(?:(?:event )?location|venue) (?:not supplied|unavailable)\.?$/i.test(label)?'':label;
}
