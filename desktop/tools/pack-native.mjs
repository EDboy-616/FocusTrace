import {execFileSync} from 'node:child_process';
import {copyFileSync} from 'node:fs';
import { createRequire } from 'node:module';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const {version}=createRequire(import.meta.url)('../package.json');
const output=process.env.TIMETRACE_STAGE==='1'?'dist/candidate':'dist';
const native=join(root,'../native/windows');
const run=(exe,args,cwd)=>execFileSync(exe,args,{cwd,stdio:'inherit',windowsHide:true});
// --prebuilt allows a release build made with the local offline cargo cache.
if (!process.argv.includes('--prebuilt')) run('cargo',['build','--release','--locked'],native);
run(process.execPath,['tools/pack.cjs'],root);
copyFileSync(join(native,'target/release/timetrace-resident.exe'),join(root,output,'v'+version,'FocusTrace.exe'));
