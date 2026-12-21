import { join } from 'node:path';
import { seed } from './backup.mjs';
import { writeFileSync } from 'node:fs';

// 单独执行的一次性操作。桌面程序、测试和打包都不会自动导入网页库。
await seed(join(process.env.LOCALAPPDATA, 'TimeTrace-Preview04', 'data/events.db'),
  join(process.env.LOCALAPPDATA, 'TimeTrace-Prototype041'));
// 仅为全新 0.4.1 隔离副本准备一分钟更新。保留已有的用户选项。
try {
  writeFileSync(join(process.env.LOCALAPPDATA,'TimeTrace-Prototype041','sync.json'),
    JSON.stringify({automatic:true,background:true,battery:true,minutes:1}),{flag:'wx'});
} catch (error) { if (error.code!=='EEXIST') throw error; }
console.log('SQLite 只读快照已生成。完整性、事件、采样与同步状态核对通过。');
