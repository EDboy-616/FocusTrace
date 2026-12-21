import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const native=join(root,'../native/windows');
const run=(exe,args,cwd)=>execFileSync(exe,args,{cwd,stdio:'inherit',windowsHide:true});
// --prebuilt 跳过 cargo，直接用已有的 release 可执行文件重打安装包。
if (!process.argv.includes('--prebuilt')) run('cargo',['build','--release','--locked'],native);
run(process.execPath,['tools/pack-installer.cjs'],root);