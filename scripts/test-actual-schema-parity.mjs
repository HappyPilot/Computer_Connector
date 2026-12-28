import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL,fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const reference=process.env.CC_PRISTINE_039_REFERENCE;
if(!reference) throw Error('Explicit pristine official 0.3.9 stage required');
async function extract(base, compat) {
 const dc=join(base,'node_modules/@wonderwhy-er/desktop-commander');
 const require=createRequire(join(dc,'package.json'));
 const z=require(compat?'zod/v3':'zod').z;
 const convert=require('zod-to-json-schema').zodToJsonSchema;
 const ordinary=await import(pathToFileURL(join(dc,'dist/tools/schemas.js')));
 const content=await readFile(join(dc,'dist/tools/local-command-review.js'),'utf8');
 const start=content.indexOf('const ReviewCommandArgsSchema =');
 const end=content.indexOf('// The panel asks for a code',start);
 assert.ok(start>=0&&end>start&&end-start<1000);
 const declarations=content.slice(start,end).replaceAll('export const','const');
 const {ReviewArgsSchema,ApproveArgsSchema}=new Function('z','StartProcessArgsSchema',declarations+'\nreturn {ReviewArgsSchema,ApproveArgsSchema};')(z,ordinary.StartProcessArgsSchema);
 const schemas={...Object.fromEntries(Object.entries(ordinary).filter(([k,v])=>k.endsWith('Schema')&&typeof v?.safeParse==='function')),ReviewArgsSchema,ApproveArgsSchema};
 assert.equal(Object.keys(schemas).length,31);
 const json=Object.fromEntries(Object.entries(schemas).map(([k,v])=>[k,convert(v)]));
 assert.ok(Object.values(json).every(v=>Object.keys(v).length>1));
 return {json,ReviewArgsSchema,ApproveArgsSchema};
}
const original=await extract(reference,false);
for(const dir of ['', 'worker']) test('actual pure schema equivalence '+(dir||'root'),async()=>{
 const next=await extract(join(root,dir),true);
 assert.deepEqual(next.json,original.json);
 const ok={arguments:{command:'example',timeout_ms:1000,shell:'bash'}};
 assert.equal(next.ReviewArgsSchema.safeParse(ok).success,true);
 for(const bad of [{arguments:{command:'example',timeout_ms:1000}},{arguments:{...ok.arguments,origin:'external'}},{...ok,extra:true}]) assert.equal(next.ReviewArgsSchema.safeParse(bad).success,false);
 assert.equal(next.ApproveArgsSchema.safeParse({approval:'x'.repeat(32)}).success,true);
 for(const bad of [{approval:'x'.repeat(31)},{approval:'x'.repeat(65)},{approval:'x'.repeat(32),extra:true}])assert.equal(next.ApproveArgsSchema.safeParse(bad).success,false);
});
