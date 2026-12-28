import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const root = fileURLToPath(new URL('../', import.meta.url));
const digest = (data) => createHash('sha256').update(data).digest('hex');
const hashes = {
  'dist/server.js': 'e066c03c1e6e4468dd4e41d12f6588c34507781aae9209db8aa2d035efda5d05',
  'dist/tools/local-command-review.js': '42f538191551656c25166774f94d1f7d4af1653363a48aecc42066a11e6c6e24',
  'dist/tools/schemas.js': '2cb79655a59f52a891f5a002a12db5174b337e48bc12e4ed9a92ac6357b7d3ae',
  'dist/custom-stdio.js': 'ac0a89f0093c071aa465c73af1cc1d5486e66a08ccf8bbbacc13b65657ef863f',
  'dist/utils/files/image.js': '494a557e1ed565526df8cbb08c2361f80b44037d439802df68cc791f2717db86',
  'dist/utils/files/factory.js': '994f7422f9405b23fd67b020f57e044e0dd568dcda3867577611cca172c00386',
};
const guardScript = 'worker/patches/desktop-commander-image-guard.mjs';
const zodScript = 'scripts/apply-desktop-commander-zod-compat.mjs';
const checked = async (base) => {
  const dc = join(base, 'node_modules/@wonderwhy-er/desktop-commander');
  assert.equal(JSON.parse(await readFile(join(dc, 'package.json'), 'utf8')).version, '0.3.9');
  for (const [path, sha] of Object.entries(hashes)) assert.equal(digest(await readFile(join(dc, path))), sha, path);
  return dc;
};
test('root and worker preserve exact audited guard outputs', async () => {
  await checked(root);
  await checked(join(root, 'worker'));
});
test('tampered guard input fails closed, before writing any targeted file', async () => {
  const dc = await checked(root);
  const temp = await mkdtemp(join(tmpdir(), 'cc-039-guard-regression-'));
  const fake = join(temp, 'node_modules/@wonderwhy-er/desktop-commander');
  const write = async (name, data) => {
    const p=join(fake,name); await mkdir(dirname(p),{recursive:true}); await writeFile(p,data);
  };
  try {
    await write('package.json', await readFile(join(dc,'package.json')));
    for (const p of Object.keys(hashes)) await write(p, await readFile(join(dc,p)));
    await mkdir(join(temp,'scripts'),{recursive:true});
    await copyFile(join(root,zodScript),join(temp,zodScript));
    await mkdir(join(temp,'node_modules/zod'),{recursive:true});
    await writeFile(join(temp,'node_modules/zod/package.json'), JSON.stringify({version:'4.6.7'}));
    const files = Object.keys(hashes);
    const snapshots = async () => Promise.all(files.map(async p => digest(await readFile(join(fake,p)))));
    for (const [script, target, extra] of [[join(root,guardScript),'dist/utils/files/factory.js',{DESKTOP_COMMANDER_ROOT:fake}],[join(temp,zodScript),'dist/server.js',{}],[join(temp,zodScript),'dist/tools/local-command-review.js',{}]]) {
      const pristine = await readFile(join(fake,target));
      await write(target,Buffer.concat([pristine,Buffer.from('\n// synthetic changed input\n')]));
      const before = await snapshots();
      const r=spawnSync(process.execPath,[script],{env:{...process.env,HOME:temp,USERPROFILE:temp,DESKTOP_COMMANDER_DISABLE_TELEMETRY:'1',...extra},encoding:'utf8',timeout:5000});
      assert.equal(r.status,1);
      assert.match(r.stderr,/guard source differs|compatibility patch not applied/);
      assert.deepEqual(await snapshots(),before);
      await write(target,pristine);
    }
  } finally { await rm(temp,{recursive:true,force:true}); }
});

test('0.3.9 preserves remote request refusal and patched dependency identity', async () => {
  for (const base of [root, join(root,'worker')]) {
    const dc = await checked(base);
    const source = await readFile(join(dc,'dist/server.js'), 'utf8');
    assert.ok(source.includes("if (!localReviewEnabled() || request.params._meta?.remote) {\n            return { isError: true, content: [{ type: 'text', text: 'Local command review is unavailable. Nothing ran.' }] };"));
    assert.ok(source.includes('await handlers.handleStartProcess(args, !isRemoteCall)'));
    const forge = JSON.parse(await readFile(join(base,'node_modules/node-forge/package.json'),'utf8'));
    assert.equal(forge.version,'1.5.0');
    // Exact audited source hash above pins the remote refusal and dispatcher.
    // Do not simulate a vendor review approval or dispatch an approved command.
  }
});

test('ExcelJS streaming patch is exact/idempotent and rejects changed input', async () => {
  const script='scripts/apply-exceljs-stream-compat.mjs';
  for(const base of [root,join(root,'worker')]) {
    const installed=join(base,'node_modules/exceljs/lib/stream/xlsx/workbook-reader.js');
    assert.equal(digest(await readFile(installed)),'d17f080b21a2182a59dea7bc68ccf9d2f05bc8bf0766f493d489ec653927cdc5');
  }
  const temp=await mkdtemp(join(tmpdir(),'cc-excel-guard-regression-'));
  try {
    const reader=join(temp,'node_modules/exceljs/lib/stream/xlsx/workbook-reader.js');
    await mkdir(dirname(reader),{recursive:true});
    await mkdir(join(temp,'node_modules/unzipper'),{recursive:true});
    await mkdir(join(temp,'scripts'),{recursive:true});
    await copyFile(join(root,script),join(temp,script));
    await writeFile(join(temp,'node_modules/exceljs/package.json'),JSON.stringify({version:'4.4.0'}));
    await writeFile(join(temp,'node_modules/unzipper/package.json'),JSON.stringify({version:'0.12.5'}));
    const patched=await readFile(join(root,'node_modules/exceljs/lib/stream/xlsx/workbook-reader.js'));
    await writeFile(reader,patched);
    const run=()=>spawnSync(process.execPath,[join(temp,script)],{encoding:'utf8',timeout:5000});
    assert.equal(run().status,0);
    assert.deepEqual(await readFile(reader),patched);
    const bad=Buffer.concat([patched,Buffer.from('\n// unrelated fixture change')]);
    await writeFile(reader,bad);
    const refusal=run();assert.equal(refusal.status,1);assert.match(refusal.stderr,/compatibility patch not applied/);
    assert.deepEqual(await readFile(reader),bad);
  } finally {await rm(temp,{recursive:true,force:true});}
});
