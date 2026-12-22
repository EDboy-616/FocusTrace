// 仅在安装阶段编译本仓库的小工具。运行时无需 SDK、编译器、PowerShell 或管理员权限。
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { helper as webHelper } from '../src/app-icons/index.mjs';

const helper = process.argv.includes('--desktop')
  ? fileURLToPath(new URL('../desktop/dist/helpers/WindowsIcons.exe', import.meta.url))
  : webHelper;

if (process.platform === 'win32') {
  try {
    const source = fileURLToPath(new URL('../src/app-icons/WindowsIcons.cs', import.meta.url));
    const csc = ['Framework64', 'Framework']
      .map((dir) => path.join(process.env.SystemRoot, 'Microsoft.NET', dir, 'v4.0.30319', 'csc.exe'))
      .find((filename) => existsSync(filename));
    if (!csc) throw Error();
    mkdirSync(path.dirname(helper), { recursive: true });
    if (process.argv.includes('--desktop')) {
      execFileSync(csc,['/nologo','/optimize+','/target:exe','/codepage:65001','/r:Microsoft.CSharp.dll','/r:System.Management.dll',
        '/win32icon:'+fileURLToPath(new URL('../desktop/icons/hourink.ico',import.meta.url)),
        '/out:'+path.join(path.dirname(helper),'Recording.exe'),
        fileURLToPath(new URL('../desktop/tools/Recording.cs',import.meta.url))], {windowsHide:true,stdio:'inherit'});
    }
    execFileSync(
      csc,
      [
        '/nologo',
        '/optimize+',
        '/target:exe',
        '/codepage:65001',
        '/r:System.Drawing.dll',
        '/win32icon:'+fileURLToPath(new URL('../desktop/icons/hourink.ico',import.meta.url)),
        '/r:System.Web.Extensions.dll',
        '/out:' + helper,
        source,
      ],
      { windowsHide: true, stdio: 'inherit', timeout: 30000 },
    );
  } catch {
    console.warn('本机应用图标组件构建失败，HourInk 将使用文字标识。');
    if (!process.argv.includes('--optional')) process.exitCode = 1;
  }
}
