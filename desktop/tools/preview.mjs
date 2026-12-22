import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const {version} = createRequire(import.meta.url)('../package.json');
const output = process.env.TIMETRACE_STAGE === '1' ? 'dist/candidate' : 'dist';
// 仅供带随机 QA 标识的窗口测试使用。正常启动走顶层 Rust 入口。
export const previewUi = fileURLToPath(new URL(
  '../'+output+'/v'+version+'/win-unpacked/FocusTrace.exe', import.meta.url));

// UI 开发时用 --source 在独立 QA 实例中加载工作区，无需重打安装包。
export function previewLaunch(args = []) {
  return process.argv.includes('--source')
    ? { args:[dirname(fileURLToPath(new URL('../package.json', import.meta.url))), ...args] }
    : { executablePath:previewUi, args };
}
