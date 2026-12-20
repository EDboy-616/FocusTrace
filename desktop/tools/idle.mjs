import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {cpus,tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import { previewUi } from './preview.mjs';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
const saver=process.argv.includes('--saver');
const previous=process.argv.slice(2).find(v=>v!=='--saver');
const id=previous || randomUUID().replaceAll('-','');
assert.match(id,/^[0-9a-f]{32}$/);
const profile=join(process.env.LOCALAPPDATA,'TimeTrace-QA-'+id);
const exe=previewUi;
const script=fileURLToPath(new URL('resident-memory.ps1',import.meta.url));
const env={...process.env,TIMETRACE_QA:id,TIMETRACE_QA_DATA:'0',TIMETRACE_BENCH:'0',TIMETRACE_IDLE_BENCH:'1'};
let rows;
if (previous) rows=JSON.parse(readFileSync(join(profile,'samples.json'),'utf8'));
else {
  if (saver) {
    mkdirSync(profile);
    writeFileSync(join(profile,'tray.json'),JSON.stringify({saver:true}));
  }
  const proc=spawn(exe,['--tray'],{env,windowsHide:true,cwd:tmpdir(),stdio:'ignore'});
  const done=once(proc,'exit');
  console.log('QA',profile);
  await wait(1000);
  rows=JSON.parse(execFileSync('pwsh',['-NoProfile','-File',script,'-RootId',String(proc.pid),'-Samples','900'],
    {windowsHide:true,encoding:'utf8',maxBuffer:8000000,timeout:175000}));
  assert.equal((await done)[0],0);
  writeFileSync(join(profile,'samples.json'),JSON.stringify(rows));
}
const stages=readFileSync(join(profile,'idle.jsonl'),'utf8').trim().split(/\r?\n/).map(s=>JSON.parse(s));
assert.equal(stages.at(-1).stage,'exit');
const times=[...new Set(rows.map(r=>r.at))];
const sum=(list,key)=>list.reduce((s,r)=>s+r[key],0);
const mib=n=>+(n/1048576).toFixed(2);
for(const [i,stage] of stages.entries()) {
  if(!['cold','released','quick','repeat','idle'].includes(stage.stage)) continue;
  const end=stages[i+1].at;
  const start=stage.at+(stage.stage==='repeat'?0:stage.stage==='idle'?7000:1500);
  const ts=times.filter(t=>t>=start&&t<end);
  assert.ok(ts.length>=3);
  const current=rows.filter(r=>ts.includes(r.at));
  const app=current.filter(r=>!r.name.startsWith('aw-'));
  const aw=current.filter(r=>r.name.startsWith('aw-'));
  const peak=Math.max(...ts.map(t=>sum(app.filter(r=>r.at===t),'private')));
  let cpu=0,writes=0;
  const prev=new Map();
  for(const r of app) {
    const p=prev.get(r.pid);
    if (p) {cpu+=r.cpu-p.cpu;writes+=r.writes-p.writes;}
    prev.set(r.pid,r);
  }
  console.log(stage.stage,{samples:ts.length,avg:mib(sum(app,'private')/ts.length),peak:mib(peak),
    commit:mib(sum(app,'commit')/ts.length),aw:mib(sum(aw,'private')/ts.length),total:mib(sum(current,'private')/ts.length),
    cpu:+(cpu/(ts.at(-1)-ts[0])/100/cpus().length).toFixed(3),writes,heap:mib(stage.heap),windows:stage.windows});
}
