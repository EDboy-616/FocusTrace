// Always synthetic, created in a fresh QA folder before starting the Windows host.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openDb } from '../../src/aw-importer/sync.mjs';
import { createDataService } from '../../src/data-service.mjs';
import assert from 'node:assert/strict';

const id = process.argv[2];
assert.match(id,/^[a-f0-9]{32}$/);
const dir=join(process.env.LOCALAPPDATA,'TimeTrace-QA-'+id);
mkdirSync(dir);
mkdirSync(join(dir,'data'));
const db=openDb(join(dir,'data/events.db'));
const origin=Date.now()-120000;
const windows=['explorer.exe','msedge.exe','node.exe'].map((app,i)=>({
  id:i+1, s:origin+i*30000, e:origin+(i+1)*30000, data:{app,title:'Fixture'},
}));
const input={windows,samples:windows,states:[{s:origin,e:origin+90000,data:{status:'not-afk'}}],through:origin+90000};
try {
  const service=createDataService(db,{read:async()=>input});
  const result=await service.sync({warmIcons:false});
  assert.ok(result.ok);
  await service.drain();
} finally {db.close();}
