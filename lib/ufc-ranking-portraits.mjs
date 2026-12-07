import {openSync,closeSync,fstatSync,readSync} from 'node:fs';
import {createHash} from 'node:crypto';

// Packaging is an immutable, local-only source identity map. These JSON files
// are deployment inputs, not public routes. Neither filenames nor names choose
// a fighter. Missing/corrupt data removes artwork and leaves rankings intact.
const MANIFEST_SHA256='6192fd21ed9a6b2f50a71161a8275b661f59d4e83167d5342741a3b8b444437d';
const ORIGINAL_MANIFEST_SHA256='de3a801035850f131ce16fc3cafe22a03c7f4df7f076af7669da8557127401fe';
const MAX_MANIFEST_BYTES=512*1024,MAX_CHUNK_BYTES=2*1024*1024,MAX_PNG_BYTES=128*1024;
const HEX=/^[a-f0-9]{64}$/;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const assetRoot=new URL('../public/assets/ufc-rankings/',import.meta.url);
function readAsset(name,limit){
 if(name!=='manifest.json'&&!/^portraits-0[1-8]\.json$/.test(name))throw Error('Invalid portrait bundle path');
 const fd=openSync(new URL(name,assetRoot),'r');
 try{
  const stat=fstatSync(fd);if(!stat.isFile()||stat.size<1||stat.size>limit)throw Error('Portrait bundle exceeds budget');
  const bytes=Buffer.alloc(stat.size+1);let offset=0;
  while(offset<bytes.length){const n=readSync(fd,bytes,offset,bytes.length-offset,null);if(!n)break;offset+=n;}
  if(offset!==stat.size)throw Error('Portrait bundle changed');return bytes.subarray(0,offset);
 }finally{closeSync(fd);}
}
function validRow(row){
 if(!row||typeof row!=='object'||typeof row.athleteId!=='string')return false;
 const slug=row.athleteId.slice(4),profile=row.provenance==='official-athlete-profile';
 if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||row.athleteId!==`ufc:${slug}`||row.athleteUrl!==`https://www.ufc.com/athlete/${slug}`||row.path!==`/assets/ufc-rankings/${slug}${profile?'-profile':''}.png`)return false;
 if(row.provenance!==undefined&&!profile)return false;
 if(profile&&(row.profileSourceUrl!==row.athleteUrl||row.canonicalUrl!==row.athleteUrl||row.imageElement!=='meta[property="og:image"]'||!Number.isFinite(Date.parse(row.fetchedAt))))return false;
 if(typeof row.sourceImageUrl!=='string'||!/^https:\/\/ufc\.com\/images\//.test(row.sourceImageUrl)||row.mime!=='image/png'||row.width!==208||row.height!==130||!Number.isInteger(row.bytes)||row.bytes<33||row.bytes>MAX_PNG_BYTES||!HEX.test(row.sha256))return false;
 const original=row.original;
 if(!original||original.mime!=='image/png'||!Number.isInteger(original.bytes)||original.bytes<33||original.bytes>500000||!HEX.test(original.sha256)||original.width!==(profile?520:208)||original.height!==(profile?325:130))return false;
 if(row.derivation!==(profile?'sips-resample-208x130':'unchanged'))return false;
 return profile||(row.sha256===original.sha256&&row.bytes===original.bytes);
}
function pngBytes(entry,row){
 const encoded=entry?.base64;
 if(typeof encoded!=='string'||encoded.length!==4*Math.ceil(row.bytes/3)||encoded.length>4*Math.ceil(MAX_PNG_BYTES/3)||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))return null;
 const bytes=Buffer.from(encoded,'base64');
 if(bytes.length!==row.bytes||bytes.toString('base64')!==encoded||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR'||bytes.readUInt32BE(16)!==row.width||bytes.readUInt32BE(20)!==row.height||bytes.readUInt32BE(bytes.length-12)!==0||bytes.toString('ascii',bytes.length-8,bytes.length-4)!=='IEND'||digest(bytes)!==row.sha256)return null;
 return bytes;
}
// The injectable local reader permits corruption/missing-file tests without
// touching the shipped files. All reads, hashes, names and sizes stay bounded.
export function loadUfcRankingPortraitBundle({read=readAsset}={}){
 const files=Object.create(null),byAthlete=new Map(),buffers=new Map();
 try{
  const raw=read('manifest.json',MAX_MANIFEST_BYTES);
  if(!Buffer.isBuffer(raw)||raw.length>MAX_MANIFEST_BYTES||digest(raw)!==MANIFEST_SHA256)throw Error('Invalid portrait manifest');
  const manifest=JSON.parse(raw.toString('utf8'));
  if(manifest.formatVersion!==1||manifest.sourceUrl!=='https://www.ufc.com/rankings'||manifest.originalManifestSha256!==ORIGINAL_MANIFEST_SHA256||manifest.packaging?.encoding!=='base64-png-v1'||!Array.isArray(manifest.rows)||manifest.rows.length!==198||!Array.isArray(manifest.chunks)||manifest.chunks.length<1||manifest.chunks.length>8)throw Error('Invalid portrait manifest');
  const allIds=new Set(),allPaths=new Set();
  for(const row of manifest.rows){if(!validRow(row)||allIds.has(row.athleteId)||allPaths.has(row.path))throw Error('Invalid portrait identity');allIds.add(row.athleteId);allPaths.add(row.path);}
  for(const [index,chunk]of manifest.chunks.entries()){
   if(chunk.file!==`portraits-${String(index+1).padStart(2,'0')}.json`||!Number.isInteger(chunk.bytes)||chunk.bytes<1||chunk.bytes>MAX_CHUNK_BYTES||!HEX.test(chunk.sha256)||!Number.isInteger(chunk.entries)||chunk.entries<1||chunk.entries>198)throw Error('Invalid portrait chunk');
   try{
    const raw=read(chunk.file,MAX_CHUNK_BYTES);
    if(!Buffer.isBuffer(raw)||raw.length!==chunk.bytes||digest(raw)!==chunk.sha256)continue;
    const bundle=JSON.parse(raw.toString('utf8'));
    if(bundle.formatVersion!==1||!Array.isArray(bundle.entries)||bundle.entries.length!==chunk.entries)continue;
    const rows=manifest.rows.filter(row=>row.chunk===chunk.file),entries=new Map();
    if(rows.length!==chunk.entries)continue;
    for(const entry of bundle.entries){if(typeof entry?.path!=='string'||entries.has(entry.path))throw Error('Duplicate portrait');entries.set(entry.path,entry);}
    for(const row of rows){
     const bytes=pngBytes(entries.get(row.path),row);if(!bytes)continue;
     buffers.set(row.path,bytes);files[row.path]=row.path.slice(1);byAthlete.set(row.athleteId,Object.freeze(row));
    }
   }catch{/* One unavailable chunk cannot substitute any fighter's image. */}
  }
 }catch{/* Optional artwork fails closed to initials. */}
 return Object.freeze({
  files:Object.freeze(files),
  getBytes(path){const bytes=buffers.get(path);return bytes?Buffer.from(bytes):null;},
  localPortrait(row){const match=byAthlete.get(row?.athleteId);return match&&row.athleteUrl===match.athleteUrl&&(match.provenance==='official-athlete-profile'||row.image===match.sourceImageUrl)?match.path:null;}
 });
}
const bundle=loadUfcRankingPortraitBundle();
export const ufcRankingPortraitFiles=bundle.files;
// Never expose the retained mutable Buffer: each caller gets an independent copy.
export function getUfcRankingPortraitBytes(path){return bundle.getBytes(path);}
export function localUfcRankingPortrait(row){return bundle.localPortrait(row);}
