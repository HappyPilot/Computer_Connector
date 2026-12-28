import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
process.env.DESKTOP_COMMANDER_DISABLE_TELEMETRY = '1';
const repo = fileURLToPath(new URL('../', import.meta.url));
for (const dir of ['', 'worker']) {
  test(`ExcelJS genuine XLSX read/write and unzipper streaming (${dir || 'root'})`, async () => {
    const dcRequire = createRequire(join(repo, dir, 'node_modules/@wonderwhy-er/desktop-commander/package.json'));
    const ExcelJS = dcRequire('exceljs');
    const xlsxRequire = createRequire(dcRequire.resolve('exceljs/package.json'));
    assert.equal(xlsxRequire('unzipper/package.json').version,'0.12.5');
    const tmp = await mkdtemp(join(tmpdir(),'cc039-xlsx-regression-'));
    try {
      const file = join(tmp,'synthetic.xlsx');
      const out = new ExcelJS.Workbook();
      const one=out.addWorksheet('Records'); one.addRow(['label','amount']);one.addRow(['alpha',42]);one.addRow(['beta',7.25]);
      const two=out.addWorksheet('Totals'); two.addRow(['total',49.25]);
      await out.xlsx.writeFile(file);
      const incoming=new ExcelJS.Workbook();await incoming.xlsx.readFile(file);
      assert.equal(incoming.getWorksheet('Records').getCell('B2').value,42);
      assert.equal(incoming.getWorksheet('Totals').getCell('B1').value,49.25);
      const stream= new ExcelJS.stream.xlsx.WorkbookReader(file,{worksheets:'emit',sharedStrings:'cache',styles:'cache',hyperlinks:'ignore',entries:'ignore'});
      const outRows={};
      for await (const sheet of stream) {
        outRows[sheet.name]=[];
        for await (const row of sheet) outRows[sheet.name].push(row.values.slice(1));
      }
      assert.deepEqual(outRows,{Records:[['label','amount'],['alpha',42],['beta',7.25]],Totals:[['total',49.25]]});
    } finally {await rm(tmp,{recursive:true,force:true});}
  });
}
