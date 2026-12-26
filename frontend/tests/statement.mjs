import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractStatement } from '../lib/statement.ts';
import { readCsv, report } from '../lib/books.ts';

// Tiny synthetic statement. Each column is positioned independently, as in bank exports.
export function pdf(pages) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>4+i*2+' 0 R').join(' ')+'] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for (const rows of pages) {
    const stream = rows.map((row,i)=>row.map((s,j)=>s ?
      'BT /F1 10 Tf '+[30,120,340,435,525][j]+' '+(740-18*i)+' Td ('+s+') Tj ET\n':'').join('')).join('');
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(objects.length+2)+' 0 R >>',
      '<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
  }
  let file='%PDF-1.4\n',xref='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n';
  objects.forEach((obj,i)=>{
    xref+=String(file.length).padStart(10,'0')+' 00000 n \n';
    file+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';
  });
  return new TextEncoder().encode(file+xref+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+file.length+'\n%%EOF\n');
}
const header=['Date','Description','Amount','Balance'];
export const sample = () => pdf([
  [['12/01/2025 - 01/02/2026'],header,['12/30','Sales, Inc.','$1,050.25','2,050.25']],
  [header,['01/01','Rent','-75.25','1,975.00']]
]);
const rows = (csv, accountType='BANK')=>readCsv({csv,accountType,signMode:'AUTO'});
const csv=await extractStatement(sample());
assert.deepEqual(rows(csv).map(r=>[r.posted,r.vendor,r.cents]),[
  ['2025-12-30','Sales, Inc.',105025],['2026-01-01','Rent',-7525]]);
assert.equal(report({},rows(csv),'2026-01').metrics.netProfit,-75.25);
assert.equal(csv,await extractStatement(sample()));
const split=[['Date','Description','Debit','Credit','Balance'],['01/01/26','Rent','53.30','','500.00'],['01/02/26','Sales','','950.99','1,450.99']];
assert.deepEqual(rows(await extractStatement(pdf([split]))).map(r=>r.cents),[-5330,95099]);
const single=['Date','Description','Amount'];
const card=[single,['2026-01-01','Coffee','42.00'],['2026-01-02','Refund','6.00 CR']];
assert.deepEqual(rows(await extractStatement(pdf([card])),'CREDIT_CARD').map(r=>r.cents),[-4200,600]);
for(const bad of [new Uint8Array(),new Uint8Array(5000001),pdf([[]]),pdf(Array(41).fill(card)),
  pdf([[header,['12/12','Rent','50.00','500.00']]]),pdf([[header,['01/03/2025','Missing amount','500.00']]]),
  pdf([[...card,['01/05/26','Bad','1.00','5.00']]]),pdf([[single,['01/03/2025','No amount']]]),
  pdf([card,[]])]) await assert.rejects(extractStatement(bad));
const mirror=new URL('../../mobile/src/lib/statement.ts',import.meta.url);
if (await import('node:fs').then(fs=>fs.existsSync(mirror)))
  assert.equal(readFileSync(mirror,'utf8'),readFileSync(new URL('../lib/statement.ts',import.meta.url),'utf8'));
console.log('PDF statement tests passed');
