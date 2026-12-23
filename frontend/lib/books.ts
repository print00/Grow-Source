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

const categories = ["Revenue","Food & beverage","Labor","Rent","Delivery fees","Utilities","Other operating"];
const rules = [/toast pos/i,/sysco|restaurant depot/i,/toast payroll/i,/main street properties/i,/doordash|uber eats/i,/utility/i];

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
  const rows: Record<string,string>[] = parse(csv, {
    bom:true, trim:true, skip_empty_lines:true,
    columns: (cols:string[]) => {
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
    const vendor = field("vendor merchant payee name") || description;
    const debit = money(field("debit withdrawal withdrawals charge charges purchase purchases") || "0");
    const credit = money(field("credit deposit deposits payment payments refund refunds") || "0");
    if (!vendor || (debit && credit)) throw Error("Ambiguous transaction");
    const invert = signMode === "MONEY_OUT_POSITIVE" || (signMode === "AUTO" && accountType === "CREDIT_CARD");
    const cents = debit ? -Math.abs(debit) : credit ? Math.abs(credit) :
      money(field("amount signed_amount transaction_amount net value")) * (invert ? -1 : 1);
    const index = rules.findIndex(rule => rule.test(vendor));
    return { posted, vendor, description, cents,
      category: categories[index] ?? (cents > 0 && accountType === "BANK" ? "Revenue" : "Other operating"),
      confidence: index < 0 ? "low" : index === 4 ? "medium" : "high" };
  });
}

export function report(restaurant:{owner_id:string;name:string;kind:string}, rows:Row[], month:string): DashboardData {
  const [year,number] = month.split("-").map(Number);
  const previous = new Date(Date.UTC(year,number-2,1)).toISOString().slice(0,7);
  const current = rows.filter(r=>r.posted.startsWith(month));
  const prior = rows.filter(r=>r.posted.startsWith(previous));
  const sum = (list:Row[],category?:string) => list.reduce((n,r)=>n+(!category || r.category===category ? Number(r.cents) : 0),0);
  const revenue = sum(current,"Revenue"), profit = sum(current);
  const food = -sum(current,"Food & beverage"), labor = -sum(current,"Labor");
  const change = (n:number,p:number) => p ? 100*(n-p)/Math.abs(p) : null;
  const percent = (n:number) => revenue ? 100*n/revenue : null;
  const vendors = Array.from(new Set(current.filter(r=>r.category !== "Revenue").map(r=>r.vendor)));
  const topVendors = vendors.map(name=>{
    const matches = (r:Row)=>r.vendor===name && r.category!=="Revenue";
    const entries = current.filter(matches), amount = -sum(entries);
    return {name, category:entries[0].category, amount:amount/100, changePercent:change(amount,-sum(prior.filter(matches)))};
  }).sort((a,b)=>b.amount-a.amount).slice(0,5);
  return {
    restaurant:{id:restaurant.owner_id,name:restaurant.name,type:restaurant.kind,month},
    metrics:{revenue:revenue/100, expenses:(revenue-profit)/100, netProfit:profit/100, profitMargin:percent(profit),
      foodCost:food/100, foodCostPercent:percent(food), laborCost:labor/100,laborCostPercent:percent(labor),
      primeCost:(food+labor)/100,primeCostPercent:percent(food+labor),
      averageDailySales:revenue/100/new Date(Date.UTC(year,number,0)).getUTCDate(),
      revenueChangePercent:change(revenue,sum(prior,"Revenue")),profitChangePercent:change(profit,sum(prior))},
    transactions:current.map(r=>({id:r.id,date:r.posted,vendor:r.vendor,description:r.description,
      amount:r.cents/100,category:r.category,confidence:r.confidence,direction:r.cents>=0?"credit":"debit"})),
    pnlLines:categories.map((label,i)=>({label,amount:sum(current,label)/100,kind:i===0?"revenue":i===1?"cogs":"expense",
      changePercent:change(sum(current,label)*(i===0?1:-1),sum(prior,label)*(i===0?1:-1))})),
    moneyFlow:[food,labor,revenue-profit-food-labor,profit].map((amount,i)=>({
      label:["Food & beverage","Labor","Other expenses","Net profit"][i],amount:amount/100,
      percentOfRevenue:percent(amount),tone:["food","labor","other","profit"][i]})),
    topVendors,
    insights:current.length ? [
      {title:"Net result",detail:"Net profit was $"+(profit/100).toFixed(2)+" for "+month+".",severity:profit>=0?"good":"alert"},
      {title:"Review categories",detail:current.filter(r=>r.confidence!=="high").length+" transactions need review.",severity:"warning"}
    ] : [{title:"Start with a statement",detail:"Upload a bank or credit card CSV under Transactions.",severity:"warning"}],
    questions:["What was my net profit?","How much did I spend on labor?","What did food cost?"]
  };
}
