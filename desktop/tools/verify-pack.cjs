// 校验自有文件、许可与选定的 SQLite 预编译模块。不是对完整 Electron 安装目录的扫描。
const assert = require('node:assert/strict');
const { filesFor, desktopHead, resolver } = require('../main/assets.cjs');
const { createManifest, rawSync } = require('./pack-manifest.cjs');

function nativeTarget(bytes) {
  // 只读预编译文件的 PE / Mach-O 文件头，不加载其他平台的原生模块。
  if (bytes.length >= 32 && bytes.readUInt32LE(0) === 0xfeedfacf) {
    const cpu = bytes.readUInt32LE(4);
    if (cpu === 0x0100000c) return 'darwin-arm64';
    if (cpu === 0x01000007) return 'darwin-x64';
  }
  if (bytes.length >= 64 && bytes.toString('ascii',0,2) === 'MZ') {
    const pe = bytes.readUInt32LE(60);
    if (pe >= 64 && pe+24 <= bytes.length && bytes.readUInt32LE(pe) === 0x4550 &&
        bytes.readUInt16LE(pe+4) === 0x8664) return 'win32-x64';
  }
  return 'unknown';
}

function checkPages(plan, files) {
  const asset = resolver(filesFor(plan));
  const main = files.get('design/today-v4.html').toString();
  const quick = files.get('design/quick.html').toString();
  const qa = plan.purpose === 'qa';
  assert.equal(/sample\.js/.test(main),qa,'示例脚本与用途不符');
  assert.equal(/sourceTrigger/.test(main),qa,'来源入口与用途不符');
  assert.equal(/<select\b[^>]*\bid=["']source["']/.test(main),qa,'来源选择器与用途不符');
  const referenced = new Set();
  for (const html of [main,quick,desktopHead]) {
    for (const [,url] of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
      const file = asset('timetrace://app/'+url);
      assert.ok(file && files.has('design/'+file),'页面资源缺失：'+url);
      referenced.add(file);
    }
  }
  for (const name of ['tide','journal','orbit','mosaic','quick','desktop']) {
    for (const ext of ['.css','.js']) assert.ok(referenced.has(name+ext),'页面未加载：'+name+ext);
  }
  // workspace.js 在首次进入区间页时按同名 JS/CSS 成对加载。
  const workspace = files.get('design/workspace.js').toString();
  const list = workspace.match(/const\s+([\w$]+)\s*=\s*\[([^\]]+)\];\s*await Promise\.all\(\1\.flatMap\(/);
  assert.ok(list,'找不到区间页按需加载清单');
  const names = list[2].split(',').map(value=>value.trim().match(/^['"]([\w-]+)['"]$/)?.[1]);
  for (const name of names) {
    assert.ok(name,'无法解析按需加载资源');
    for (const ext of ['.css','.js']) {
      const file = name+ext;
      assert.ok(asset('timetrace://app/'+file) && files.has('design/'+file),'按需资源缺失：'+file);
      referenced.add(file);
    }
  }
  for (const file of filesFor(plan))
    if (!file.endsWith('.html')) assert.ok(referenced.has(file),'未核对的页面资源：'+file);
}

function verifyContents(plan, files, syncSource) {
  const expected = createManifest(plan);
  // builder 会原地改写配置。仅接受生成器给出的目标及文件映射，包含解包规则和外部资源。
  assert.deepEqual(plan,expected,'打包配置与目标不一致');
  const native = 'node_modules/better-sqlite3/prebuilds/'+plan.platform+'-'+plan.arch+'.node';
  assert.deepEqual(plan.asarUnpack,[native]);
  const allowed = new Set(['package.json',native,rawSync,'LICENSE.FocusTrace.txt',
    ...expected.runtime,...filesFor(plan).map(file=>'design/'+file)]);
  for (const name of files.keys()) assert.ok(allowed.has(name),'未声明的文件：'+name);
  for (const name of allowed) assert.ok(files.get(name)?.length,'缺少文件或内容为空：'+name);
  assert.equal(JSON.parse(files.get('package.json')).main,'main/index.cjs');
  assert.equal(nativeTarget(files.get(native)),plan.platform+'-'+plan.arch,'SQLite 二进制架构不符');
  assert.ok(files.get(rawSync).equals(syncSource),'sync.mjs 必须逐字节原样复制');
  checkPages(plan,files);
}

module.exports = { verifyContents, nativeTarget };
