import { getDocument } from "unpdf/pdfjs";

type Cell = { x: number; y: number; text: string };
type Line = Cell[];
const fullDate = /^(?:\d{4}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2}[/-]\d{1,2}(?:[/-](?:\d{4}|\d{2}))?)(?=\s|$)/;
const dollars = /(?:^|\s)(\(?[+-]?\$?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}\)?)(?:\s*(CR|DR))?$/i;
const text = (line: Line) => line.map(cell => cell.text).join(" ");
function fail(): never { throw Error("Unsupported statement"); }

// Only infer a missing year from a printed numeric statement period.
function resolveDate(date: string, period?: RegExpMatchArray) {
  if (date.split(/[/-]/).length === 3) return date;
  if (!period) fail();
  const [, m, d, year, endMonth, endDay, endYear] = period.map(Number);
  const start = Date.UTC(year, m-1, d), end = Date.UTC(endYear, endMonth-1, endDay);
  const [month, day] = date.split(/[/-]/).map(Number);
  const candidates = [...new Set([year, endYear])].filter(y => {
    const t = Date.UTC(y, month-1, day);
    return t >= start && t <= end;
  });
  if (candidates.length !== 1) fail();
  return date + "/" + candidates[0];
}

export function statementCsv(pages: Line[][]) {
  const period = pages.flat().map(text).join("\n").match(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\s*(?:-|–|—|to|through)\s*(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/i) ?? undefined;
  const rows = ["Date,Description,Amount,Debit,Credit"];
  for (const lines of pages) {
    let header: { balance: boolean; debit?: number; credit?: number } | undefined;
    if (!lines.length) fail();
    for (const line of lines) {
      const value = text(line);
      if (/\bdate\b/i.test(value) && /\b(description|details|merchant|transactions?|activity|memo|payee)\b/i.test(value) && !fullDate.test(value)) {
        const debit = line.find(c => /^(debits?|withdrawals?|charges?)$/i.test(c.text))?.x;
        const credit = line.find(c => /^(credits?|deposits?|payments?)$/i.test(c.text))?.x;
        if (debit !== undefined && credit !== undefined && Math.abs(debit-credit) >= 35)
          header = { debit, credit, balance: /\bbalance\b/i.test(value) };
        else if (/\bamount\b/i.test(value) && !/\b(debits?|credits?|withdrawals?|deposits?)\b/i.test(value))
          header = { balance: /\bbalance\b/i.test(value) };
        else header = undefined;
        continue;
      }
      const first = value.match(fullDate)?.[0];
      if (!first) {
        if (header && /^(?:\d{1,2}[\/-]|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d)/i.test(value) && dollars.test(value)) fail();
        continue;
      }
      if (/^\S+\s+(?:opening|beginning|ending|closing|previous) balance\b/i.test(value)) continue;
      if (period && value.includes(period[0]) && !dollars.test(value)) continue;
      if (!header) {
        if (dollars.test(value)) fail();
        continue;
      }
      let body = value.slice(first.length).trim();
      const posted = body.match(fullDate)?.[0];
      if (posted) body = body.slice(posted.length).trim();
      if (header.balance) {
        const balance = body.match(dollars);
        if (!balance) fail();
        body = body.slice(0, balance.index).trim();
      }
      const amount = body.match(dollars);
      if (!amount) fail();
      const description = body.slice(0, amount.index).trim();
      if (!description || /(?:^|\s)[+($-]?[\d,]+\.\d{2}\)?(?:\s|$)/.test(description) || dollars.test(description) || /[\u0000-\u001f\ufffd]/.test(description)) fail();
      let raw = amount[1];
      let side = amount[2]?.toUpperCase();
      if (header.debit !== undefined && header.credit !== undefined) {
        const cell = line[line.length - (header.balance ? 2 : 1)];
        if (!cell || cell.text !== raw || side) fail();
        const a = Math.abs(cell.x-header.debit), b = Math.abs(cell.x-header.credit);
        if (Math.min(a,b)>45 || Math.abs(a-b)<15) fail();
        side = a < b ? "DR" : "CR";
      }
      if (side && !/^\$?[\d,]+\.\d{2}$/.test(raw)) fail();
      raw = raw.replace(/[$,]/g,"");
      rows.push([resolveDate(posted || first, period), '"'+description.replaceAll('"','""')+'"',
        side ? "" : raw, side === "DR" ? raw : "", side === "CR" ? raw : ""].join(","));
      if (rows.length > 2001) fail();
    }
  }
  if (rows.length === 1) fail();
  return rows.join("\n");
}

export async function extractStatement(bytes: Uint8Array) {
  if (bytes.length > 5_000_000 || String.fromCharCode(...bytes.slice(0,5)) !== "%PDF-") fail();
  const task = getDocument({data: bytes, disableFontFace: true, useWorkerFetch: false,
    useWasm: false, stopAtErrors: true, verbosity: 0});
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 40) fail();
    const pages: Line[][] = [];
    let remaining = 500000;
    for (let i=1; i<=pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const cells: Cell[] = [];
      for (const item of content.items) {
        if (!("str" in item)) continue;
        remaining -= item.str.length + 1;
        if (remaining < 0) fail();
        const value = item.str.replace(/\s+/g," ").replaceAll("−","-").trim();
        if (value) cells.push({x:item.transform[4], y:item.transform[5], text:value});
      }
      const lines: Line[] = [];
      for (const cell of cells.sort((a,b)=>b.y-a.y)) {
        const last = lines.at(-1);
        if (last && Math.abs(last[0].y-cell.y)<2.5) last.push(cell);
        else lines.push([cell]);
      }
      pages.push(lines.map(line=>line.sort((a,b)=>a.x-b.x)));
      page.cleanup();
    }
    return statementCsv(pages);
  } finally {
    await task.destroy();
  }
}
