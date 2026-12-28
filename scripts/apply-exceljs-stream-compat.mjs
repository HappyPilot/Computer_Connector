import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const packageRoot = process.argv.includes('--worker')
  ? new URL('../worker/node_modules/', import.meta.url)
  : new URL('../node_modules/', import.meta.url);
const excel = JSON.parse(await readFile(new URL('exceljs/package.json',packageRoot),'utf8'));
const unzip = JSON.parse(await readFile(new URL('unzipper/package.json',packageRoot),'utf8'));
if (excel.version !== '4.4.0' || unzip.version !== '0.12.5') throw new Error('Review ExcelJS/unzipper compatibility before updating');
const target = new URL('exceljs/lib/stream/xlsx/workbook-reader.js',packageRoot);
const source = await readFile(target,'utf8');
const digest = value => createHash('sha256').update(value).digest('hex');
const original = 'f7625f314ff39396989c91880b8565d22b448e7760fc9e5f61bc661b5c234077';
const expected = 'd17f080b21a2182a59dea7bc68ccf9d2f05bc8bf0766f493d489ec653927cdc5';
if (digest(source) === expected) {
  console.log('ExcelJS streaming compatibility already applied.');
} else {
  if (digest(source) !== original) throw new Error('Unexpected ExcelJS reader source; compatibility patch not applied');
  const edits = [
    ['for await (const entry of iterateStream(zip)) {','for await (const entry of zip) {'],
    ['if (this.sharedStrings && this.workbookRels) {','if (this.sharedStrings && this.workbookRels && this.model) {']
  ];
  let output=source;
  for (const [before,after] of edits) {
    if (output.split(before).length !== 2) throw new Error('Unexpected ExcelJS reader anchor');
    output=output.replace(before,after);
  }
  if (digest(output) !== expected) throw new Error('Unexpected ExcelJS reader output');
  await writeFile(target,output);
  console.log('ExcelJS streaming compatibility applied.');
}
