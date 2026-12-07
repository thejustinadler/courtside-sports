import {createHash} from 'node:crypto';
export const MAX_PROFILE_BYTES=2*1024*1024;
export const MAX_PORTRAIT_BYTES=5*1024*1024;
const PROFILE_ALIASES=Object.freeze({
 'https://www.ufc.com/athlete/edmen-shahbazyan':{url:'https://www.ufc.com/athlete/etomen-shiyahashian',name:'Edmen Shahbazyan'},
 'https://www.ufc.com/athlete/sam-hughes':{url:'https://www.ufc.com/athlete/samu-hiyusu',name:'Sam Hughes'}
});
const fail=message=>{throw new Error(message);};
function attrs(tag){const out={};for(const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)){if(Object.hasOwn(out,m[1]))fail('Duplicate HTML attribute');out[m[1]]=m[2]??m[3];}return out;}
const decode=s=>s.replace(/&amp;/g,'&').replace(/&#039;|&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n)));
const one=(xs,label)=>xs.length===1?xs[0]:fail(`Missing or ambiguous ${label}`);
function profileUrl(url){if(typeof url!=='string'||!/^https:\/\/www\.ufc\.com\/athlete\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(url))fail('Unsafe profile URL');return url;}
function imageUrl(url,hero=false){if(typeof url!=='string')fail('Missing source image');const p=hero?/^https:\/\/ufc\.com\/images\/styles\/athlete_bio_full_body\/s3\/\d{4}-\d{2}\/(?:\d+\/)?(?:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}%252F)?[A-Za-z0-9_-]+\.png\?itok=[A-Za-z0-9_-]+$/:/^https:\/\/ufc\.com\/images\/\d{4}-\d{2}\/(?:\d+\/)?[A-Za-z0-9_-]+\.png$/;if(!p.test(url))fail('Unsafe or unsupported source portrait URL');return url;}
export function parseUfcProfilePortrait(html,{requestedUrl,responseUrl=requestedUrl}={}){
 profileUrl(requestedUrl);const alias=PROFILE_ALIASES[requestedUrl];if(responseUrl!==requestedUrl&&responseUrl!==alias?.url)fail('Profile response identity mismatch');
 if(typeof html!=='string'||Buffer.byteLength(html)>MAX_PROFILE_BYTES||!/<\/html>\s*$/i.test(html))fail('Invalid profile HTML');
 const canonical=one([...html.matchAll(/<link\b[^>]*>/gi)].map(m=>attrs(m[0])).filter(a=>a.rel==='canonical'),'canonical link').href;
 if(canonical!==requestedUrl)fail('Canonical athlete identity mismatch');
 const heading=one([...html.matchAll(/<h1\b([^>]*)>([^<]*)<\/h1>/gi)].filter(m=>(attrs(`<h1 ${m[1]}>`).class||'').split(/\s+/).includes('hero-profile__name')),'profile heading');
 const name=decode(heading[2]).trim();if(!name||name.length>120||/[<>\x00-\x1f]/.test(name))fail('Invalid profile name');
 if(responseUrl!==requestedUrl&&name.toLowerCase().replace(/\s+/g,' ')!==alias.name.toLowerCase())fail('Alias athlete name mismatch');
 const hero=one([...html.matchAll(/<img\b[^>]*>/gi)].map(m=>attrs(m[0])).filter(a=>(a.class||'').split(/\s+/).includes('hero-profile__image')),'hero portrait');
 if(decode(hero.alt||'').trim()!==name)fail('Hero portrait identity mismatch');imageUrl(decode(hero.src||''),true);
 const og=one([...html.matchAll(/<meta\b[^>]*>/gi)].map(m=>attrs(m[0])).filter(a=>a.property==='og:image'),'page portrait');
 const sourceImageUrl=imageUrl(decode(og.content||''));
 return {athleteId:`ufc:${requestedUrl.split('/').pop()}`,athleteUrl:requestedUrl,profileSourceUrl:requestedUrl,canonicalUrl:canonical,responseProfileUrl:responseUrl,name,sourceImageUrl,provenance:'official-athlete-profile',imageElement:'meta[property="og:image"]',identityElement:'h1.hero-profile__name + img.hero-profile__image'};
}
export async function fetchUfcAsset(url,{type='profile',timeoutMs=15000}={}){
 if(type==='profile')profileUrl(url);else imageUrl(url);
 let response=await fetch(url,{signal:AbortSignal.timeout(timeoutMs),redirect:'manual'});const redirectChain=[];
 if(type==='profile'&&response.status===301&&PROFILE_ALIASES[url]){
  const destination=response.headers.get('location');if(destination!==PROFILE_ALIASES[url].url)fail('Unsupported profile redirect');
  redirectChain.push({from:url,to:destination,status:301});response=await fetch(destination,{signal:AbortSignal.timeout(timeoutMs),redirect:'manual'});
 }
 if(type==='image'&&[301,302,307,308].includes(response.status)){
  const destination=response.headers.get('location');
  if(destination!==url.replace('https://ufc.com/','https://www.ufc.com/'))fail('Unsupported image redirect');
  response=await fetch(destination,{signal:AbortSignal.timeout(timeoutMs),redirect:'manual'});
 }
 if(response.status!==200)fail(`HTTP ${response.status}`);
 const mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
 if(mime!==(type==='profile'?'text/html':'image/png'))fail(`Unexpected MIME ${mime}`);
 const limit=type==='profile'?MAX_PROFILE_BYTES:MAX_PORTRAIT_BYTES;
 if(Number(response.headers.get('content-length'))>limit)fail('Response exceeds byte budget');
 const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.length;if(size>limit)fail('Response exceeds byte budget');chunks.push(chunk);}
 return {bytes:Buffer.concat(chunks),mime,responseUrl:response.url,redirectChain};
}
export function inspectPortraitPng(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<33||bytes.length>MAX_PORTRAIT_BYTES||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR'||bytes.toString('ascii',bytes.length-8,bytes.length-4)!=='IEND')fail('Invalid PNG structure');
 const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);if(width<32||height<32||width>4096||height>4096)fail('Invalid portrait dimensions');
 return {mime:'image/png',bytes:bytes.length,width,height,sha256:createHash('sha256').update(bytes).digest('hex')};
}
