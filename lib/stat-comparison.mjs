import {safeTeamColor} from './images.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const present=v=>v!==null&&v!==undefined&&String(v).trim()!==''?String(v):'Unavailable';
function scalar(value,label){
 if(value===null||value===undefined||typeof value==='boolean')return null;
 const text=String(value).trim();
 if(/(?:possession|control|time)/i.test(label)&&/^\d{1,3}:[0-5]\d$/.test(text)){const [m,s]=text.split(':').map(Number);return{value:m*60+s,unit:'seconds'};}
 const match=text.match(/^((?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+))(?:\s*(%|yards|yds?|points|pts|shots))?$/i);
 if(!match)return null;
 const number=Number(match[1].replaceAll(',',''));
 return Number.isFinite(number)?{value:number,unit:match[2]?.toLowerCase()||'number'}:null;
}
// Compound conversion statistics keep their exact source text. A comparison
// can use the explicitly supplied rate, never raw opportunities or a guessed 0.
const rateLabel=label=>/^(?:power plays?(?: goals? \/ opportunities)?|third.?downs?(?: conversions?| efficiency)?|3rd.?downs?(?: conversions?| efficiency)?|takedowns(?: landed)?|three.pointers|free throws)$/i.test(label||'');
function conversion(value){
 const match=String(value??'').trim().match(/^(\d+)\s*(?:\/|-|of)\s*(\d+)$/i);
 if(!match)return null;
 const made=Number(match[1]),attempts=Number(match[2]);
 return Number.isSafeInteger(made)&&Number.isSafeInteger(attempts)&&attempts>0&&made<=attempts?{value:made/attempts,unit:'conversion-rate'}:null;
}
const nonComparisonLabel=label=>/(?:record|rank|moneyline|odds|standing)/i.test(label||'');
export function statShares(label,values){
 // Records, ordinal ranks and odds are not additive quantities.
 if(nonComparisonLabel(label))return null;
 const compound=rateLabel(label)&&(values||[]).some(value=>/\d\s*(?:\/|-|of)\s*\d/i.test(String(value)));
 const a=compound?conversion(values?.[0]):scalar(values?.[0],label),b=compound?conversion(values?.[1]):scalar(values?.[1],label);
 if(!a||!b||a.unit!==b.unit||a.value+b.value<=0)return null;
 const total=a.value+b.value;if(!Number.isFinite(total))return null;
 return[a.value/total*100,b.value/total*100];
}
const rgb=color=>color.slice(1).match(/../g).map(v=>parseInt(v,16)/255);
const luminance=color=>rgb(color).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
function brightColor(color,fallback){
 const [r,g,b]=rgb(color),hi=Math.max(r,g,b),lo=Math.min(r,g,b),delta=hi-lo;
 // Near-neutral source colours have no useful team hue to amplify.
 if(delta<.1)return fallback;
 const light=(hi+lo)/2,saturation=Math.max(.7,delta/(1-Math.abs(2*light-1)));
 let hue=(hi===r?(g-b)/delta+(g<b?6:0):hi===g?(b-r)/delta+2:(r-g)/delta+4)/6;
 const hex=(h,s,l)=>{
  const channel=n=>{const k=(n+h*12)%12;return l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1));};
  return '#'+[0,8,4].map(n=>Math.round(channel(n)*255).toString(16).padStart(2,'0')).join('');
 };
 // Raise lightness while retaining a strong hue, rather than mixing in white.
 let level=Math.min(.62,Math.max(.48,light));color=hex(hue,saturation,level);
 while(luminance(color)<.22&&level<.8){level+=.015;color=hex(hue,saturation,level);}
 return color;
}
function teamPalette(team,fallback){
 const name=String(team?.name||''),code=String(team?.code||'').toUpperCase();
 const raw=safeTeamColor(team?.color,fallback),channels=rgb(raw),hasHue=Boolean(team?.color)&&Math.max(...channels)-Math.min(...channels)>=.1;
 const source=brightColor(raw,fallback);
 const preferred=(primary,alternates=[])=>hasHue&&luminance(raw)>=.22?[source,primary,...alternates]:[primary,...alternates];
 // Full identities avoid borrowing another sport's city/abbreviation colours.
 // A bright source hue stays first; official alternates rescue dark primaries.
 if(/Minnesota Vikings/i.test(name))return preferred('#ffc62f',hasHue?[source]:[]);
 if(/Buffalo Bills/i.test(name))return preferred('#ef3340',[brightColor('#00338d',fallback)]);
 if(/Pittsburgh/i.test(name)||code==='PIT'||/Buffalo Sabres/i.test(name))return preferred('#ffb81c',hasHue?[source]:[]);
 if(/Tampa Bay Lightning/i.test(name))return preferred('#3189ff',hasHue?[source]:[]);
 return [source,...(team?.alternateColor?[brightColor(safeTeamColor(team.alternateColor,fallback),fallback)]:[])];
}
// Pure matchup-level palette: independent of row values, page, and feed refresh.
export function comparisonColors(teams=[]){
 const palettes=[teamPalette(teams[0],'#3189ff'),teamPalette(teams[1],'#ffb81c')];
 const distance=(a,b)=>Math.sqrt(rgb(a).reduce((sum,v,i)=>sum+Math.pow(v-rgb(b)[i],2),0));
 let colors=palettes.map(p=>p[0]);
 if(distance(...colors)<.45){
  // Try another real team option before using a generic separating hue.
  const alternatives=[...palettes[0].slice(1).map(c=>[c,colors[1]]),...palettes[1].slice(1).map(c=>[colors[0],c])];
  const official=alternatives.find(pair=>distance(...pair)>=.45);
  if(official)colors=official;
  else{
   const choices=['#ffcf45','#46b9ff','#ff638e','#ac76ff'];
   colors[1]=choices.sort((a,b)=>distance(colors[0],b)-distance(colors[0],a))[0];
  }
 }
 return colors;
}
// A neutral track means a comparison could not be drawn. Keep real zero
// values, missing values, and zero opportunities semantically distinct.
const missing=v=>v===null||v===undefined||/^(?:|—|–|-|n\/a|unavailable)$/i.test(String(v).trim());
const zeroAttempts=v=>/^0+\s*(?:\/|-|of)\s*0+$/i.test(String(v??'').trim());
function placeholderTrack(label,source,compound,hideNoRateLabel){
 if(!label||nonComparisonLabel(label))return null;
 const [a,b]=[source?.[0],source?.[1]];
 const pair=compound?[conversion(a),conversion(b)]:[scalar(a,label),scalar(b,label)];
 const attempts=compound?[zeroAttempts(a),zeroAttempts(b)]:[false,false];
 if((pair.some(Boolean)||attempts.some(Boolean))&&[a,b].some(missing))
  return {kind:'missing',text:'Incomplete',description:'Comparison unavailable. One or both values were not reported.'};
 if(attempts.some(Boolean)&&pair.every((stat,i)=>stat||attempts[i]))
  return {kind:'no-rate',text:attempts.every(Boolean)?'No attempts':hideNoRateLabel?'':'No rate',description:attempts.every(Boolean)?'Neither side reported any attempts. No conversion rate to compare.':'One side reported no attempts. No conversion rate to compare.'};
 if(pair.every(Boolean)){
  if(pair[0].unit!==pair[1].unit)return {kind:'incomparable',text:'No comparison',description:'The reported values use different units.'};
  if(pair.every(stat=>stat.value===0))return {kind:'zero',text:'',description:'Both reported values are zero. No share or advantage to show.'};
 }
 return null;
}
export function renderStatComparison(stat,teams=[],{neutralTrack=false,hideNoRateLabel=false}={}){
 const label=String(stat?.label??''),values=[present(stat?.values?.[0]),present(stat?.values?.[1])],shares=statShares(label,stat?.values);
 const rate=rateLabel(label)&&(stat?.values||[]).some(value=>/\d\s*(?:\/|-|of)\s*\d/i.test(String(value)));
 const basis=rate?'conversion rates':'reported values';
 const colors=shares?comparisonColors(teams):null;
 const placeholder=!shares&&neutralTrack?placeholderTrack(label,stat?.values,rate,hideNoRateLabel):null;
 const numeric=shares?`<div class="stat-share-bar" role="img" aria-label="${esc(label)}: left ${shares[0].toFixed(1)}%, right ${shares[1].toFixed(1)}% of the combined ${basis}. Not a performance rating." title="Share of combined ${basis}, not which side is better"><i style="width:${shares[0]}%;background:${colors[0]}"></i><i style="width:${shares[1]}%;background:${colors[1]}"></i></div>`:'';
 const neutral=placeholder?`<div class="stat-share-bar" data-neutral-track="${placeholder.kind}" role="img" aria-label="${esc(label)}: ${esc(placeholder.description)}" title="${esc(placeholder.description)}"></div>`:'';
 const value=(v,i)=>`<b${placeholder&&missing(stat?.values?.[i])?' data-missing-stat-value':''}>${esc(v)}</b>`;
 return `<div class="stat-comparison-row"${shares||placeholder?'':' data-no-comparison-bar'}><div class="stat-comparison-values">${value(values[0],0)}<span>${esc(label)}${placeholder?.text?`<small class="stat-placeholder-note" aria-hidden="true">${esc(placeholder.text)}</small>`:''}</span>${value(values[1],1)}</div>${numeric||neutral}</div>`;
}
