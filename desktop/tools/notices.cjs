// Read the exact build inputs, including vendored MIT/ISC/Apache texts.
// Abort the release if a runtime package has no notice.
const fs=require('node:fs'), path=require('node:path');
const {execFileSync}=require('node:child_process');
const read=file=>fs.readFileSync(file,'utf8').trim();
const run=(cmd,args)=>execFileSync(cmd,args,{encoding:'utf8',windowsHide:true}).trim();
function notices(out,nsis) {
  const native=path.resolve('../native/windows/Cargo.toml');
  const sections=[
    'HourInk · © 2026 EDboy-616 · MIT\n'+read('../LICENSE'),
    read('tools/ActivityWatch.txt')+'\nMPL 2.0: LICENSE.ActivityWatch.txt',
    'Electron '+require('electron/package.json').version+
      ' · win-unpacked/LICENSE.electron.txt and LICENSES.chromium.html\n'+read('node_modules/electron/dist/LICENSE'),
    'SQLite · public domain · https://sqlite.org/copyright.html',
    'NSIS · https://nsis.sourceforge.io/License\n'+read(path.join(nsis,'COPYING')),
  ];
  for (const [dir,p] of Object.entries(require('../package-lock.json').packages)) {
    if (!dir || p.dev) continue;
    if (JSON.parse(read(path.join(dir,'package.json'))).version!==p.version) throw Error('version mismatch '+dir);
    const name=dir.slice('node_modules/'.length);
    const legal=fs.readdirSync(dir).filter(n=>/^(license|notice)(\.md|\.txt)?$/i.test(n));
    if (!legal.length) throw Error('missing license '+dir);
    sections.push(name+' '+p.version+' · '+p.license+' · https://www.npmjs.com/package/'+name+'\n'+legal.map(f=>read(path.join(dir,f))).join('\n'));
  }
  const crates=run('cargo',['tree','--locked','--offline','--manifest-path',native,'--edges','normal','--prefix','none','--format','{p}|{l}|{r}']);
  const registry=path.join(process.env.CARGO_HOME || path.join(require('node:os').homedir(),'.cargo'),'registry/src');
  for(const line of new Set(crates.split(/\r?\n/).slice(1))) {
    const [pkg,license,repo]=line.split('|');
    if (!license.split(' OR ').includes('MIT')) throw Error('Review crate '+pkg);
    const dir=fs.readdirSync(registry).map(n=>path.join(registry,n,pkg.replace(' v','-').replace(' (*)',''))).find(f=>fs.existsSync(f));
    const file=fs.readdirSync(dir).find(f=>/^license(-mit)?(\.md|\.txt)?$/i.test(f));
    if (!file) throw Error('Missing MIT text '+pkg);
    sections.push(pkg+' · '+license+' · MIT selected · '+repo+'\n'+read(path.join(dir,file)));
  }
  fs.copyFileSync(path.join(run('rustc',['--print','sysroot']),'share/doc/rust/COPYRIGHT-library.html'),path.join(out,'Rust-library.html'));
  sections.push(run('rustc',['--version'])+' · Rust-library.html');
  fs.writeFileSync(path.join(out,'THIRD-PARTY.txt'),sections.join('\n\n------------------------------------\n\n')+'\n');
}
module.exports=notices;
