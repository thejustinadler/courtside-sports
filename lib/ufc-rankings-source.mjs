/** Strict, dependency-free extraction of the two official server-rendered ranking blocks. */
export const UFC_RANKINGS_SOURCE_URL = 'https://www.ufc.com/rankings';
export const UFC_RANKINGS_HTML_MAX_BYTES = 2 * 1024 * 1024;
const divisions = {Flyweight:'FLW',Bantamweight:'BW',Featherweight:'FTW',Lightweight:'LW',Welterweight:'WW',Middleweight:'MW','Light Heavyweight':'LHW',Heavyweight:'HW',"Women's Strawweight":'WSW',"Women's Flyweight":'WFLW',"Women's Bantamweight":'WBW'};
const fail = reason => { throw new Error(`Invalid official UFC rankings HTML: ${reason}`); };
const need = (condition, reason) => { if (!condition) fail(reason); };
function decode(s) {
 return s.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (all, v) => {
  if(v[0]==='#') { const n=v[1].toLowerCase()==='x'?parseInt(v.slice(2),16):Number(v.slice(1)); need(n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff),'entity'); return String.fromCodePoint(n); }
  return {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '}[v.toLowerCase()];
 });
}
function attrs(tag) {
 const a={}; const rest=tag.replace(/^<\/?[\w:-]+/,'').replace(/\/?\s*>$/,'');
 const re=/\s+([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gy; let p=0,m;
 while(p<rest.length) { if(!rest.slice(p).trim())break; re.lastIndex=p; m=re.exec(rest); need(m,'attributes'); const key=m[1].toLowerCase(); need(!Object.hasOwn(a,key),'duplicate attribute'); a[key]=decode(m[2]??m[3]??m[4]??'');p=re.lastIndex; }
 return a;
}
const has=(node,cls)=>(node.attrs.class??'').split(/\s+/).includes(cls);
const all=(node,predicate)=>node.children.flatMap(n=>typeof n==='string'?[]:[...(predicate(n)?[n]:[]),...all(n,predicate)]);
const one=(nodes,label)=>{need(nodes.length===1,label);return nodes[0];};
const text=node=>decode(node.children.map(n=>typeof n==='string'?n:text(n)).join('')).replace(/\s+/g,' ').trim();
const tagged=(node,tag)=>all(node,n=>n.tag===tag);
// Parse only ranking blocks, not unrelated site scripts. Require explicit, balanced structure.
function tree(html) {
 const root={children:[]},stack=[root]; const re=/<!--[\s\S]*?-->|<[^>]+>|[^<]+/g;let m,pos=0;
 while((m=re.exec(html))) {
  need(m.index===pos,'tokenization');pos=re.lastIndex;const token=m[0],parent=stack.at(-1);
  if(token.startsWith('<!--'))continue;
  if(!token.startsWith('<')){parent.children.push(token);continue;}
  if(token.startsWith('</')){const tag=token.slice(2,-1).trim().toLowerCase();need(stack.length>1&&stack.at(-1).tag===tag,'unbalanced source block');stack.pop();continue;}
  const tag=/^<([\w:-]+)/.exec(token)?.[1]?.toLowerCase();need(tag&&!['script','style','iframe','form','template'].includes(tag),'unexpected source element');
  const node={tag,attrs:attrs(token),children:[]};parent.children.push(node);
  if(!['img','br','hr','input','meta','link','source','wbr'].includes(tag)&&!token.endsWith('/>'))stack.push(node);
 }
 need(pos===html.length&&stack.length===1,'truncated source block');return root;
}
function block(html,cls) {
 const starts=[...html.matchAll(/<div\b[^>]*>/gi)].filter(m=>has({attrs:attrs(m[0])},cls));const start=one(starts,`unique ${cls}`).index;
 let depth=0;for(const m of html.slice(start).matchAll(/<\/?div\b[^>]*>/gi)){depth+=m[0].startsWith('</')?-1:1;if(depth===0)return tree(html.slice(start,start+m.index+m[0].length));}
 fail('truncated rankings block');
}
function athlete(container,role,rank,image=null) {
 const a=one(tagged(container,'a'),'single athlete link');const href=a.attrs.href,name=text(a);
 need(/^\/athlete\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(href??''),'athlete href');
 need(name.length>0&&name.length<=120&&!/[<>\x00-\x1f]/.test(name)&&!/&(?:#\w+|\w+);/.test(name),'athlete name');
 return {role,rank,name,athleteHref:href,athleteUrl:`https://www.ufc.com${href}`,image};
}
function photo(group) {
 const images=tagged(group,'img');need(images.length<=1,'ambiguous champion image');if(!images.length)return null;
 const src=images[0].attrs.src;
 need(/^https:\/\/ufc\.com\/images\/styles\/athlete_profile_listing_medium_1x\/s3\/\d{4}-\d{2}\/(?:\d+\/)?[A-Za-z0-9_-]+\.png\?itok=[A-Za-z0-9_-]{8}$/.test(src??''),'champion image URL');return src;
}
export function parseUfcRankingsHtml(html,{observedAt,sourceUrl}={}) {
 need(typeof html==='string'&&Buffer.byteLength(html,'utf8')<=UFC_RANKINGS_HTML_MAX_BYTES,'HTML size/type');
 need(sourceUrl===UFC_RANKINGS_SOURCE_URL,'source URL');
 need(typeof observedAt==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(observedAt)&&Number.isFinite(Date.parse(observedAt))&&new Date(observedAt).toISOString()===observedAt.replace('Z','.000Z'),'observation timestamp');
 // Comments and raw-text elements cannot supply canonical links, blocks, or dates.
 const source=html.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
 need(!/<(?:form|iframe)\b[^>]*(?:captcha|challenge|login)/i.test(source)&&!/<input\b[^>]*type\s*=\s*["']password/i.test(source),'challenge/login');
 const canonicals=[...source.matchAll(/<link\b[^>]*>/gi)].map(m=>attrs(m[0])).filter(a=>(a.rel??'').split(/\s+/).includes('canonical'));
 need(one(canonicals,'canonical count').href===UFC_RANKINGS_SOURCE_URL,'canonical URL');
 const systems=[['Media','block-1','block_1','weight-class-rank'],['Meta','meta-rankings','meta_rankings','meta-weight-class-rank']].map(([system,blockId,viewId,rankClass])=>{
  const root=block(source,`block-views-blockathlete-rankings-${blockId}`);
  const view=one(all(root,n=>has(n,`view-display-id-${viewId}`)),'source view');
  const dateNodes=[...source.matchAll(/<p\b[^>]*>[\s\S]*?<\/p>/gi)].filter(m=>attrs(m[0].slice(0,m[0].indexOf('>')+1))['data-rankings-footer']===system.toLowerCase());
  const publicationText=text(tree(one(dateNodes,'publication label')[0])).toUpperCase();
  need(/^LAST UPDATED: (?:MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY), (?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\. (?:0[1-9]|[12]\d|3[01])$/.test(publicationText),'publication text');
  const groups=all(view,n=>has(n,'view-grouping'));const excluded=new Set();
  const parsed=groups.flatMap(group=>{
   const name=text(one(tagged(group,'h4'),'division heading'));
   if(["Men's Pound-for-Pound Top Rank","Women's Pound-for-Pound Top Rank"].includes(name)){need(!excluded.has(name),'duplicate P4P');excluded.add(name);return [];}
   need(Object.hasOwn(divisions,name),'unknown division');
   need(text(one(all(group,n=>has(n,'view-grouping-header')),'group header'))===name,'division header mismatch');
   need(tagged(group,'table').length===1,'single division table');
   const caption=one(tagged(group,'caption'),'champion caption');
   need(text(one(tagged(caption,'h6'),'champion marker'))==='Champion','champion marker');
   const champion=athlete(one(tagged(caption,'h5'),'champion heading'),'champion',null,photo(caption));
   const tbody=one(tagged(group,'tbody'),'ranking body');const trs=tagged(tbody,'tr');need(trs.length===15,'15 contenders required');
   const rows=trs.map((tr,i)=>{
    const rankText=text(one(all(tr,n=>n.tag==='td'&&has(n,`views-field-${rankClass}`)),'rank cell'));
    need(/^(?:[1-9]|1[0-5])$/.test(rankText),'rank value');need(tagged(tr,'img').length===0,'unexpected contender image');
    return athlete(tr,'contender',Number(rankText));
   });
   rows.forEach((r,i)=>need(i===0?r.rank===1:r.rank===rows[i-1].rank||r.rank===i+1,'rank sequence'));
   need(new Set([champion,...rows].map(r=>r.athleteHref)).size===16,'duplicate athlete');
   return [{division:divisions[name],divisionName:name,gender:name.startsWith("Women's")?'women':'men',champion,rows}];
  });
  need(parsed.length===11&&new Set(parsed.map(d=>d.division)).size===11,'11 required divisions');
  return {system,publicationText,publicationDate:null,sourceBlockVerified:true,divisions:parsed};
 });
 return {schemaVersion:1,source:{name:'UFC official rankings',url:UFC_RANKINGS_SOURCE_URL},observationStartedAt:observedAt,captureMethod:'ordinary-http',automaticRefreshVerified:true,publicationYearInferred:false,systems};
}
