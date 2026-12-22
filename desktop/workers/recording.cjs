// One user profile owns the recording policy. The scheduler owns the standalone
// manager, the resident owns linked managers, and third-party instances stay external.
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { setTimeout: wait } = require('node:timers/promises');
const { join, dirname } = require('node:path');
const { existsSync, readFileSync } = require('node:fs');
const { store } = require('./access.cjs');
const exec = promisify(execFile);
const modes = ['background','linked','login'];
const file = 'recording.json';
function load(config) {
  const path = join(config,file);
  if (!existsSync(path)) return null;
  const p = JSON.parse(readFileSync(path,'utf8'));
  if (!modes.includes(p.mode) || typeof p.stopped !== 'boolean') throw Error('启动设置损坏');
  return p;
}
async function system(action) {
  const helper = join(dirname(process.execPath),'resources','Recording.exe');
  const result = await exec(helper,[action],{windowsHide:true,timeout:20000});
  return result.stdout.trim();
}
function migrate(tray, login, fresh) {
  if (fresh) return {mode:'background', stopped:false};
  const mode = login === 'login' ? 'login' :
    ['running','background','disabled'].includes(login) || tray.exitMode === 'keep' ? 'background' : 'linked';
  return {mode,stopped:login === 'disabled'};
}
async function configure(config, policy, command=system) {
  const target = policy.stopped ? 'off' : policy.mode;
  await command(target);
  store(config,file,policy);
}
function create({config,resident,testing,authorized,detect,available,command=system}) {
  let policy = load(config) || {mode:'background',stopped:false};
  let queue = Promise.resolve();
  const serialize = fn => {
    const job = queue.then(fn);
    queue = job.catch(()=>{});
    return job;
  };
  const linked = () => !!resident?.linked();
  let external = false;
  const status = () => ({...policy,external,authorized:authorized()});
  async function start() {
    if (testing || !resident || policy.stopped || !authorized() || linked()) return;
    const service = await available();
    if (service !== 'offline' && service !== 'online') throw Error('服务冲突');
    const found = await detect();
    if (service === 'online' || found.state === 'running') {
      external = !linked() && (await command('query')) !== 'running';
      return;
    }
    if (found.state !== 'stopped' || !authorized()) throw Error('组件不可用');
    external = false;
    if (policy.mode === 'background') {
      // An external manager may have been running at installation. Only take
      // over once it is gone, never silently re-enable a disabled task.
      const task = await command('query');
      if (task==='disabled') {
        policy = {...policy,stopped:true};
        store(config,file,policy);
        return;
      }
      if (task==='linked') await command('background');
      if (authorized()) await command('start');
    } else if (!await resident.startLinked()) throw Error('无法启动联动记录');
  }
  async function apply(next) {
    const prior = policy;
    if (!testing) {
      if (!resident) throw Error('需要桌面入口');
      // Revoking permission and stopping collection must also remove the logon action.
      const target = authorized() ? next : {...next,stopped:true};
      const oldTask = await command('query');
      const release = linked() && (target.stopped || target.mode==='background');
      const switching = oldTask==='running' && (target.stopped || target.mode!=='background');
      await command(target.stopped ? 'off' : target.mode);
      if (release) resident.stopLinked();
      if (switching || release) external = false;
      if (release || switching) {
        for (let i=0;i<40;i++) {
          if (!linked() && (await detect()).state === 'stopped') break;
          await wait(150);
        }
      }
    }
    policy = next;
    try {
      store(config,file,next);
      await start();
    } catch (e) {
      policy = prior;
      if (authorized()) await configure(config,prior,testing ? async()=>{} : command);
      else store(config,file,prior);
      await start().catch(()=>{});
      throw e;
    }
    return status();
  }
  return {
    status, idle:()=>queue,
    open:()=>serialize(start),
    change:action=>serialize(async()=>{
      if (action===undefined) return status();
      if (modes.includes(action)) return apply({...policy,mode:action});
      if (action==='stop') return apply({...policy,stopped:true});
      if (action==='resume' && authorized()) return apply({...policy,stopped:false});
      if (action==='permission') return apply(policy);
      throw Error('未知的启动设置');
    }),
  };
}
module.exports = {create,configure,load,system,migrate,modes};
