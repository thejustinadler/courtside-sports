import {controllerGameList} from '/controller-games.mjs';
import {createPlaylistAdmin} from '/playlist-admin.js';
import {createFavoritePicker} from '/favorite-picker.js';
import {renderOdds} from '/odds-ui.mjs';
import {LEAGUES} from '/model.mjs';
import {BULK_LEAGUES,todaySelection,addTodaySelection} from '/today-selection.mjs';
import {matchupNames,installImageFallbacks,venueLabel} from '/team-ui.js';
installImageFallbacks();
import {formatStart,isFavorite,scheduleCards,scheduleWindow} from '/schedule.mjs';
const $=s=>document.querySelector(s);const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state=null,saved=null,pending=false,loading=null,dirty=false,selectedId=null,selectedIds=[],upcomingLimit=12,activeTab='game',nonGameDirty=false;
const bulkSports=new Set();
let controllerClockOffset=0,pickerTimeKey=null;
const controllerNow=()=>Date.now()+controllerClockOffset;
const pickerRows=config=>controllerGameList(state.feed.games,config,state.controllerGames?.finished,controllerNow(),{feed:state.feed,enabledLeagues:state.config.leagues});
const pickerClockKey=config=>{const list=pickerRows(config);return JSON.stringify([list.date,list.upcomingDate,list.games.map(g=>[g.id,g.status])]);};
const lockFields=locked=>document.querySelectorAll('#settingsForm fieldset').forEach(f=>f.disabled=locked);
const toggledPicks=()=>{
 const applied=saved?.selectedIds??[];
 return selectedIds.filter(id=>!applied.includes(id)).length+applied.filter(id=>!selectedIds.includes(id)).length;
};
const saveState=()=>{
 const count=toggledPicks();
 $('#saveState').textContent=dirty?(count?`${count} unsaved lineup change${count===1?'':'s'}`:'Unsaved changes'):'Saved settings';
 $('#saveState').classList.toggle('is-unsaved',dirty);
 $('#save').textContent=dirty&&(nonGameDirty&&activeTab==='game'||count&&activeTab!=='game'||nonGameDirty&&count)?'Apply changes':activeTab==='game'?'Apply lineup':'Save settings';
};
const notice=(text,error=false)=>{$('#saveStatus').textContent=text;$('#saveStatus').classList.toggle('error-text',error);saveState();if(text==='Saving…')$('#saveState').textContent='Saving changes…';};
const playlistAdmin=createPlaylistAdmin({isBusy:()=>pending||!state,onChange(message,error=false,changed=true){if(changed){dirty=true;nonGameDirty=true;}notice(message,error);}});
const favoritePicker=createFavoritePicker({root:$('#favoritePicker'),directoryStatus:$('#favoriteDirectoryStatus'),enabledLeagues:()=>[...document.querySelectorAll('[name="league"]:checked')].map(i=>i.value),onChange(){dirty=true;nonGameDirty=true;notice('Favorite teams updated. Save to apply.');if(state)renderPicker(readConfig());}});
function readConfig(){
  return {...saved,bottomPanel:$('#bottomPanel').checked?'fantasy':'leaderboards',tvPlaylist:playlistAdmin.read(),statsCards:playlistAdmin.readCards(),standbyArenaMode:$('#standbyArenaMode').value,gamesPaused:false,autoRemoveFinished:$('#autoRemoveFinished').checked,gameScroll:{mode:$('#gameScrollMode').value,paused:$('#gameScrollPaused').checked,liveLeagues:[...document.querySelectorAll('[name="liveLeague"]:checked')].map(i=>i.value).filter(l=>l!=='BOXING'),upcomingLeagues:[...document.querySelectorAll('[name="upcomingLeague"]:checked')].map(i=>i.value)},nflDelaySeconds:Number($('#nflDelaySeconds').value),nhlDelaySeconds:Number($('#nhlDelaySeconds').value),ncaafDelaySeconds:Number($('#ncaafDelaySeconds').value),ufcDelaySeconds:Number($('#ufcDelaySeconds').value),nbaDelaySeconds:Number($('#nbaDelaySeconds').value),ncaabDelaySeconds:Number($('#ncaabDelaySeconds').value),date:'',displayView:'game',lookaheadDays:7,timeZone:$('#timeZone').value.trim(),upcomingFavoritesOnly:false,showUpcomingGames:['auto','upcoming'].includes($('#gameScrollMode').value),mode:$('#displayMode').value,selectedId:selectedIds[0]||'',selectedIds:[...selectedIds],rotateSeconds:Number($('#rotateSeconds').value),favorites:favoritePicker.getValues(),liveLeagues:[...document.querySelectorAll('[name="liveLeague"]:checked')].map(i=>i.value).filter(l=>l!=='BOXING'),upcomingLeagues:[...document.querySelectorAll('[name="upcomingLeague"]:checked')].map(i=>i.value),leagues:[...document.querySelectorAll('[name="league"]:checked')].map(i=>i.value),rotation:selectedIds.length>1,showStats:$('#showStats').checked,showPlays:$('#showPlays').checked,showCelebrations:$('#showCelebrations').checked,allNflTouchdownAlerts:$('#allNflTouchdownAlerts').checked,marchMadness:$('#marchMadness').checked,priorities:{}};
}
function pickerConfig(config){
  const league=$('#pickerLeague').value;
  return {...config,date:'',lookaheadDays:7,leagues:league?config.leagues.filter(l=>l===league):config.leagues,upcomingFavoritesOnly:false};
}
function matchesSearch(game){
  const query=$('#upcomingSearch').value.trim().toLocaleLowerCase();
  return !query||[game.title,game.cardTitle,...(game.teams||[]).flatMap(t=>[t.name,t.code])].join(' ').toLocaleLowerCase().includes(query);
}
const cardKey=g=>['UFC','BOXING'].includes(g.league)&&g.eventId?`${g.league.toLowerCase()}-card:${g.eventId}`:null;
const pickKey=g=>cardKey(g)||g.id;
const pickButton=g=>{
 const id=pickKey(g),applied=(saved?.selectedIds??[]).includes(id),picked=selectedIds.includes(id),queued=applied!==picked;
 const action=queued?(picked?'✓ Queued':'Undo removal'):picked?'✓ Picked':cardKey(g)?'+ Add card':'+ Add';
 return `<button type="button" class="select-upcoming${queued?' is-queued':''}" data-select-game="${esc(id)}" aria-pressed="${picked}" aria-label="${esc(picked?'Remove '+(g.cardTitle||g.title||id):'Add '+(g.cardTitle||g.title||id))}">${action}</button>`;};
