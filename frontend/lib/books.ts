import { parse } from "csv-parse/browser/esm/sync";
import type { DashboardData } from "./types";

export type Entry = {
  posted: string; vendor: string; description: string; cents: number;
  category: string; confidence: "high" | "medium" | "low";
};
export type Row = Entry & { id: string };
export type Upload = {
  csv: string; accountType: "BANK" | "CREDIT_CARD";
  signMode: "AUTO" | "MONEY_IN_POSITIVE" | "MONEY_OUT_POSITIVE";
};

export const groups = {
  Income: ["Revenue", "Product sales", "Service income", "Other income"],
  "Direct costs": ["Direct costs", "Materials & supplies", "Subcontractors"],
  "Operating expenses": [
    "Payroll & benefits", "Rent", "Utilities", "Software & subscriptions",
    "Marketing & advertising", "Office supplies", "Shipping & logistics",
    "Professional services", "Insurance", "Travel & transport",
    "Repairs & maintenance", "Bank & processing fees", "Interest expense",
    "Taxes & licenses", "Other expenses"
  ],
  "Excluded from P&L": ["Transfers & card payments", "Owner contributions & draws", "Loan principal", "Other non-P&L"]
} as const;

type Category = (typeof groups)[keyof typeof groups][number];
const categories: Category[] = Object.values(groups).flat();
// Preserve the original stored labels and amounts for older statements.
const legacy = new Map<string, Category>([
  ["Food & beverage", "Direct costs"], ["Labor", "Payroll & benefits"],
  ["Delivery fees", "Shipping & logistics"], ["Other operating", "Other expenses"]
]);
const rules: [RegExp, Category][] = [
  [/\b(card payment|credit card payment|internal transfer|transfer between accounts)\b/i, "Transfers & card payments"],
  [/\b(owner draw|owner contribution)\b/i, "Owner contributions & draws"],
  [/\b(payroll|wages|salaries)\b/i, "Payroll & benefits"],
  [/\b(merchant fee|processing fee|bank fee)s?\b/i, "Bank & processing fees"],
  [/\b(rent|lease payment)\b/i, "Rent"],
  [/\b(utility|utilities|electricity|water bill|internet bill)\b/i, "Utilities"],
  [/\b(software|subscription|cloud hosting)\b/i, "Software & subscriptions"],
  [/\b(advertising|marketing|google ads|meta ads)\b/i, "Marketing & advertising"],
  [/\b(shipping|postage|freight|courier)\b/i, "Shipping & logistics"],
  [/\b(insurance|premium payment)\b/i, "Insurance"],
  [/\b(office supplies|stationery)\b/i, "Office supplies"],
  [/\b(materials|inventory|wholesale supplies)\b/i, "Materials & supplies"],
  [/\b(direct costs?|cost of goods sold|cogs)\b/i, "Direct costs"],
  [/\b(subcontractor|subcontractors)\b/i, "Subcontractors"],
  [/\b(service income|consulting income|client payment)\b/i, "Service income"],
  [/\b(product sales|retail sales)\b/i, "Product sales"],
  [/\b(sales|revenue|pos payout)\b/i, "Revenue"]
];

function classify(label: string, text: string, cents: number, account: Upload["accountType"]): Pick<Entry, "category" | "confidence"> {
  const explicit = categories.find(c => c.toLowerCase() === label.toLowerCase()) ?? legacy.get(label);
  if (explicit) return {category: explicit, confidence: "high"};
  const match = rules.find(([pattern]) => pattern.test(text));
  if (match) return {category: match[1], confidence: "medium"};
  return {category: cents > 0 && account === "BANK" ? "Revenue" : "Other expenses", confidence: "low"};
}

function money(value: string) {
  const raw = value.replace(/^\((.*)\)$/, "-$1").replace(/^([+-]?)\$/, "$1");
  if (!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw)) throw Error("Invalid amount");
  const cents = Math.round(Number(raw.replaceAll(",", "")) * 100);
  if (Math.abs(cents) > 1e11) throw Error("Amount too large");
  return cents;
}

function date(value: string) {
  const parts = value.split(/[/-]/);
  if (!/^(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/](?:\d{2}|\d{4}))$/.test(value)) throw Error("Invalid date");
  const [y,m,d] = parts[0].length === 4 ? parts : [parts[2],parts[0],parts[1]];
  const result = [y.length === 2 ? "20"+y : y,m.padStart(2,"0"),d.padStart(2,"0")].join("-");
  if (!Number.isFinite(Date.parse(result)) || new Date(result).toISOString().slice(0,10) !== result) throw Error("Invalid date");
  return result;
}

