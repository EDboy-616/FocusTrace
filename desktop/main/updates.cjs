// Only the main process contacts GitHub. Neither IPC nor the local cache supplies
// an executable path, URL, command line or trusted checksum.
const { createHash, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { createReadStream, promises: fs } = require('node:fs');
const { join, dirname } = require('node:path');
const { pipeline } = require('node:stream/promises');
const { Readable } = require('node:stream');
const { once } = require('node:events');

const {repository:repo, product} = require('./identity.cjs');
const endpoint = 'https://api.github.com/repos/'+repo+'/releases/latest';
const downloads = 'https://github.com/'+repo+'/releases/download/';
const day = 86400000;
const versionPattern = /^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}$/;
const filename = version => product+'-Setup-'+version+'-win-x64.exe';
function newer(version, current) {
  if (typeof version !== 'string' || !versionPattern.test(version) || !versionPattern.test(current)) return false;
  const a = version.split('.').map(Number), b = current.split('.').map(Number);
  return (a[0]-b[0] || a[1]-b[1] || a[2]-b[2]) > 0;
}

async function latest(current, request) {
  const response = await request(endpoint, {
    headers:{Accept:'application/vnd.github+json','User-Agent':product},
    redirect:'error', signal:AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error('release');
  const release = await response.json();
  const version = release.tag_name?.slice(1);
  if (release.draft !== false || release.prerelease !== false || release.tag_name !== 'v'+version ||
      !versionPattern.test(version) || !versionPattern.test(current)) throw Error('release');
  if (!newer(version,current)) return null;
  const name = filename(version);
  const asset = release.assets?.find(a=>a.name === name && a.state === 'uploaded');
  if (!asset || !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > 1024**3 ||
      !/^sha256:[a-f0-9]{64}$/.test(asset.digest)) throw Error('asset');
  return {version, size:asset.size, digest:asset.digest.slice(7), url:downloads+'v'+version+'/'+name};
}

async function fetchAsset(release, request, signal) {
  let url = release.url;
  for (let i=0; i<4; i++) {
    const res = await request(url,{signal,redirect:'manual',headers:{'User-Agent':product}});
    if (res.status === 200 && res.body) return res.body;
    await res.body?.cancel();
    if (![301,302,303,307,308].includes(res.status)) break;
    const target = new URL(res.headers.get('location'));
    if (target.protocol !== 'https:' || target.port || target.username || target.password ||
        !['release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(target.hostname)) break;
    url = target.href;
  }
  throw Error('download');
}

async function matches(file, release) {
  const stat = await fs.lstat(file).catch(()=>null);
  if (!stat?.isFile() || stat.nlink !== 1 || stat.size !== release.size) return false;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex') === release.digest;
}

async function launch(file) {
  // NSIS requests a graceful resident shutdown, waits for the UI and restarts
  // the outer launcher. Do not inherit a working directory in the install tree.
  const child = spawn(file, ['/S','/FTUPDATE'], {cwd:dirname(file),detached:true,stdio:'ignore'});
  await once(child,'spawn');
  child.unref();
}

function createUpdates({profile, current, notify, request = fetch, start = launch, now = Date.now}) {
  const dir = join(profile,'updates'), cache = join(dir,'release.json');
  let state = {automatic:true, phase:'idle', version:null, checked:0};
  let trusted, controller, busy = false, retryAfter = 0;
  const publish = patch => {
    state = {...state,...patch};
    notify(state);
  };
  async function save() {
    const {automatic,checked,version,size} = state;
    const temp = cache+'.'+randomUUID();
    await fs.writeFile(temp, JSON.stringify({automatic,checked,version,size,retryAfter}),{flag:'wx'});
    await fs.rename(temp,cache);
  }
  const ready = (async()=>{
    await fs.mkdir(dir,{recursive:true});
    if (!(await fs.lstat(dir)).isDirectory()) throw Error('directory');
    const saved = await fs.readFile(cache,'utf8').then(JSON.parse).catch(error=>{
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    state.automatic = saved?.automatic !== false;
    if (Number.isSafeInteger(saved?.retryAfter) && saved.retryAfter <= now()+3600000)
      retryAfter = saved.retryAfter;
    if (Number.isSafeInteger(saved?.checked) && saved.checked > 0 && saved.checked <= now()) {
      state.checked = saved.checked;
      state.phase = 'current';
      if (newer(saved.version,current) && Number.isSafeInteger(saved.size) && saved.size>0) {
        state.version = saved.version;
        state.size = saved.size;
        const file = join(dir,filename(saved.version));
        state.phase = (await fs.lstat(file).catch(()=>null))?.isFile() ? 'cached' : 'available';
      }
    }
    // An installer may still be running on the first launch of the new version.
    for (const name of await fs.readdir(dir)) {
      const match = /^(?:FocusTrace|HourInk)-Setup-([0-9.]+)-win-x64\.exe(\.part)?$/.exec(name);
      if (match && versionPattern.test(match[1]) && (match[2] || !newer(match[1],current)))
        await fs.unlink(join(dir,name)).catch(()=>{});
    }
  })().catch(()=>{ state = {...state,automatic:false,phase:'storage'}; });

  async function check() {
    publish({phase:'checking'});
    retryAfter = now()+3600000;
    try { trusted = await latest(current, request); }
    catch (error) {
      await save();
      throw error;
    }
    const version = trusted?.version || null;
    const cached = trusted && await matches(join(dir,filename(version)),trusted);
    state = {...state,version,size:trusted?.size,checked:now()};
    await save();
    publish({phase:cached ? 'ready' : version ? 'available' : 'current'});
  }
  async function download() {
    // On a fresh process reacquire the expected digest from GitHub before
    // trusting any bytes, even if an installer is already on disk.
    if (!trusted) {
      const selected = state.version;
      await check();
      if (state.version !== selected) return;
    }
    if (!trusted || state.phase === 'ready') return;
    const file = join(dir,filename(trusted.version)), part = file+'.part';
    controller = new AbortController();
    const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(30*60*1000)]);
    publish({phase:'downloading',percent:0});
    try {
      const handle = await fs.open(part,'wx');
      try {
        const body = await fetchAsset(trusted,request,signal);
        let bytes = 0;
        await pipeline(Readable.fromWeb(body), async function* (stream) {
          for await (const chunk of stream) {
            bytes += chunk.length;
            if (bytes > trusted.size) throw Error('checksum');
            const percent = Math.floor(bytes*100/trusted.size);
            if (percent !== state.percent) publish({percent});
            yield chunk;
          }
        }, handle.createWriteStream(), {signal});
      } finally { await handle.close(); }
      publish({phase:'verifying'});
      if (!await matches(part,trusted)) throw Error('checksum');
      await fs.rename(part,file);
      publish({phase:'ready'});
    } catch (e) {
      await fs.unlink(part).catch(()=>{});
      if (controller.signal.aborted) publish({phase:'available'});
      else throw e;
    } finally { controller = null; }
  }
  async function install() {
    const file = join(dir,filename(trusted.version));
    publish({phase:'verifying'});
    if (!await matches(file,trusted)) throw Error('checksum');
    publish({phase:'installing'});
    await start(file);
    // Normally this process has exited long before the timeout.
    setTimeout(()=>publish({phase:'installFailed'}),60000).unref();
  }
  async function run(action, value) {
    await ready;
    if (action === 'cancel' && state.phase === 'downloading') controller.abort();
    if (busy || state.phase === 'storage' || state.phase === 'installing') return state;
    busy = true;
    try {
      if (action === 'automatic' && typeof value === 'boolean') {
        const previous = state.automatic;
        state = {...state,automatic:value};
        try { await save(); } catch (err) { state = {...state,automatic:previous}; throw err; }
      } else if (action === 'check' || (action === 'due' && state.automatic && now() >= retryAfter &&
          (!state.checked || now()-state.checked >= day || now()<state.checked))) {
        await check();
      } else if (action === 'download' && state.version && state.phase !== 'ready') {
        await download();
      } else if (action === 'install' && state.phase === 'ready' && trusted) {
        await install();
      }
    } catch (error) {
      const phase = error.message === 'checksum' ? 'checksum' : error.message === 'asset' ? 'missing' :
        state.phase === 'checking' ? 'checkFailed' : action === 'install' ? 'installFailed' :
        action === 'download' ? 'downloadFailed' : 'storage';
      if (phase === 'missing' || phase === 'checkFailed' || phase === 'checksum') trusted = null;
      publish({phase});
    } finally { busy = false; }
    return state;
  }
  return {run, busy:()=>busy, close:()=>controller?.abort()};
}
module.exports = {createUpdates, newer, latest};
