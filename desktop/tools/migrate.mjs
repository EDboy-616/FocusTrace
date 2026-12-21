// v0.7 数据迁移工具：迁移核心在 desktop/workers/migrate.cjs，安装版首次启动也使用同一实现。
// 用法: node desktop/tools/migrate.mjs --source <旧数据目录> --target <新数据目录> [--time-zone Asia/Shanghai]
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { migrateProfile, compareDatabases } = require('../workers/migrate.cjs');
export { migrateProfile, compareDatabases };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = name => {
    const index = process.argv.indexOf(name);
    return index > 0 ? process.argv[index + 1] : undefined;
  };
  try {
    const report = await migrateProfile({
      source: arg('--source'),
      target: arg('--target'),
      timeZone: arg('--time-zone') || Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    console.log(
      `迁移完成：${report.events} 条记录、${report.sampling} 条采样，逐段对照 ${report.daysCompared} 天一致，` +
        `偏好 ${report.preferences.length} 项。`,
    );
  } catch (error) {
    console.error('迁移未完成：' + error.message);
    process.exitCode = 1;
  }
}