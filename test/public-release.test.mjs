import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server.mjs';

test('a clean install serves demo and keeps Fantasy routes and third-party images off by default', async () => {
 const root=await mkdtemp(join(tmpdir(),'courtside-release-'));
 const server=await createApp({dataDir:root,fetcher:async()=>{throw Error('Unexpected external call');}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try {
  const base='http://127.0.0.1:'+server.address().port;
  for(const path of ['/health','/admin','/display','/live-view.mjs']) assert.equal((await fetch(base+path)).status,200);
  const tv=await fetch(base+'/display');
  assert.doesNotMatch(tv.headers.get('content-security-policy'),/espncdn|sleepercdn|yimg/);
  const response=await fetch(base+'/api/state?display=1');
  const json=await response.json();
  assert.equal(json.feed.provider,'sample');
  assert.equal(json.config.bottomPanel,'leaderboards');
  assert.equal(json.fantasyEnabled,false);
  assert.equal('fantasyMatchups' in json.feed,false);
  assert.equal((await fetch(base+'/api/fantasy/connections')).status,404);
  assert.equal((await fetch(base+'/api/config',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:json.revision,config:{...json.config,bottomPanel:'fantasy'}})})).status,400);
  for(const path of ['/fantasy-connections.json','/data/settings.json','/venue-backgrounds/pack-nfl.json','/boxing-portraits/unverified.webp']) assert.equal((await fetch(base+path)).status,404);
 } finally {await new Promise(r=>server.close(r));await rm(root,{recursive:true,force:true});}
});

test('Fantasy opt-in requires a PIN even for localhost-only operation', async () => {
 await assert.rejects(createApp({fantasyEnabled:true,pin:''}),/Fantasy requires/);
 await assert.rejects(createApp({fantasyEnabled:true,pin:'test-only-code',controllerAuth:'lan'}),/Fantasy requires/);
});

test('sample mode does not change the public candidate on restart', async () => {
 const root=await mkdtemp(join(tmpdir(),'courtside-restart-'));
 const settings=join(root,'settings.json');
 await writeFile(settings,JSON.stringify({bottomPanel:'fantasy'})+'\n',{mode:0o600});
 const saved=await readFile(settings,'utf8');
 const server=await createApp({dataDir:root});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try {
  const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/state');
  assert.equal((await r.json()).config.bottomPanel,'leaderboards');
  assert.equal(await readFile(settings,'utf8'),saved);
 } finally {await new Promise(r=>server.close(r));await rm(root,{recursive:true,force:true});}
});
