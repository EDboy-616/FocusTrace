// 托盘退出与「关窗即退出」共用；系统关机、安装升级、界面进程回收不走此处。
const { execFile } = require('node:child_process');
const { join } = require('node:path');
const { readFileSync, unlinkSync } = require('node:fs');
const { store } = require('../workers/access.cjs');

// 只在明确停止成功后写入。按授权代次匹配，先消费再检查，防止后台重试或重新授权后误启动。
const pending = 'resume-watch.json';
function mark(config, token) {
  if (token) store(config,pending,{token});
}
function consume(config, token) {
  const file = join(config,pending);
  try {
    const raw = readFileSync(file,'utf8');
    unlinkSync(file);
    return !!token && JSON.parse(raw)?.token === token;
  } catch { return false; }
}

function watch(stop) {
  const exe = join(process.resourcesPath,'../../TimeTrace.exe');
  return new Promise(resolve => execFile(exe,[stop ? '--stop-activitywatch' : '--activitywatch-state'],
    {windowsHide:true,timeout:45000}, error =>
      resolve(!error ? 0 : [1,3].includes(error.code) ? error.code : 2)));
}

const valid = value => ['keep','stop','linked'].includes(value) ? value : 'ask';

async function decide(mode, prompt, remember, service = watch, stopped = () => {}) {
  if (mode === 'keep') return true;
  // 独立启动的 ActivityWatch 即使在联动模式也由用户决定是否关闭。
  if (mode === 'linked') mode = 'ask';
  const state = await service(false);
  if (state === 0 || state === 3) return true;
  let choice = valid(mode), save = false;
  if (state === 1 && choice === 'ask') {
    const answer = await prompt({
      message:'退出后，继续记录吗？',
      detail:'停止后，下次打开 FocusTrace 自动恢复记录。登录启动设置不变。',
      buttons:['继续记录','停止记录','取消'], defaultId:0, cancelId:2,
      checkboxLabel:'记住我的选择', checkboxChecked:false,
    });
    if (![0,1].includes(answer.response)) return false;
    choice = answer.response === 0 ? 'keep' : 'stop';
    save = answer.checkboxChecked;
  }
  if (state !== 1 || (choice === 'stop' && await service(true) !== 0)) {
    const answer = await prompt({
      message:'无法确认 ActivityWatch 已停止',
      detail:'它可能还在记录。可在 ActivityWatch 托盘菜单中选择退出。',
      buttons:['取消','仅退出 FocusTrace'], defaultId:0, cancelId:0,
    });
    return answer.response === 1;
  }
  if (choice === 'stop') stopped();
  if (save) remember(choice);
  return true;
}

module.exports = { valid, decide, mark, consume, watch };
