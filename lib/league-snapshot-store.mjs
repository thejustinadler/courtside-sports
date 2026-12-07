import {constants} from 'node:fs';
import {open,rename,unlink} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

// This is a dedicated safe-snapshot store, never the provider response cache.
// Bound reads before allocating/parsing; do not follow symlinks or open devices.
export const SNAPSHOT_MAX_BYTES=2*1024*1024;
export const SNAPSHOT_MAX_ENTRIES=45; // 13 datasets and 32 NFL team summaries.
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(',')===[...keys].sort().join(',');
export class LeagueSnapshotStore{
  constructor(dataDir){this.file=dataDir?path.join(dataDir,'league-safe-snapshots.json'):null;}
  async load(now,validate){
    if(!this.file)return [];
    let handle;
    try{
      handle=await open(this.file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
      const info=await handle.stat();
      if(!info.isFile()||info.size<2||info.size>SNAPSHOT_MAX_BYTES)return [];
      const buffer=Buffer.alloc(SNAPSHOT_MAX_BYTES+1);let size=0;
      while(size<buffer.length){const read=await handle.read(buffer,size,buffer.length-size,null);if(!read.bytesRead)break;size+=read.bytesRead;}
      if(size>SNAPSHOT_MAX_BYTES)return [];
      const file=JSON.parse(buffer.subarray(0,size).toString('utf8'));
      if(!exact(file,['schemaVersion','savedAt','entries'])||file.schemaVersion!==1||typeof file.savedAt!=='string'||new Date(Date.parse(file.savedAt)).toISOString()!==file.savedAt||Date.parse(file.savedAt)>now||!Array.isArray(file.entries)||file.entries.length>SNAPSHOT_MAX_ENTRIES)return [];
      const ids=new Set();
      return file.entries.map(entry=>{
        const data=validate(entry,now);
        if(Date.parse(entry.safeAt)>Date.parse(file.savedAt)||ids.has(data.id))throw Error('Invalid snapshot envelope.');
        ids.add(data.id);return {entry,data};
      });
    }catch{return [];}
    finally{await handle?.close().catch(()=>{});}
  }
  async save(entries,now){
    if(!this.file)return;
    if(entries.length>SNAPSHOT_MAX_ENTRIES)throw Error('Too many safe snapshots.');
    const body=JSON.stringify({schemaVersion:1,savedAt:new Date(now).toISOString(),entries});
    if(Buffer.byteLength(body)>SNAPSHOT_MAX_BYTES)throw Error('Safe snapshot store is too large.');
    const temporary=this.file+'.'+randomUUID()+'.tmp';let handle;
    try{
      handle=await open(temporary,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
      await handle.writeFile(body);await handle.sync();await handle.close();handle=null;
      await rename(temporary,this.file);
    }finally{await handle?.close().catch(()=>{});await unlink(temporary).catch(()=>{});}
  }
}
