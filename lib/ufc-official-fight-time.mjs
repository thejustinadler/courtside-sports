// This is the UFC athlete-page figure, not an estimate from ESPN fight results.
const origin='https://www.ufc.com', maxBytes=2*1024*1024;
export const UFC_FIGHT_TIME_TTL=24*60*60*1000;
const aliases=new Map([
 ['4275043',['jun-yong-park','junyong-park']],
 ['5345640',['mahammadali-osmanli','mehemmedeli-osmanli']],
 ['4914573',['mairon-santos-alves','mairon-santos']],
]);
const slug=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const dob=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value)?value.slice(0,10):null;
export function officialFightTimeTarget(team,profile){
 const id=String(team?.id),name=slug(team?.name),birthDate=dob(profile?.dateOfBirth);
 if(!/^\d+$/.test(id)||String(profile?.id)!==id||!name||!birthDate)return null;
 const alias=aliases.get(id),path='/athlete/'+(alias?.[1]===name?alias[0]:name);
 return {id,name:alias?.[1]===name?alias[0]:name,birthDate,path,url:origin+path+'?language_content_entity=en'};
}
export function parseOfficialFightTime(html,target){
 if(typeof html!=='string'||Buffer.byteLength(html)>maxBytes)throw new Error('UFC athlete page exceeds size limit');
 const entities=[];
 for(const match of html.matchAll(/<script\s+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)){
  try{
   const json=JSON.parse(match[1]);
   for(const node of [json,...(Array.isArray(json?.['@graph'])?json['@graph']:[])]){
    const person=node?.mainEntity;
    if(person?.['@type']==='Person')entities.push(person);
   }
  }catch{}
 }
 const person=entities.length===1?entities[0]:null;
 let url;try{url=new URL(person?.url);}catch{}
 if(!person||url?.origin!==origin||url.pathname!==target.path||dob(person.birthDate)!==target.birthDate)throw new Error('UFC athlete identity unverified');
 // Require both the canonical source identity and DOB. Some official profiles
 // spell the name differently, so a verified canonical-path match is explicit.
 const instances=[...html.matchAll(/<div\s+class="c-stat-compare__number"\s*>\s*([^<]{1,24}?)\s*<\/div>\s*<div\s+class="c-stat-compare__label"\s*>\s*Average fight time\s*<\/div>/gi)];
 const value=instances.length===1?instances[0][1].trim():null;
 return {id:target.id,birthDate:target.birthDate,source:origin+target.path,
   value:value&&/^\d{1,2}:[0-5]\d$/.test(value)&&!/^0+:00$/.test(value)?value:null};
}
export async function readOfficialFightTime(response,target){
 const declared=Number(response.headers?.get('content-length'));
 if(Number.isFinite(declared)&&declared>maxBytes)throw new Error('UFC athlete page exceeds size limit');
 if(!response.body?.getReader)return parseOfficialFightTime(await response.text(),target);
 const reader=response.body.getReader(),chunks=[];let bytes=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>maxBytes){await reader.cancel();throw new Error('UFC athlete page exceeds size limit');}chunks.push(value);}}
 finally{reader.releaseLock();}
 return parseOfficialFightTime(Buffer.concat(chunks).toString('utf8'),target);
}
