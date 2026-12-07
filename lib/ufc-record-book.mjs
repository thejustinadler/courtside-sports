// Narrow, inert parser for the observed public UFC Record Book HTML, not a general HTML parser.
export const MAX_RECORD_BOOK_BYTES=2*1024*1024;
export const UFC_DIVISIONS=Object.freeze({HW:'Heavyweight',LHW:'Light Heavyweight',MW:'Middleweight',WW:'Welterweight',LW:'Lightweight',FTW:'Featherweight',BW:'Bantamweight',FLW:'Flyweight',WBW:"Women's Bantamweight",WFLW:"Women's Flyweight",WSW:"Women's Strawweight"});
const categories=Object.freeze({finishes:{id:'Finishes',heading:'Finishes',title:'UFC finishes (career)'},ko:{id:'KOTKOWins',heading:'KO/TKO Wins',title:'UFC KO/TKO wins (career)'},submissions:{id:'SubmissionWins',heading:'Submission Wins',title:'UFC submission wins (career)'},bestStreak:{id:'WinStreak',heading:'Win Streak',title:'Best UFC win streak (career)'}});
const required=['finishes','ko','submissions'];
const fail=()=>{throw new Error('UFC Record Book data unavailable or malformed.');};
const one=xs=>xs.length===1?xs[0]:fail();
function attrs(tag){
 const result={};
 const body=tag.replace(/^<\/?[\w-]+\s*/,'').replace(/\/?\s*>$/,'');
 const re=/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
 let m,last=0;while((m=re.exec(body))){if(body.slice(last,m.index).trim())fail();const key=m[1].toLowerCase();if(Object.hasOwn(result,key))fail();result[key]=m[2]??m[3]??m[4]??'';last=re.lastIndex;}
 if(body.slice(last).trim())fail();return result;
}
function decode(s){return s.replace(/&(?:amp|quot|apos|#39|lt|gt|nbsp);/g,e=>({'&amp;':'&','&quot;':'"','&apos;':"'",'&#39;':"'",'&lt;':'<','&gt;':'>','&nbsp;':' '})[e]).replace(/&#(\d+);/g,(_,n)=>{const x=Number(n);return x>0&&x<=0x10ffff?String.fromCodePoint(x):fail();});}
function clean(s){if(typeof s!=='string'||s.length>160||/[<>\x00-\x1f]/.test(s)||/&(?:#|[a-z])/i.test(s))fail();return s.trim().replace(/\s+/g,' ');}
function text(s){if(/<[^>]*>/.test(s))fail();return clean(decode(s));}
function profile(value){try{const u=new URL(value);if(!['http:','https:'].includes(u.protocol)||u.hostname!=='www.ufc.com'||u.port||u.username||u.password||u.search||u.hash||!/^\/athlete\/[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(u.pathname))fail();return {athleteId:`ufc:${u.pathname.split('/').pop().toLowerCase()}`,athleteUrl:`https://www.ufc.com${u.pathname}`};}catch{fail();}}
function photo(value){if(value===null)return null;try{const u=new URL(value);if(u.protocol!=='https:'||u.hostname!=='azuswufclivepubstorstd.blob.core.windows.net'||u.port||u.username||u.password||u.search||u.hash||!/^\/public-files\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\/[A-Za-z0-9_-]+\.png$/i.test(u.pathname))fail();return u.href;}catch{fail();}}
export function recordBookUrl(division){if(!Object.hasOwn(UFC_DIVISIONS,division))fail();return `https://statleaders.ufc.com/en/career?fighter_status=1&weight_class=${division}`;}
export function parseRecordBookTimestamp(value){
 const m=/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}) GMT$/.exec(value||'');if(!m)fail();const [,mo,day,y,h,min]=m.map(Number),date=new Date(Date.UTC(y,mo-1,day,h,min));
 if(y<1993||mo<1||mo>12||day<1||h>23||min>59||date.getUTCFullYear()!==y||date.getUTCMonth()!==mo-1||date.getUTCDate()!==day)fail();return date.toISOString();
}
function integer(value){if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1||value>1000)fail();return value;}
function freeze(v){if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}return v;}
// Persist this reduced projection; normalizeRecords validates it again on load.
export function parseRecordBook(html,{division}={}){
 recordBookUrl(division);if(typeof html!=='string'||Buffer.byteLength(html)>MAX_RECORD_BOOK_BYTES||!/<\/html>\s*$/i.test(html))fail();
 const radios=[...html.matchAll(/<input\b[^>]*>/gi)].map(m=>attrs(m[0])).filter(a=>a.name==='fighter_status');
 if(radios.length!==2||new Set(radios.map(a=>a.value)).size!==2||!radios.every(a=>a.type==='radio'&&['0','1'].includes(a.value))||one(radios.filter(a=>Object.hasOwn(a,'checked'))).value!=='1')fail();
 const select=one([...html.matchAll(/<select\b[^>]*>[\s\S]*?<\/select>/gi)].filter(m=>attrs(m[0].slice(0,m[0].indexOf('>')+1)).name==='weight_class'))[0];
 const selected=one([...select.matchAll(/<option\b([^>]*)>([^<]*)<\/option>/gi)].filter(m=>Object.hasOwn(attrs(`<option${m[1]}>`),'selected')));
 if(attrs(`<option${selected[1]}>`).value!==division||text(selected[2])!==UFC_DIVISIONS[division])fail();
 const stamp=one([...html.matchAll(/<p\b([^>]*)>([^<]*)<\/p>/gi)].filter(m=>attrs(`<p${m[1]}>`).id==='results-nav--last-updated'));
 const updated=text(stamp[2]).replace(/^Last Update: /,'');parseRecordBookTimestamp(updated);
 const articles=[...html.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article>/gi)];
 const tables={};
 for(const [category,definition] of Object.entries(categories)){
  const found=articles.filter(m=>attrs(`<article${m[1]}>`).id===`${definition.id}-group`);
  if(!found.length&&!required.includes(category))continue;
  const article=one(found)[2];if(text(one([...article.matchAll(/<h3>([^<]*)<\/h3>/g)])[1])!==definition.heading)fail();
  // Exactly one closed flat table, with a closed header and flat data rows.
  const table=one([...article.matchAll(/<div\s+class="results-table">([\s\S]*)<\/div>\s*$/g)])[1];
  const rowMatches=[...table.matchAll(/<div\s+class="([^"]*)">([\s\S]*?)<\/div>/g)];
  if(table.replace(/<div\s+class="([^"]*)">([\s\S]*?)<\/div>/g,'').trim())fail();
  const header=rowMatches.shift();if(!header||header[1]!=='results-table--tr results-table--th')fail();
  tables[category]=rowMatches.map(m=>{
   if(!/^results-table--tr(?: results-table--row-1)?$/.test(m[1]))fail();
   const row=/^\s*<span>(\d+)<\/span>\s*<span><a\b([^>]*)>([^<]+)<\/a><\/span>\s*<span>(\d+)<\/span>\s*(<img\b[^>]*>)?\s*$/.exec(m[2]);if(!row)fail();
   const a=attrs(`<a${row[2]}>`),name=text(row[3]);const image=row[5]?attrs(row[5]):null;
   if(image&&image.alt!==`${name} Headshot`)fail();
   return {rank:Number(row[1]),name,value:Number(row[4]),athleteUrl:a.href,image:image?image.src:null};
  });
 }
 const snapshot={version:1,division,active:true,updated,tables};normalizeRecords(snapshot);return freeze(snapshot);
}
export function normalizeRecords(snapshot){
 if(!snapshot||snapshot.version!==1||snapshot.active!==true||!snapshot.tables||typeof snapshot.tables!=='object'||Array.isArray(snapshot.tables))fail();
 const {division,tables}=snapshot,url=recordBookUrl(division),sourceUpdatedAt=parseRecordBookTimestamp(snapshot.updated);
 if(required.some(k=>!Object.hasOwn(tables,k))||Object.keys(tables).some(k=>!Object.hasOwn(categories,k)))fail();
 return freeze(Object.entries(tables).map(([category,input])=>{
  if(!Array.isArray(input)||input.length<10||input.length>50)fail();const ids=new Set();
  const rows=input.map((row,index)=>{
   if(!row||typeof row!=='object')fail();const rank=integer(row.rank),value=integer(row.value),name=clean(row.name);if(!name)fail();
   const identity=profile(row.athleteUrl);if(ids.has(identity.athleteId))fail();ids.add(identity.athleteId);
   if(rank>10)fail();const previous=input[index-1];if(rank!==(previous&&previous.value===value?previous.rank:index+1)||previous&&value>previous.value)fail();
   return {rank,...identity,provider:'ufc',name,value,displayValue:String(value),image:photo(row.image)};
  });
  return {id:`ufc-record-book-${division.toLowerCase()}-${category}`,kind:'leaders',league:'UFC',category,division,divisionName:UFC_DIVISIONS[division],title:categories[category].title,rows,source:{name:'UFC Record Book',url},sourceUpdatedAt,scopeLabel:`Career UFC records · ${UFC_DIVISIONS[division]} · active fighters`,note:category==='bestStreak'?'Historical best streak, not current. Source top list; UFC 28 onward. Portraits only where supplied.':'Source top list of career division records among active fighters; UFC 28 onward. Not current rankings or a complete roster. Portraits only where supplied.'};
 }));
}