export function readCsv({ csv, accountType, signMode }: Upload): Entry[] {
  if (csv.length > 5_000_000 || new TextEncoder().encode(csv).length > 5_000_000 || csv.includes("\0"))
    throw Error("Use a valid text CSV up to 5 MB.");
  const rows: Record<string,string>[] = parse(csv, {
    to: 2001, max_record_size: 65536,
    bom:true, trim:true, skip_empty_lines:true,
    columns: (cols:string[]) => {
      if (cols.length > 100) throw Error("Use at most 100 columns.");
      const headers = cols.map(s => s.trim().toLowerCase().replace(/\W+/g,"_"));
      const named = headers.filter(Boolean);
      if (new Set(named).size !== named.length) throw Error("Duplicate CSV column names. Use one column per field.");
      return headers;
    }
  });
  if (!rows.length || rows.length > 2000) throw Error("Use 1–2,000 rows per file");
  return rows.map(row => {
    const field = (names:string) => names.split(" ").map(k=>row[k]?.trim()).find(Boolean) || "";
    const posted = date(field("date posted_date transaction_date post_date"));
    const description = field("description memo name details transaction");
    const vendor = field("vendor merchant payee customer client counterparty name") || description;
    const debit = money(field("debit withdrawal withdrawals charge charges purchase purchases") || "0");
    const credit = money(field("credit deposit deposits payment payments refund refunds") || "0");
    if (!vendor || vendor.length > 300 || description.length > 1000 || (debit && credit)) throw Error("Ambiguous transaction");
    const invert = signMode === "MONEY_OUT_POSITIVE" || (signMode === "AUTO" && accountType === "CREDIT_CARD");
    const cents = debit ? -Math.abs(debit) : credit ? Math.abs(credit) :
      money(field("amount signed_amount transaction_amount net value")) * (invert ? -1 : 1);
    return { posted, vendor, description, cents,
      ...classify(field("category"), vendor+" "+description, cents, accountType) };
  });
}

export function report(business:{owner_id:string;name:string;kind:string}, rows:Row[], month:string): DashboardData {
  const [year,number] = month.split("-").map(Number);
  const previous = new Date(Date.UTC(year,number-2,1)).toISOString().slice(0,7);
  const period = (key:string) => rows.filter(r=>r.posted.startsWith(key)).map(r=>({
    ...r, cents:Number(r.cents), category:legacy.get(r.category) ?? r.category
  }));
  const current = period(month);
  const prior = period(previous);
  const sum = (list:Row[]) => list.reduce((n,r)=>n+r.cents,0);
  const inGroup = (labels:readonly string[]) => (r:Row)=>labels.includes(r.category);
  const income = inGroup(groups.Income);
  const direct = inGroup(groups["Direct costs"]);
  const operating = inGroup(groups["Operating expenses"]);
  const excluded = inGroup(groups["Excluded from P&L"]);
  const summarize = (list: Row[]) => {
    const revenue = sum(list.filter(income));
    const costs = 0 - sum(list.filter(direct));
    const overhead = 0 - sum(list.filter(operating));
    return {revenue, costs, overhead, profit:revenue-costs-overhead};
  };
  const {revenue,costs,overhead,profit} = summarize(current);
  const before = summarize(prior);
  const change = (n:number,p:number) => p ? 100*(n-p)/Math.abs(p) : null;
  const percent = (n:number) => revenue ? 100*n/revenue : null;
  const spend = (list:Row[]) => list.filter(r=>direct(r)||operating(r));
  const expenses = spend(current), oldExpenses = spend(prior);
  const vendors = Array.from(new Set(expenses.map(r=>r.vendor)));
  const topVendors = vendors.map(name=>{
    const matches = (r:Row)=>r.vendor===name;
    const entries = expenses.filter(matches), amount = -sum(entries);
    return {name, category:entries[0].category, amount:amount/100, changePercent:change(amount,-sum(oldExpenses.filter(matches)))};
  }).filter(v=>v.amount>0).sort((a,b)=>b.amount-a.amount).slice(0,5);
  const lines:DashboardData["pnlLines"] = [];
  for (const label of categories) {
    if (groups["Excluded from P&L"].some(c=>c===label)) continue;
    const matches = (r:Row)=>r.category===label;
    const entries = current.filter(matches), old = prior.filter(matches);
    if (!entries.length && !old.length) continue;
    const kind = groups.Income.some(c=>c===label) ? "revenue" : groups["Direct costs"].some(c=>c===label) ? "cogs" : "expense";
    const sign = kind === "revenue" ? 1 : -1;
    lines.push({label,kind,amount:sum(entries)/100,changePercent:change(sign*sum(entries),sign*sum(old))});
  }
  return {
    business:{id:business.owner_id,name:business.name,type:business.kind,month},
    excludedCount:current.filter(excluded).length,
    metrics:{revenue:revenue/100, expenses:(costs+overhead)/100, netProfit:profit/100, profitMargin:percent(profit),
      directCosts:costs/100, grossProfit:(revenue-costs)/100, operatingExpenses:overhead/100,
      revenueChangePercent:change(revenue,before.revenue),profitChangePercent:change(profit,before.profit)},
    transactions:current.map(r=>({id:r.id,date:r.posted,vendor:r.vendor,description:r.description,
      amount:r.cents/100,category:r.category,confidence:r.confidence,direction:r.cents>=0?"credit":"debit"})),
    pnlLines:lines,
    moneyFlow:[costs,overhead,profit].map((amount,i)=>({
      label:["Direct costs","Operating expenses","Net profit"][i],amount:amount/100,
      percentOfRevenue:percent(amount),tone:["direct","operating","profit"][i]})),
    topVendors,
    insights:current.length ? [
      {title:"Net result",detail:"Net profit was $"+(profit/100).toFixed(2)+" for "+month+".",severity:profit>=0?"good":"alert"},
      {title:"Review categories",detail:current.filter(r=>r.confidence!=="high").length+" transactions need review.",severity:"warning"}
    ] : [{title:"Start with a statement",detail:"Upload a bank or credit card CSV or PDF under Transactions.",severity:"warning"}],
    questions:["What was my net profit?","What was my gross profit?","How much did I spend on operating expenses?"]
  };
}