const compactMatchup=game=>(game.teams||[]).slice(0,2).map(team=>esc(team.name||team.code||'Team')).join(' vs. ');
function renderSports(config){
 const active=$('#pickerLeague').value||'';
 $('#pickerSports').innerHTML=['',...config.leagues].map(league=>`<button type="button" data-picker-sport="${esc(league)}" aria-pressed="${active===league}">${league?esc(league):'All sports'}</button>`).join('');
}

function renderSelection(){
  const redzone=$('#displayMode').value==='redzone';
  $('#rotationHelp').textContent=redzone?'All live NFL games join automatically, even when NFL is hidden in picker filters. Scoring threats get priority; every game still gets a turn. With no live NFL games, upcoming Sunday previews rotate until kickoff. Manual picks stay saved.':'Selected live games rotate first. When none are live, upcoming games rotate. Each favorite without a selected game can show its next scheduled game without changing your picks.';
  const applied=saved?.selectedIds??[],games=state.feed.games,entries=state.feed.rotation?.entries??[];
  const resolved=applied.map(id=>games.find(g=>g.id===entries.find(e=>e.id===id)?.gameId)||games.find(g=>g.id===id||cardKey(g)===id)).filter(Boolean);
  const live=resolved.filter(g=>g.status==='inprogress'&&!g.scoreboardStale&&!g.selectedSnapshot),upcoming=resolved.filter(g=>g.status==='scheduled');
  const single=live.length===1?live[0]:!live.length&&upcoming.length===1?upcoming[0]:null;
  const count=toggledPicks(),autoPreview=!applied.length&&entries.length>0&&saved.mode!=='redzone';
  $('#lineupTitle').textContent=saved.mode==='redzone'?'NFL Red Zone':single?(single.title||single.cardTitle||'One game selected'):live.length?`${live.length} live games rotating`:upcoming.length?`${upcoming.length} upcoming games`:autoPreview?'Favorite preview':applied.length?'Saved lineup':'No games selected';
  $('#lineupMeta').textContent=`${applied.length} saved pick${applied.length===1?'':'s'}${count?` · ${count} change${count===1?'':'s'} queued`:applied.length?` · ${live.length} live, ${upcoming.length} upcoming`:''}`;
  const rows=selectedIds.map(id=>{
    const game=state.feed.games.find(g=>g.id===id||cardKey(g)===id);
    const title=game?((cardKey(game)===id?game.cardTitle:null)||game.title||game.teams.map(t=>t.name).join(' vs ')):'Saved game not in this feed';
    return `<div class="saved-pick"><span><b>${esc(title)}</b><small>${game?esc(game.league)+' · '+esc(cardKey(game)===id?(game.league==='BOXING'?'Full card · bouts rotate':'Full card · live bout priority · remaining fights rotate'):game.statusLabel||game.status):'Your pick stays saved until you remove it.'}</small></span><button type="button" data-remove-game="${esc(id)}" aria-label="Remove ${esc(title)}">Remove</button></div>`;
  }).join('');
  $('#selectedGame').innerHTML=`<span class="eyebrow">${redzone?'SAVED MANUAL PICKS':dirty?'YOUR NEXT LINEUP':'SELECTED FOR TV'} · ${selectedIds.length}/32</span>${rows||'<b>No manual games selected</b><small>Add games below, then save to display.</small>'}`;
}
function renderCurrent(config=saved){
  const c=pickerConfig(config);
  const seenCards=new Set();
  const rows=pickerRows(c).games.filter(g=>g.status!=='scheduled'&&c.leagues.includes(g.league)&&matchesSearch(g)).sort((a,b)=>(a.status==='inprogress'?0:1)-(b.status==='inprogress'?0:1)).filter(g=>{const id=cardKey(g);if(!id)return true;if(seenCards.has(id))return false;seenCards.add(id);return true;});
  const live=rows.filter(g=>g.status==='inprogress'),recent=rows.filter(g=>g.status!=='inprogress'),recentOpen=$('#games .recent-games')?.open;
  $('#currentCount').textContent=`${live.length} live`;
  const card=g=>`<article class="game-option compact-game ${selectedIds.includes(pickKey(g))?'is-selected':''}"><span class="compact-game-league" data-league="${esc(g.league)}">${esc(g.league)}</span><div class="compact-game-copy"><b class="matchup-heading">${cardKey(g)?esc(g.cardTitle||'UFC fight card'):compactMatchup(g)}</b><small>${cardKey(g)?esc(g.league)+' card':g.teams.map(t=>t.score===null?'—':esc(t.score)).join('–')+(g.clock?' · '+esc(g.period)+' '+esc(g.clock):'')+(g.status==='final'?' · Final':'')}</small></div>${pickButton(g)}</article>`;
  $('#games').innerHTML=(live.map(card).join('')||'<p class="help compact-empty">No live games match your filters.</p>')+(recent.length?`<details class="recent-games"${recentOpen?' open':''}><summary>Recent finals · ${recent.length}</summary>${recent.map(card).join('')}</details>`:'');
}
function renderBulkToday(){
  if(!state)return;
  const summary=todaySelection(state.feed,controllerNow());
  $('#bulkTodayDate').textContent=`${summary.date} · Toronto · scheduled and live only`;
  $('#bulkTodaySports').innerHTML=summary.leagues.map(row=>`<label class="bulk-sport ${row.available?'':'is-unavailable'}"><input type="checkbox" name="bulkSport" value="${row.league}" ${bulkSports.has(row.league)?'checked':''}><span><b>${row.league}</b><small>${row.available?`${row.count} ${row.league==='UFC'?(row.count===1?'card':'cards'):(row.count===1?'game':'games')}`:'Unavailable'}</small></span></label>`).join('');
  $('#bulkTodayAvailability').textContent=summary.leagues.filter(row=>!row.available).map(row=>`${row.league}: ${row.reason}`).join(' ');
  $('#addTodayGames').disabled=bulkSports.size===0;
  $('#removeAllGames').disabled=selectedIds.length===0;
}
function renderPicker(config=saved){
  renderSelection();renderSports(config);renderBulkToday();
  try{new Intl.DateTimeFormat('en',{timeZone:config.timeZone}).format(0);renderCurrent(config);renderUpcoming(config);pickerTimeKey=pickerClockKey(config);}
  catch{notice('Choose a valid time zone in Settings.',true);}
}
function activateTab(name,focus=false){
  activeTab=name;saveState();
  if(name==='cards')playlistAdmin.refresh({mode:$('#displayMode').value});
  for(const tab of document.querySelectorAll('[data-tab]')){const active=tab.dataset.tab===name;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;$('#panel-'+tab.dataset.tab).hidden=!active;if(active&&focus)tab.focus();}
}
for(const tab of document.querySelectorAll('[data-tab]')){
  tab.onclick=()=>activateTab(tab.dataset.tab);
  tab.onkeydown=e=>{const names=[...document.querySelectorAll('[data-tab]')].map(node=>node.dataset.tab);let i=names.indexOf(tab.dataset.tab);if(e.key==='ArrowRight')i=(i+1)%names.length;else if(e.key==='ArrowLeft')i=(i+names.length-1)%names.length;else if(e.key==='Home')i=0;else if(e.key==='End')i=names.length-1;else return;e.preventDefault();activateTab(names[i],true);};
}
function renderUpcoming(config=saved){
  if(!state)return;config=pickerConfig(config);let rows,window;
  try{window=pickerRows(config);rows=scheduleCards(window.games,{...config,lookaheadDays:14},controllerNow());}catch(e){$('#upcomingList').innerHTML=`<p class="help error-text">${esc(e.message)}</p>`;return;}
  const expanded=new Set([...document.querySelectorAll('.bout-list[open]')].map(el=>el.dataset.cardId));
  const query=$('#upcomingSearch').value.trim().toLocaleLowerCase();if(query)rows=rows.filter(r=>[r.title,...r.games.flatMap(g=>g.teams.map(t=>t.name+' '+t.code))].join(' ').toLocaleLowerCase().includes(query));
  const shortDate=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(window.upcomingDate+'T12:00:00Z'));
  $('#upcomingRange').textContent=`${window.upcomingDate===window.date?'Today':'Tomorrow'} · ${shortDate}`;
  $('#upcomingRange').title=`${window.timeZone} · UFC up to ten days · Finals visible for 15 minutes`;
  $('#upcomingCount').textContent=`${rows.length} ${rows.length===1?'event':'events'}`;
  const team=rows.filter(row=>!['UFC','BOXING'].includes(row.league)),ufc=rows.filter(row=>row.league==='UFC'),boxing=rows.filter(row=>row.league==='BOXING');
  const card=row=>{
   const g=row.games[0],bout=['UFC','BOXING'].includes(row.league);
   return `<article class="upcoming-card compact-upcoming ${row.games.some(g=>selectedIds.includes(pickKey(g)))?'is-selected':''}"><div class="compact-game"><span class="compact-game-league" data-league="${esc(row.league)}">${esc(row.league)}</span><div class="compact-game-copy"><b class="matchup-heading">${bout?esc(row.title):compactMatchup(row)}</b><small>${esc(formatStart(row,config))}${row.scoreboardStale?' · Stale source':row.sample?' · Demo':''}${!bout&&venueLabel(row.venue)?' · '+esc(venueLabel(row.venue)):''}</small></div>${pickButton(g)}</div><div class="compact-game-details">${bout?`<details class="bout-list" data-card-id="${esc(row.id)}" ${expanded.has(row.id)?'open':''}><summary>${row.games.length} ${row.games.length===1?'bout':'bouts'} · view matchups</summary>${row.games.map(g=>`<div class="bout-choice"><span>${esc(g.title)}${renderOdds(g,{timeZone:config.timeZone})}</span></div>`).join('')}</details>`:renderOdds(g,{timeZone:config.timeZone})}</div></article>`;
  };
  const collegePriority=row=>row.league!=='NCAAB'?1:row.games.some(g=>selectedIds.includes(g.id)||isFavorite(g,config))?3:row.teams.some(t=>t.rank>=1&&t.rank<=25)?2:0;
  team.sort((a,b)=>collegePriority(b)-collegePriority(a));
  $('#upcomingList').innerHTML=(team.slice(0,upcomingLimit).map(card).join('')||'<p class="help compact-empty">No upcoming team games match your filters.</p>')+(ufc.length?`<div class="section-heading"><h2>Upcoming UFC</h2></div>${ufc.slice(0,upcomingLimit).map(card).join('')}`:'')+(boxing.length?`<div class="section-heading"><h2>Upcoming Boxing</h2></div>${boxing.slice(0,upcomingLimit).map(card).join('')}`:'');
  $('#moreUpcoming').hidden=Math.max(team.length,ufc.length,boxing.length)<=upcomingLimit;$('#moreUpcoming').textContent='Show more';
}
function render(preserveFavoriteSearch=false){
  $('#providerDocs').href=state.feed.provider==='espn'?'https://github.com/fenneh/espn-sports-api':'https://www.thesportsdb.com/documentation';$('#providerDocs').textContent=state.feed.provider==='espn'?'Community wrapper reference ↗':'Provider documentation ↗';
  const c=saved;$('#bottomPanel').checked=c.bottomPanel==='fantasy';updateBottomPanelControls();selectedIds=[...(c.selectedIds?.length?c.selectedIds:c.selectedId?[c.selectedId]:[])];selectedId=selectedIds[0]||'';dirty=false;nonGameDirty=false;$('#displayMode').value=c.mode==='redzone'?'redzone':'manual';$('#rotateSeconds').value=c.rotateSeconds||30;
  $('#timeZone').value=c.timeZone;
  $('#standbyArenaMode').value=c.standbyArenaMode??'match';
  $('#autoRemoveFinished').checked=c.autoRemoveFinished===true;
  $('#gameScrollMode').value=c.gameScroll?.mode||(c.showUpcomingGames===false?'live':'auto');$('#gameScrollPaused').checked=c.gameScroll?.paused??false;
  for(const key of ['nflDelaySeconds','nhlDelaySeconds','ncaafDelaySeconds','nbaDelaySeconds','ncaabDelaySeconds','ufcDelaySeconds'])$('#'+key).value=c[key]??(key==='ufcDelaySeconds'?0:10);
  for(const key of ['showStats','showPlays','showCelebrations','allNflTouchdownAlerts','marchMadness'])$('#'+key).checked=c[key];
  $('#leagues').innerHTML=LEAGUES.map(l=>`<label class="league-chip"><input type="checkbox" name="league" value="${l}" ${c.leagues.includes(l)?'checked':''}><span>${l}</span></label>`).join('');
  $('#liveLeagues').innerHTML=LEAGUES.filter(l=>l!=='BOXING').map(l=>`<label class="league-chip"><input type="checkbox" name="liveLeague" value="${l}" ${(c.gameScroll?.liveLeagues??c.liveLeagues??c.leagues).includes(l)?'checked':''}><span>${l}</span></label>`).join('');
  $('#upcomingLeagues').innerHTML=LEAGUES.map(l=>`<label class="league-chip"><input type="checkbox" name="upcomingLeague" value="${l}" ${(c.gameScroll?.upcomingLeagues??c.upcomingLeagues??['NFL','NHL','UFC']).includes(l)?'checked':''}><span>${l}</span></label>`).join('');
  favoritePicker.setValues(c.favorites,{preserveSearch:preserveFavoriteSearch});
  const filter=$('#pickerLeague').value;
  $('#pickerLeague').innerHTML='<option value="">All enabled leagues</option>'+LEAGUES.map(l=>`<option value="${l}">${l}</option>`).join('');$('#pickerLeague').value=filter;
  $('#authCard').hidden=!state.authRequired;
  $('#controllerAccess').hidden=state.controllerAccess!=='lan';
  $('#leagueFeedStatus').innerHTML=(state.feed.sources||[]).map(source=>`<div class="league-source ${source.stale?'source-error':''}"><b>${esc(source.league)}</b><span>${source.error?esc(source.error):source.fetchedAt?`${source.gamesCount??0} games/fights · ${source.upcomingCount??0} upcoming${source.stale?' · stale':''}`:'No successful fetch'}</span><small>${source.requestMode==='daily'?`${source.successfulDates}/${source.requestedDates} date requests · `:''}${source.fetchedAt?'Last fetched '+esc(new Date(source.fetchedAt).toLocaleTimeString()):'Awaiting source'}</small></div>`).join('');
  const connection=state.feed.stale||state.feed.status==='unavailable'?'Schedule unavailable':state.feed.status==='partial'?'Some schedules unavailable':state.feed.provider==='sample'?'Demo data':'Connected';
  $('#sourceStatus').innerHTML=`<b>${esc(connection)}</b><span>${state.feed.provider==='espn'?'ESPN':state.feed.provider==='sample'?'Fictional fixtures':'Limited source'}</span>`;
  $('#sourceDetail').textContent=state.feed.message||'';
  $('#feedDetail').textContent=state.feed.provider==='espn'?`ESPN wrapper · active dates/UFC refresh every 30 seconds; other team dates every 15 minutes. Last local fetch: ${state.feed.fetchedAt?new Date(state.feed.fetchedAt).toLocaleString():'unavailable'}. ${state.feed.errors?.join(' · ')||''} A fetch timestamp is not an upstream update guarantee.`:state.feed.provider==='sample'?'Sample mode is on. Use DATA_PROVIDER=espn for the authorized ESPN adapter, or DATA_PROVIDER=thesportsdb for the limited schedule/result source. No paid key is configured.':`TheSportsDB • ${state.feed.date || ''} UTC • Last fetched: ${state.feed.fetchedAt?new Date(state.feed.fetchedAt).toLocaleString():'not yet successful'}. ${state.feed.errors?.join(' · ')||''}`;
  playlistAdmin.set(c,state.feed.content);renderPicker(c);dirty=false;saveState();
}
async function load(silent=false){
  if(pending||loading)return;
  const request={silent};loading=request;$('#refresh').disabled=true;
  // A background read must not block edits or Save. A foreground reload still
  // locks controls until its response establishes the saved state.
  if(!silent){pending=true;lockFields(true);$('#save').disabled=true;$('#discard').disabled=true;}
  try{
    const r=await fetch('/api/state',{cache:'no-store',signal:AbortSignal.timeout(45000)});
    if(!r.ok)throw new Error('Server unavailable');const next=await r.json();
    if(loading!==request||(silent&&(dirty||pending)))return;
    state=next;const serverNow=Date.parse(next.serverTime||'');controllerClockOffset=Number.isFinite(serverNow)?serverNow-Date.now():0;saved=structuredClone(state.config);render(silent);
    if(!silent)notice('Controller loaded. Changes appear after you save.');
    return true;
  }
  catch(e){
    if(loading===request){notice(`Could not load the controller: ${e.message}. Try Reload controller.`,true);$('#sourceStatus').textContent='Connection unavailable. Check that the server is running.';}
  }
  finally{
    // A Save can supersede a background read. Its late response/error/finally
    // must not overwrite saved revisions, unlock an active Save or hide errors.
    if(loading===request){loading=null;if(!silent){pending=false;lockFields(false);$('#discard').disabled=false;}$('#refresh').disabled=pending;$('#save').disabled=!state||pending;}
  }
}
function stepSyncDelay(value,step,initial=10){
  const parsed=Number(value),base=String(value).trim()!==''&&Number.isFinite(parsed)?Math.round(parsed):initial;
  return Math.max(0,Math.min(120,Math.max(0,Math.min(120,base))+step));
}
for(const button of document.querySelectorAll('[data-sync-step]'))button.addEventListener('click',()=>{
  const input=$('#'+button.dataset.syncInput);if(input.disabled||pending)return;
  input.value=stepSyncDelay(input.value,Number(button.dataset.syncStep),input.id==='ufcDelaySeconds'?0:10);
  input.dispatchEvent(new Event('input',{bubbles:true}));
});
$('#settingsForm').addEventListener('click',e=>{const target=e.target.closest?.('[data-open-tab]');if(target)activateTab(target.dataset.openTab,true);});
$('#settingsForm').addEventListener('input',e=>{if(e.target.name==='bulkSport'||e.target.dataset?.itemField||e.target.closest?.('[data-playlist-admin]')||['adminPin','upcomingSearch','pickerLeague','favoriteSearch'].includes(e.target.id)||e.target.id?.startsWith('fantasy'))return;dirty=true;if(activeTab!=='game')nonGameDirty=true;notice('Unsaved changes');favoritePicker.refresh();if(state)renderPicker(readConfig());});
function updateBottomPanelControls(){
  const toggle=$('#bottomPanel');
  toggle.closest('label').hidden=!state?.fantasyEnabled;
  toggle.disabled=!state?.fantasyEnabled;
  $('#fantasyConnections').hidden=!state?.fantasyEnabled;
  $('#leaderboardControls').hidden=toggle.checked;
}
$('#bottomPanel').addEventListener('change',()=>{
  updateBottomPanelControls();
  dirty=true;nonGameDirty=true;notice('Unsaved changes');
});
$('#settingsForm').onsubmit=async e=>{
  e.preventDefault();if(!state||pending)return;
  const config=readConfig();if(!config.leagues.length){notice('Choose at least one league.',true);return;}
  
  if(state.authRequired&&!$('#adminPin').value){notice('Enter the server admin code in Settings before saving.',true);activateTab('settings');$('#adminPin').focus();return;}
  const slateChanged=JSON.stringify(config.liveLeagues)!==JSON.stringify(state.config.liveLeagues??state.config.leagues)||JSON.stringify(config.upcomingLeagues)!==JSON.stringify(state.config.upcomingLeagues)||config.date!==state.config.date||config.lookaheadDays!==state.config.lookaheadDays||config.timeZone!==state.config.timeZone||JSON.stringify(config.leagues)!==JSON.stringify(state.config.leagues)||JSON.stringify(config.tvPlaylist.items)!==JSON.stringify(state.config.tvPlaylist?.items)||config.tvPlaylist.enabled!==state.config.tvPlaylist?.enabled;
  loading=null;pending=true;lockFields(true);$('#refresh').disabled=true;$('#save').disabled=true;$('#discard').disabled=true;notice('Saving…');
  try{const r=await fetch('/api/config',{method:'PUT',headers:{'Content-Type':'application/json','X-Admin-Pin':$('#adminPin').value},body:JSON.stringify({config,revision:state.revision}),signal:AbortSignal.timeout(10000)});const result=await r.json();if(!r.ok)throw new Error(result.error||'Save failed');state.config=result.config;state.revision=result.revision;saved=structuredClone(result.config);dirty=false;nonGameDirty=false;selectedIds=[...result.config.selectedIds];selectedId=result.config.selectedId;notice('Saved. Your display will update in a few seconds.');if(slateChanged){pending=false;if(await load())notice('Saved. Your display will update in a few seconds.');}else{favoritePicker.setValues(saved.favorites);playlistAdmin.set(saved,state.feed.content);renderPicker(saved);}}
  catch(e){notice(`Not saved: ${e.message}`,true);}finally{pending=false;lockFields(false);$('#refresh').disabled=Boolean(loading);$('#save').disabled=false;$('#discard').disabled=false;}
};
$('#discard').onclick=()=>{if(!state||pending)return;render();notice('Unsaved edits discarded. The display is unchanged.');};
$('#toggleLineup').onclick=()=>{
 const details=$('#selectedGame'),button=$('#toggleLineup');
 details.hidden=!details.hidden;button.setAttribute('aria-expanded',String(!details.hidden));
};
$('#pickerSports').onclick=e=>{
 const button=e.target.closest('[data-picker-sport]');if(!button||!state||pending)return;
 $('#pickerLeague').value=button.dataset.pickerSport;upcomingLimit=12;renderPicker(readConfig());
 [...document.querySelectorAll('[data-picker-sport]')].find(el=>el.dataset.pickerSport===button.dataset.pickerSport)?.focus({preventScroll:true});
};
$('#refresh').onclick=()=>{if(dirty&&!confirm('Reload and discard your unsaved edits?'))return;load();favoritePicker.load();};
for(const id of ['upcomingSearch','pickerLeague'])$('#'+id).addEventListener('input',()=>{upcomingLimit=12;if(state)renderPicker(readConfig());});
$('#bulkTodaySports').addEventListener('input',e=>{
  const target=e.target;if(target.name!=='bulkSport'||!BULK_LEAGUES.includes(target.value)||pending)return;
  if(target.checked)bulkSports.add(target.value);else bulkSports.delete(target.value);
  $('#addTodayGames').disabled=bulkSports.size===0;
});
$('#addTodayGames').onclick=()=>{
  if(!state||pending)return;
  const result=addTodaySelection(selectedIds,[...bulkSports],todaySelection(state.feed,controllerNow()));
  if(!result.ok){notice(result.error,true);renderBulkToday();return;}
  if(!result.added){notice('No new games to add. Eligible games are already selected, or none are scheduled today.');renderBulkToday();return;}
  selectedIds=result.ids;selectedId=selectedIds[0]||'';dirty=true;
  notice(`Added ${result.added} games/cards to your manual picks. Save to apply. TV mode is unchanged.`);renderPicker(readConfig());
};
$('#removeAllGames').onclick=()=>{
  if(!state||pending||!selectedIds.length)return;
  selectedIds=[];selectedId='';dirty=true;
  notice('All manual picks removed, including college football. Save to apply. TV mode is unchanged.');renderPicker(readConfig());
};
$('#moreUpcoming').onclick=()=>{upcomingLimit+=12;renderUpcoming(readConfig());};
$('#usePhoneZone').onclick=()=>{$('#timeZone').value=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';dirty=true;nonGameDirty=true;notice('Phone time zone selected. Save to apply on the TV.');if(state)renderPicker(readConfig());};
function selectGame(e){
  const button=e.target.closest('[data-select-game], [data-remove-game]');if(!button||!state||pending)return;
  const id=button.dataset.selectGame||button.dataset.removeGame;
  if(selectedIds.includes(id))selectedIds=selectedIds.filter(value=>value!==id);
  else{if(selectedIds.length>=32){notice('You can select up to 32 games or cards. Remove one to add another.',true);return;}selectedIds.push(id);}
  selectedId=selectedIds[0]||'';dirty=true;notice('Lineup updated. Apply it to change the TV.');renderPicker(readConfig());
  const replacement=[...document.querySelectorAll('[data-select-game]')].find(b=>b.dataset.selectGame===id);replacement?.focus({preventScroll:true});
}
$('#upcomingList').onclick=selectGame;$('#games').onclick=selectGame;$('#selectedGame').onclick=selectGame;
let zones=['UTC','America/Toronto','America/New_York','America/Chicago','America/Denver','America/Los_Angeles','Europe/London'];try{zones=[...new Set([...zones,...Intl.supportedValuesOf('timeZone')])]}catch{}
$('#timeZones').innerHTML=zones.map(z=>`<option value="${esc(z)}"></option>`).join('');
addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
setInterval(()=>{if(state&&!pending&&!dirty&&!document.hidden)load(true);},30000);
// Time-only changes must not wait for a provider refresh or discard a draft.
setInterval(()=>{if(!state||pending||document.hidden)return;try{const config=dirty?readConfig():saved,key=pickerClockKey(config);if(key!==pickerTimeKey){renderCurrent(config);renderUpcoming(config);pickerTimeKey=key;}}catch{/* Invalid draft zone remains editable. */}},1000);
$('#save').disabled=true;load();favoritePicker.load();

const fantasyMessage=(msg)=>{const el=$('#fantasyConnectionNotice');if(el)el.textContent=msg;};
const fantasyState=(data,fill=false)=>{
 if(!data)return;$('#fantasyYahooState').textContent=data.yahoo?(data.yahoo.teamKey?'· Connected':'· Choose a team'):'· Not connected';$('#fantasySleeperState').textContent=data.sleeper?'· Connected':'· Not connected';
 const list=$('#fantasyYahooTeams');list.replaceChildren(...(data.yahoo?.choices||[]).map(t=>{const o=document.createElement('option');o.value=t.teamKey;o.label=t.name;return o;}));
 if(fill){$('#fantasyYahooTeam').value=data.yahoo?.teamKey||'';$('#fantasySleeperUser').value=data.sleeper?.username||'';$('#fantasySleeperLeague').value=data.sleeper?.leagueId||'';}
};
if($('#fantasyConnections')?.tagName==='FIELDSET'){
 const fields=['fantasyYahooClient','fantasyYahooSecret','fantasyYahooCode'];
 let editing=false;
 const request=async (body)=>{
  const r=await fetch('/api/fantasy/connections',{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Admin-Pin':$('#adminPin').value},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(22000)});
  const data=await r.json();if(!r.ok)throw Error(data.error||'Could not update the connection.');return data;
 };
 const loadConnections=()=>request().then(d=>fantasyState(d,!editing)).catch(()=>{});
 $('#fantasyConnections').addEventListener('input',()=>{editing=true;});
 $('#adminPin').addEventListener('change',loadConnections);
 $('#tab-settings').addEventListener('click',loadConnections);
 loadConnections();
 $('#fantasyYahooAuthorize').onclick=()=>{
  const client=$('#fantasyYahooClient').value.trim();if(!client){fantasyMessage('Enter the Yahoo consumer key first.');return;}
  const url=new URL('https://api.login.yahoo.com/oauth2/request_auth');url.search=new URLSearchParams({client_id:client,redirect_uri:'oob',response_type:'code'});window.open(url.href,'_blank','noopener,noreferrer');fantasyMessage('Authorize the read-only app on Yahoo, then paste the one-time code here.');
 };
 const save=async (provider,action)=>{
  if(state?.authRequired&&!$('#adminPin').value){fantasyMessage('Enter your controller admin code before changing a connection.');return;}
  if(action==='remove'&&!window.confirm('Remove this '+(provider==='yahoo'?'Yahoo':'Sleeper')+' connection from Courtside?'))return;
  const body={provider,action};
  if(action==='save')Object.assign(body,provider==='yahoo'?{teamKey:$('#fantasyYahooTeam').value,clientId:$('#fantasyYahooClient').value,clientSecret:$('#fantasyYahooSecret').value,code:$('#fantasyYahooCode').value}:{username:$('#fantasySleeperUser').value,league:$('#fantasySleeperLeague').value});
  const buttons=Array.from($('#fantasyConnections').querySelectorAll('button'));for(const b of buttons)b.disabled=true;
  try{fantasyMessage('Updating connection…');const data=await request(body);editing=false;fantasyState(data,true);for(const f of fields)$('#'+f).value='';
    fantasyMessage(action==='remove'?'Connection removed.':provider==='yahoo'&&!data.yahoo?.teamKey?'Yahoo is authorized. Choose your team or enter its key, then save again.':'Connection saved. Turn on Fantasy Matchups in the Leaderboard tab and save to show it on the TV.');
  }catch(e){fantasyMessage(e.message);}finally{for(const b of buttons)b.disabled=false;$('#fantasyYahooSecret').value='';$('#fantasyYahooCode').value='';}
 };
 for(const [name,provider] of [['Yahoo','yahoo'],['Sleeper','sleeper']]){
  $('#fantasy'+name+'Save').onclick=()=>save(provider,'save');
  $('#fantasy'+name+'Remove').onclick=()=>save(provider,'remove');
 }
}
