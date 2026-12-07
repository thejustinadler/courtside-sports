import {countryFlag} from './country-flags.mjs';
import {safeHeadshot} from './images.mjs';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text=value=>typeof value==='string'&&value.trim()?value.trim():null;
const supplied=value=>{const s=text(value);return s&&!/^(?:unavailable|n\/a|—|–|-)$/i.test(s)?s:null;};
const list=value=>Array.isArray(value)?value:[];
const initials=name=>String(name||'?').trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('');
const id=value=>/^\d{1,12}$/.test(String(value??''))?String(value):null;
const methods=[['ko','KO/TKO'],['submission','Submission'],['decision','Decision']];
function valueMarkup(value){return `<b${value===null?' class="ufc-value-unavailable"':''}>${esc(value??'—')}</b>`;}
function comparisonRow(label,values){return `<div class="ufc-comparison-row">${valueMarkup(values[0])}<span>${esc(label)}</span>${valueMarkup(values[1])}</div>`;}
function fighterIdentity(team,profile,index){
 const image=safeHeadshot(team?.image),name=text(team?.name)||'Fighter not supplied';
 return `<div class="ufc-preview-fighter ufc-fighter-${index}"><div class="ufc-fighter-portrait ${image?'has-photo':''}">${image?`<img src="${esc(image)}" alt="" referrerpolicy="no-referrer" decoding="async">`:''}<span class="ufc-portrait-fallback"><b>${esc(initials(name))}</b><small>Portrait unavailable</small></span></div><div class="ufc-fighter-identity"><h4 title="${esc(name)}">${esc(name)}</h4>${text(profile?.country)?`<p>${countryFlag(profile.country)?`<span class="ufc-country-flag" aria-hidden="true">${countryFlag(profile.country)}</span> `:''}${esc(profile.country)}</p>`:''}</div></div>`;
}
function winRows(game,teams){
 const data=game.preview?.winTypes||{};
 const fighters=teams.map(team=>{const matches=list(data.fighters).filter(f=>id(team.id)&&id(f?.competitorId)===id(team.id));return matches.length===1?matches[0]:null;});
 return methods.map(([key,label])=>({label,values:fighters.map(f=>{
  const total=f?.totalWins,count=f?.counts?.[key],known=methods.map(([k])=>f?.counts?.[k]).filter(Number.isSafeInteger);
  return Number.isSafeInteger(total)&&total>0&&Number.isSafeInteger(count)&&count>=0&&count<=total&&known.every(n=>n>=0)&&known.reduce((a,b)=>a+b,0)<=total?{count,total,percent:Math.round(count/total*100)}:null;
 })})).filter(row=>row.values.some(v=>v!==null));
}
function renderWinRows(rows){
 const side=(value,index)=>`<div class="ufc-win-side ufc-win-side-${index}"><b${value?'':' class="ufc-win-unavailable"'}>${value?`${value.percent}%`:'—'}</b>${value?`<span class="ufc-win-track" aria-hidden="true"><i style="width:${value.percent}%"></i></span><span class="sr-only">${value.count} of ${value.total} wins</span>`:''}</div>`;
 return rows.map(row=>`<div class="ufc-win-row">${side(row.values[0],0)}<span>${row.label}</span>${side(row.values[1],1)}</div>`).join('');
}
// Only already-normalized profile/tape and identity-bound career counts enter
// these pages. Never use current-bout statistics or infer missing win methods.
export function renderUfcMatchupPreview(game,{startLabel='',oddsHtml='',analystHtml='',tvPreview=false}={}){
 const preview=game.preview||{},teams=[game.teams?.[0]||{},game.teams?.[1]||{}],ids=teams.map(t=>id(t.id)),validIds=ids.every(Boolean)&&ids[0]!==ids[1];
 const allProfiles=list(preview.fighterProfiles),profileIndexes=teams.map(t=>{const matches=allProfiles.map((p,i)=>({p,i})).filter(({p})=>validIds&&id(p?.id)===id(t.id));return matches.length===1?matches[0].i:-1;});
 const profiles=profileIndexes.map(i=>allProfiles[i]||{}),divisions=profiles.map(p=>text(p.division)),division=divisions[0]&&divisions[0]===divisions[1]?divisions[0]:null;
 const sourceTape=list(preview.tape),tapeLabels=['Age','Height','Reach','Stance',...(!division?['Weight']:[]),'Avg. fight time'];
 const tape=[{label:'Record',values:teams.map(t=>validIds?supplied(t.record):null)},...tapeLabels.map(label=>{const official=label==='Avg. fight time',rows=sourceTape.filter(r=>r?.label===label&&(!official||r.source==='ufc-official-athlete'));return {label,values:profileIndexes.map(i=>{
  const value=i>=0&&rows.length===1?supplied(list(rows[0].values)[i]):null;
  return official&&(!/^\d{1,2}:[0-5]\d$/.test(value||'')||/^0+:00$/.test(value))?null:value;
 })};})].filter(row=>row.values.some(v=>v!==null));
 const wins=validIds?winRows(game,teams):[];const pages=[];
 if(tape.length)pages.push({id:'ufc-tape',html:`<h4 class="ufc-page-title">Tale of the Tape</h4><section class="ufc-tale-of-tape${tape.length>6?' ufc-tape-seven-rows':''}" aria-label="Tale of the Tape">${tape.map(row=>comparisonRow(row.label,row.values)).join('')}</section>`});
 if(wins.length)pages.push({id:'ufc-wins',html:`<h4 class="ufc-page-title">How They Win</h4><p class="ufc-win-scope">Share of career wins${preview.winTypes?.stale?' · Stale career records':''}</p><section class="ufc-win-types" aria-label="Share of career wins">${renderWinRows(wins)}</section>`});
 if(!pages.length)pages.push({id:'ufc-unavailable',html:'<p class="ufc-preview-unavailable">Fighter comparisons are unavailable.</p>'});
 const status=game.sample?'FICTIONAL DEMO':preview.stale?'STALE PREVIEW':'';
 return `<article class="panel matchup-preview ufc-matchup-preview${tvPreview?' tv-broadcast-preview':''}"><div class="section-heading"><h3>${tvPreview?'Fight Preview':'UFC Spotlight'}</h3>${status||tvPreview&&division?`<span>${status||esc(division.toUpperCase())}</span>`:''}</div>${!tvPreview&&startLabel?`<p class="preview-start">${esc(startLabel)}</p>`:''}${!tvPreview?`<p class="ufc-preview-division"${division?'':' aria-hidden="true"'}>${esc(division||'')}</p>`:''}<div class="ufc-preview-stage"><div class="ufc-preview-faceoff">${fighterIdentity(teams[0],profiles[0],0)}<span class="ufc-preview-versus" aria-hidden="true">VS</span>${fighterIdentity(teams[1],profiles[1],1)}</div><div class="stat-rotator ufc-page-rotator" data-stat-key="${esc(game.id||'ufc-preview')}">${pages.map((page,i)=>`<section class="stat-pane${i===0?' stat-pane-active':''}" data-stat-pane="${page.id}" aria-hidden="${i!==0}">${page.html}</section>`).join('')}</div></div>${oddsHtml||analystHtml?`<div class="ufc-preview-extras">${oddsHtml}${analystHtml}</div>`:''}</article>`;
}
