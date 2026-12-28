import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const root=fileURLToPath(new URL('../',import.meta.url));
for(const dir of ['', 'worker']) test('native streaming ordering and malformed control '+(dir||'root'), async()=>{
 const dcReq=createRequire(join(root,dir,'node_modules/@wonderwhy-er/desktop-commander/package.json'));
 const ExcelJS=dcReq('exceljs');
 const req=createRequire(dcReq.resolve('exceljs/package.json'));
 const JSZip=req('jszip');
 const temp=await mkdtemp(join(tmpdir(),'cc-excel-order-'));
 try{
  const book=new ExcelJS.Workbook();const a=book.addWorksheet('Records');a.addRow(['label','amount']);a.addRow(['alpha',42]);a.addRow(['beta',7.25]);book.addWorksheet('Totals').addRow(['total',49.25]);
  const original=join(temp,'original.xlsx');await book.xlsx.writeFile(original);
  const zip=await JSZip.loadAsync(await readFile(original));const entries=Object.values(zip.files).filter(e=>!e.dir);
  const wb=entries.filter(e=>e.name==='xl/workbook.xml');assert.equal(wb.length,1);
  const others=entries.filter(e=>e!==wb[0]);
  const files=[];
  for(const [name,order] of [['last',[...others,wb[0]]],['first',[wb[0],...others]],['middle',[...others.slice(0,5),wb[0],...others.slice(5)]],['missing',others]]){
   const z=new JSZip();for(const e of order) z.file(e.name,await e.async('nodebuffer'),{createFolders:false});
   const file=join(temp,name+'.xlsx'); await writeFile(file,await z.generateAsync({type:'nodebuffer'}));files.push([name,file]);
  }
  const expected={Records:[['label','amount'],['alpha',42],['beta',7.25]],Totals:[['total',49.25]]};
  const out=async(file)=>{
   const reader=new ExcelJS.stream.xlsx.WorkbookReader(file,{worksheets:'emit',sharedStrings:'cache',styles:'cache',hyperlinks:'ignore',entries:'ignore'});
   const result={};for await(const sheet of reader){result[sheet.name]=[];for await(const row of sheet)result[sheet.name].push(row.values.slice(1));}return result;
  };
  for(let i=0;i<20;i++){let [name,file]=files[i%3];assert.deepEqual(await out(file),expected,name+' seed '+i);}
  await assert.rejects(out(files[3][1]));
 }finally{await rm(temp,{recursive:true,force:true});}
});