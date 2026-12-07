const $=selector=>document.querySelector(selector);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const when=value=>value?new Date(value).toLocaleString():'Not recorded';
const safeLink=(url,label)=>{try{const u=new URL(url);if(u.protocol==='https:'&&!u.username&&!u.password)return `<a href="${esc(u.href)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${esc(label)}</a>`;}catch{}return esc(label);};
let state=null,busy=false,dirty=false,renderedFilter='pending';
const disabledBefore=new Map();
function notice(message,error=false){$('#notice').textContent=message;$('#notice').classList.toggle('error',error);}
function lock(value){busy=value;if(value){disabledBefore.clear();document.querySelectorAll('button,input,select,textarea').forEach(control=>{disabledBefore.set(control,control.disabled);control.disabled=true;});}else{for(const [control,disabled]of disabledBefore)control.disabled=disabled;disabledBefore.clear();}}
async function request(payload){
  const response=await fetch('/api/analysts',{method:payload?'POST':'GET',headers:{'Content-Type':'application/json','X-Admin-Pin':$('#reviewPin').value},...(payload?{body:JSON.stringify(payload)}:{}),cache:'no-store',signal:AbortSignal.timeout(45000)});
  const body=await response.json();if(!response.ok)throw new Error(body.error||`Request failed (${response.status}).`);return body;
}
function selectedEvent(){return state?.games.find(game=>game.id===$('#event').value);}
function renderSelections(){const game=selectedEvent();$('#selection').innerHTML=(game?.teams||[]).map(team=>`<option value="${esc(team.id)}">${esc(team.name)}</option>`).join('');}
function applySource(){
  const source=state?.sources?.find(row=>row.id===$('#pilotSource').value);
  for(const selector of ['#analystId','#analystName'])$(selector).readOnly=Boolean(source&&source.kind==='person');
  $('#outlet').readOnly=false;
  if(source){
    $('#analystId').value=source.kind==='person'?source.id:'';$('#analystName').value=source.kind==='person'?source.name:'';$('#outlet').value=source.outlet;
  }
  $('#sourceHelp').innerHTML=source?`${safeLink(source.url,source.linkLabel)} · ${esc(source.note)} This source is a research lead, not a verified pick or an enabled server feed. This link does not fill the original-pick URL.${source.kind==='group'?' Name the individual contributor. A channel-wide vote is not accepted, and the same contributor must not be entered twice.':''}`:'Use the same stable ID for each person. Source links are research context, not a verified pick, reuse permission or performance record.';
}
function renderSources(){
  const previous=$('#pilotSource').value,league=selectedEvent()?.league,sources=(state?.sources||[]).filter(row=>row.league===league);
  $('#pilotSource').innerHTML='<option value="">Other attributed analyst (manual)</option>'+sources.map(row=>`<option value="${esc(row.id)}">${esc(row.name)}${row.kind==='group'?' · name a contributor':''}</option>`).join('');
  $('#pilotSource').value=sources.some(row=>row.id===previous)?previous:'';
  if(previous!==$('#pilotSource').value){for(const selector of ['#analystId','#analystName','#outlet'])$(selector).value='';applySource();}
  else if(!previous)applySource();
}
function renderQueue(){
  const filter=$('#filter').value;renderedFilter=filter;const entries=state.entries.filter(entry=>filter==='all'||entry.status===filter);
  $('#queue').innerHTML=entries.length?entries.map(entry=>{
    const p=entry.pick,game=state.games.find(g=>g.id===p.eventId),matchup=game||entry.matchup,selection=matchup?.teams.find(t=>t.id===p.selectionId)?.name||p.selectionId;
    const reviewable=entry.status==='pending'&&game&&game.startsAt===p.startsAt;
    return `<article class="review-entry" data-id="${esc(p.id)}"><h3>${esc(p.analyst.name)} · ${esc(p.league)} · ${esc(p.analyst.outlet)}</h3><span class="review-badge">${esc(entry.status)} · ${p.verification?.basis==='factual-summary'?'factual selection verified':entry.rightsStatus==='curator-confirmed'?'permission confirmed by curator':'verification pending'}</span><p><b>Pick: ${esc(selection)}</b><br>${esc(matchup?.title||p.eventId)}<br>${safeLink(p.sourceUrl,'Original pick ↗')}</p><dl><dt>Published by source</dt><dd>${esc(p.publishedAt?when(p.publishedAt):'Unknown')}</dd><dt>Last source verification</dt><dd>${esc(when(p.checkedAt))}</dd><dt>Received here</dt><dd>${esc(when(entry.firstSeenAt))}</dd><dt>Approved here</dt><dd>${esc(when(entry.approvedAt))}</dd><dt>Event snapshot</dt><dd>${esc(when(p.startsAt))}</dd><dt>Lock time</dt><dd>${esc(when(entry.lockAt||game?.lockAt))}</dd><dt>Result</dt><dd>${entry.result?`${esc(entry.result.grade.toUpperCase())} · ${safeLink(entry.result.sourceUrl,'Result source')} · observed ${esc(when(entry.result.observedAt))}`:'Awaiting a fresh, unambiguous final result'}</dd></dl>${entry.pick.rights?`<p>${safeLink(entry.pick.rights.evidenceUrl,'Permission evidence ↗')}</p>`:''}${entry.status==='pending'?`<form class="approve-form" data-source-url="${esc(p.sourceUrl)}"><label>Verification basis<select name="basis"><option value="factual-summary">Verified factual winner selection</option><option value="published-license">Published license</option><option value="explicit-permission">Explicit permission</option></select></label><label><span data-evidence-label>Original pick URL</span><input name="evidenceUrl" type="url" value="${esc(p.sourceUrl)}" placeholder="https://…" required></label><label class="review-confirm"><input type="checkbox" name="confirmed" required><span data-confirm-text>I verified the named analyst, explicit winner and exact upcoming matchup at this source. This stores only the attributed selection, not copied commentary or a claim of publisher permission. Unknown publication time stays unknown.</span></label><div class="review-actions"><button type="submit" class="primary" ${reviewable?'':'disabled'}>Approve for display &amp; tracking</button><button type="button" data-reject="${esc(p.id)}">Reject entry</button></div>${reviewable?'':'<p class="help">Approval unavailable: this exact event is no longer a fresh eligible upcoming matchup. Late records cannot receive historical credit.</p>'}</form>`:''}${entry.status==='approved'&&game?`<button type="button" data-recheck="${esc(p.id)}">Record a fresh source recheck</button>`:''}<details class="review-audit"><summary>Audit trail · ${entry.audit.length} events</summary><ul>${entry.audit.map(a=>`<li>${esc(a.type)} · ${esc(when(a.at))}${a.reason?` · ${esc(a.reason)}`:''}${a.result?` · ${esc(a.result.grade)}${a.previous?` (previously ${esc(a.previous.grade)})`:''}`:''}</li>`).join('')}</ul></details></article>`;
  }).join(''):'<p class="review-empty">No entries in this view. No verified selections are available in this view. Coverage depends on accessible source evidence.</p>';
}
function render(){
  $('#workspace').hidden=false;
  const previous=$('#event').value;
  $('#event').innerHTML=state.games.length?state.games.map(game=>`<option value="${esc(game.id)}">${esc(game.league)} · ${esc(game.title)} · ${esc(when(game.lockAt))}</option>`).join(''):'<option value="">No eligible upcoming analyst-pick matchups</option>';
  if(state.games.some(game=>game.id===previous))$('#event').value=previous;
  renderSelections();renderSources();$('#addButton').disabled=!state.games.length;
  $('#eventNotice').textContent=state.games.length?'Only fresh, real upcoming events are available. Each selection locks before play.':'Enable NFL or UFC and a real provider in the controller. Sample, stale and already-started events cannot be tracked.';
  $('#gradingNote').textContent=state.note;
  renderQueue();
  $('#records').innerHTML=state.summary.length?state.summary.map(row=>`<div class="review-record"><strong>${esc(row.analyst.name)} · ${esc(row.league)}</strong><span>${row.wins}–${row.losses} · ${row.decidedPicks} decided ${row.decidedPicks===1?'pick':'picks'}${row.accuracy===null?'':` · ${row.accuracy}% accuracy`} · ${row.draws} draws · ${row.voids} voids · ${row.awaiting} awaiting results</span><p class="help">${row.from?`${esc(row.from)} to ${esc(row.through)}`:'No graded history yet.'}${row.smallSample?' · Small sample.':''} Local prospective record only; no supplied historical totals.</p></div>`).join(''):'<p class="review-empty">No approved selections yet. There is no verified performance record to display.</p>';
}
async function load(){if(busy)return;lock(true);notice('Loading review queue…');try{state=await request();dirty=false;render();notice(state.error||'Queue loaded. Picks remain private drafts until approved.',Boolean(state.error));}catch(error){notice(error.message,true);}finally{lock(false);if(state)render();}}
async function mutate(payload,success){
  if(busy||!state)return false;lock(true);notice('Saving…');let ok=false;
  try{state=await request({...payload,revision:state.revision});dirty=false;render();notice(success);ok=true;}
  catch(error){notice(`${error.message} No automatic retry was made. Reload the queue to check its current state before trying again.`,true);}
  finally{lock(false);$('#addButton').disabled=!state?.games.length;}return ok;
}
$('#reload').onclick=()=>{if(dirty&&!confirm('Reload the queue and discard unsaved review fields?'))return;load();};
$('#event').onchange=()=>{renderSelections();renderSources();};$('#pilotSource').onchange=()=>{applySource();dirty=true;};$('#filter').onchange=()=>{if(dirty&&!confirm('Change view and discard unsaved review fields?')){$('#filter').value=renderedFilter;return;}dirty=false;renderQueue();};
$('#localZone').textContent=`(${Intl.DateTimeFormat().resolvedOptions().timeZone||'local time'})`;
$('#workspace').addEventListener('input',event=>{if(event.target.id!=='filter')dirty=true;});
$('#addPick').onsubmit=async event=>{
  event.preventDefault();const game=selectedEvent();if(!game)return;
  const publication=$('#publishedAt').value?new Date($('#publishedAt').value):null;if(publication&&!Number.isFinite(publication.getTime()))return notice('Enter a valid publication time or leave it blank when unknown.',true);
  const pick={id:`pick-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`,league:game.league,market:'moneyline',eventId:game.id,startsAt:game.startsAt,participantIds:game.teams.map(t=>t.id),selectionId:$('#selection').value,analyst:{id:$('#analystId').value,name:$('#analystName').value,outlet:$('#outlet').value},sourceUrl:$('#sourceUrl').value,publishedAt:publication?publication.toISOString():null};
  if(await mutate({action:'import',document:{version:1,picks:[pick]}},'Added to review. Source verification is still required.')){$('#sourceUrl').value='';$('#publishedAt').value='';$('#filter').value='pending';renderQueue();}
};
$('#importFile').onchange=async()=>{const file=$('#importFile').files[0];if(!file)return;if(file.size>250000)return notice('File is too large. Use a batch below 250 KB.',true);$('#importJson').value=await file.text();dirty=true;};
$('#importButton').onclick=async()=>{let document;try{document=JSON.parse($('#importJson').value);}catch{return notice('The pasted text is not valid JSON.',true);}if(await mutate({action:'import',document},'Batch imported into review. No selections were automatically approved.')){$('#importJson').value='';$('#importFile').value='';$('#filter').value='pending';renderQueue();}};
$('#queue').addEventListener('change',event=>{const form=event.target.closest('.approve-form');if(!form||event.target.name!=='basis')return;const factual=form.elements.basis.value==='factual-summary';form.querySelector('[data-evidence-label]').textContent=factual?'Original pick URL':'Permission evidence URL';form.elements.evidenceUrl.value=factual?form.dataset.sourceUrl:'';form.querySelector('[data-confirm-text]').textContent=factual?'I verified the named analyst, explicit winner and exact upcoming matchup at this source. This stores only the attributed selection, not copied commentary or a claim of publisher permission. Unknown publication time stays unknown.':'I checked the original pick and the evidence that permits use on this private display. A public webpage alone is not permission.';});
$('#queue').addEventListener('submit',async event=>{event.preventDefault();const form=event.target.closest('.approve-form');if(!form)return;await mutate({action:'approve',id:form.closest('[data-id]').dataset.id,confirmed:form.elements.confirmed.checked,rights:{basis:form.elements.basis.value,evidenceUrl:form.elements.evidenceUrl.value,...(form.elements.basis.value==='factual-summary'?{verificationMethod:'manual'}:{})}},'Approved. The selection and receipt times are retained; scores will update from the configured feed.');});
$('#queue').addEventListener('click',async event=>{const recheck=event.target.closest('[data-recheck]');if(recheck&&!busy){if(confirm('Have you checked the original source again and confirmed the exact selection and matchup are unchanged, along with any permission evidence used for a licensed entry?'))await mutate({action:'recheck',id:recheck.dataset.recheck,confirmed:true},'Source recheck recorded. Original selection and approval time are unchanged.');return;}const button=event.target.closest('[data-reject]');if(!button||busy)return;const reason=prompt('Why should this pending entry be rejected?');if(!reason?.trim())return;await mutate({action:'reject',id:button.dataset.reject,reason},'Rejected. The entry remains in the audit history.');});
addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
// Avoid replacing unfinished review fields. The display's normal polling also grades results.
setInterval(()=>{if(state&&!busy&&!dirty&&!document.hidden)load();},60000);
load();
