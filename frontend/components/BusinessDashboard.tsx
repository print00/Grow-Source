"use client";

import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Bot,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  Gauge,
  HelpCircle,
  Home,
  LogOut,
  Search,
  Upload
} from "lucide-react";
import { useMemo, useState } from "react";
import { readPdf } from "../lib/readPdf";
import { groups, readCsv, type Entry, type Upload as LedgerUpload } from "../lib/books";
import type { DashboardData } from "../lib/types";

type TabId = "dashboard" | "transactions" | "pnl" | "insights" | "ask";

const tabs: Array<{ id: TabId; label: string; icon: React.ComponentType<{ size?: number }> }> = [
  { id: "dashboard", label: "Dashboard", icon: Home },
  { id: "transactions", label: "Transactions", icon: ClipboardList },
  { id: "pnl", label: "P&L", icon: FileSpreadsheet },
  { id: "insights", label: "Insights", icon: Gauge },
  { id: "ask", label: "Ask", icon: Bot }
];

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const compactMoney = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1
});

function percentage(value: number | null) {
  return value === null ? "N/A" : value.toFixed(1) + "%";
}

function formatChange(value: number | null) {
  if (value === null) return "No baseline";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}%`;
}

function MetricCard({
  label,
  value,
  detail,
  trend,
  strong
}: {
  label: string;
  value: string;
  detail: string;
  trend?: number | null;
  strong?: boolean;
}) {
  return (
    <section className={strong ? "metric metricStrong" : "metric"}>
      <div className="metricLabel">{label}</div>
      <div className="metricValue">{value}</div>
      <div className="metricFoot">
        <span>{detail}</span>
        {trend != null ? (
          <span className={trend >= 0 ? "trendUp" : "trendDown"}>
            {trend >= 0 ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />}
            {formatChange(trend)}
          </span>
        ) : null}
      </div>
    </section>
  );
}

function OwnerFlow() {
  const steps = ["Business", "Statement", "Categorize", "Review", "P&L ready"];

  return (
    <div className="ownerFlow" aria-label="Reporting workflow">
      {steps.map((step, index) => (
        <div className="flowStep" key={step}>
          <span>{index + 1}</span>
          <p>{step}</p>
        </div>
      ))}
    </div>
  );
}

function Dashboard({ data }: { data: DashboardData }) {
  const maxFlow = Math.max(1,...data.moneyFlow.map((item) => item.amount));

  return (
    <div className="screen">
      <div className="heroBand">
        <div>
          <p className="eyebrow">{data.business.name} · {data.business.month}</p>
          <h1>Business overview</h1>
          <p className="heroCopy">
            Income was {money.format(data.metrics.revenue)} and expenses were {money.format(data.metrics.expenses)} this month.
          </p>
        </div>
        <div className="profitBadge">
          <span>Net profit</span>
          <strong>{money.format(data.metrics.netProfit)}</strong>
          <small>{percentage(data.metrics.profitMargin)} margin</small>
        </div>
      </div>

      <OwnerFlow />

      <div className="metricGrid">
        <MetricCard
          label="Total income"
          value={money.format(data.metrics.revenue)}
          detail="All income categories"
          trend={data.metrics.revenueChangePercent}
          strong
        />
        <MetricCard label="Direct costs" value={money.format(data.metrics.directCosts)}
          detail="Costs of goods and services" />
        <MetricCard label="Gross profit" value={money.format(data.metrics.grossProfit)}
          detail="Income less direct costs" />
        <MetricCard label="Operating expenses" value={money.format(data.metrics.operatingExpenses)}
          detail="Costs of running the business" />
      </div>

      <div className="twoColumn">
        <section className="panel">
          <div className="panelHeader">
            <div>
              <p className="eyebrow">Share of income</p>
              <h2>Money flow</h2>
            </div>
            <Banknote size={22} />
          </div>
          <div className="flowBars">
            {data.moneyFlow.map((item) => (
              <div className="barRow" key={item.label}>
                <div className="barLabel">
                  <span>{item.label}</span>
                  <strong>{percentage(item.percentOfRevenue)}</strong>
                </div>
                <div className="barTrack">
                  <span
                    className={`barFill ${item.tone}`}
                    style={{ width: `${Math.max(0, (item.amount / maxFlow) * 100)}%` }}
                  />
                </div>
                <small>{compactMoney.format(item.amount)}</small>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panelHeader">
            <div>
              <p className="eyebrow">Watch first</p>
              <h2>Top vendors</h2>
            </div>
            <BarChart3 size={22} />
          </div>
          <div className="vendorList">
            {data.topVendors.map((vendor) => (
              <div className="vendorRow" key={vendor.name}>
                <div>
                  <strong>{vendor.name}</strong>
                  <span>{vendor.category}</span>
                </div>
                <div>
                  <strong>{money.format(vendor.amount)}</strong>
                  <span className={vendor.changePercent !== null && vendor.changePercent > 15 ? "watch" : ""}>
                    {formatChange(vendor.changePercent)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

type SaveCategory = (id:string, category:string)=>Promise<void>;

function Transactions({
  onCategory,
  data,
  onImportCsv
}: {
  data: DashboardData;
  onCategory: SaveCategory;
  onImportCsv: (input: {
    accountType: "BANK" | "CREDIT_CARD";
    signMode: "AUTO" | "MONEY_IN_POSITIVE" | "MONEY_OUT_POSITIVE";
    csv: string;
  }) => Promise<void>;
}) {
  const [selected, setSelected] = useState("all");
  const [accountType, setAccountType] = useState<"BANK" | "CREDIT_CARD">("BANK");
  const [signMode, setSignMode] = useState<"AUTO" | "MONEY_IN_POSITIVE" | "MONEY_OUT_POSITIVE">("AUTO");
  const [preview, setPreview] = useState<{input: LedgerUpload; rows: Entry[]} | null>(null);
  const [importStatus, setImportStatus] = useState("");
  const [importFailed, setImportFailed] = useState(false);
  const [importing, setImporting] = useState(false);
  const questionable = data.transactions.filter((transaction) => transaction.confidence !== "high");
  const filtered = selected === "review" ? questionable : data.transactions;

  async function confirmPdf() {
    if (!preview || importing) return;
    setImporting(true);
    setImportFailed(false);
    try {
      await onImportCsv(preview.input);
      setImportStatus("Statement imported. Review the categories below.");
      setPreview(null);
    } catch (error) {
      setImportFailed(true);
      setImportStatus(error instanceof Error ? error.message : "Could not save.");
    } finally {
      setImporting(false);
    }
  }

  async function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setImportFailed(false);
    setImporting(true);
    setImportStatus("");
    setPreview(null);
    try {
      if (!/\.(csv|pdf)$/i.test(file.name) || !file.size || file.size > 5_000_000)
        throw Error("Choose a non-empty CSV or PDF up to 5 MB.");
      if (/\.pdf$/i.test(file.name)) {
        try {
          const input = {accountType, signMode, csv: await readPdf(file)};
          setPreview({input, rows: readCsv(input)});
        } catch {
          throw Error("Could not read this PDF reliably. Try an unlocked text statement with a transaction table or use CSV.");
        }
        return;
      }
      await onImportCsv({
        accountType,
        signMode,
        csv: await file.text()
      });
      setImportStatus("CSV imported and normalized. Review any low-confidence categories below.");
    } catch (error) {
      setImportFailed(true);
      setImportStatus(error instanceof Error ? error.message : "Check the CSV columns.");
    } finally {
      setImporting(false);
      event.target.value = "";
    }
  }

  return (
    <div className="screen">
      <div className="sectionTitle">
        <div>
          <p className="eyebrow">Statement imports</p>
          <h1>Transactions</h1>
        </div>
        <label className="primaryButton uploadButton">
          <Upload size={18} />
          {importing ? "Importing..." : "Upload CSV or PDF"}
          <input accept=".csv,text/csv,.pdf,application/pdf" type="file" onChange={handleFileSelected} disabled={importing} />
        </label>
      </div>

      <section className="importPanel">
        <div>
          <span>Card or account type</span>
          <select
            value={accountType} disabled={importing || !!preview}
            onChange={(event) => setAccountType(event.target.value as "BANK" | "CREDIT_CARD")}
            aria-label="CSV account type"
          >
            <option value="BANK">Bank / debit card</option>
            <option value="CREDIT_CARD">Credit card</option>
          </select>
        </div>
        <div>
          <span>Amount signs</span>
          <select
            value={signMode} disabled={importing || !!preview}
            onChange={(event) =>
              setSignMode(event.target.value as "AUTO" | "MONEY_IN_POSITIVE" | "MONEY_OUT_POSITIVE")
            }
            aria-label="CSV sign format"
          >
            <option value="AUTO">Auto: bank + is in, credit card + is out</option>
            <option value="MONEY_IN_POSITIVE">Positive means money in</option>
            <option value="MONEY_OUT_POSITIVE">Positive means money out</option>
          </select>
        </div>
        <p>
          Choose a CSV or text PDF up to 5 MB. PDFs are read locally, up to 40 pages. Use Date, Description and either Amount or Debit/Credit. An optional Category column can match the list below. Review suggestions and exclude transfers to avoid counting them twice.
        </p>
      </section>

      {preview && <section className="importStatus statementPreview" aria-label="Review statement">
        <h2>Review {preview.rows.length} transactions</h2>
        <strong>In {money.format(preview.rows.reduce((n,r)=>n+Math.max(0,r.cents),0)/100)} · Out {money.format(preview.rows.reduce((n,r)=>n-Math.min(0,r.cents),0)/100)}</strong>
        <p>Compare dates, signs and totals with your statement. Cancel if anything is missing. Confirming saves these rows to your workspace.</p>
        <div style={{maxHeight: 320, overflow: "auto"}}>
          <table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Amount</th></tr></thead>
            <tbody>{preview.rows.map((r,i)=><tr key={i}><td>{r.posted}</td><td>{r.vendor}</td><td>{r.category}</td><td>{money.format(r.cents/100)}</td></tr>)}</tbody>
          </table>
        </div>
        <button type="button" className="primaryButton" disabled={importing} onClick={confirmPdf}>Confirm import</button>
        <button type="button" className="cancelStatement" disabled={importing} onClick={()=>setPreview(null)}>Cancel</button>
      </section>}
      {importStatus ? <div className="importStatus" role={importFailed ? "alert" : "status"}>{importStatus}</div> : null}

      <div className="reviewStrip">
        <AlertTriangle size={22} />
        <div>
          <strong>{questionable.length} transactions need a quick check</strong>
          <span>Confirm these so the P&L stays accurate before the month is closed.</span>
        </div>
      </div>

      <div className="segmented">
        <button className={selected === "all" ? "active" : ""} onClick={() => setSelected("all")} type="button">
          All transactions
        </button>
        <button className={selected === "review" ? "active" : ""} onClick={() => setSelected("review")} type="button">
          Needs review
        </button>
      </div>

      <section className="tablePanel">
        <div className="transactionHeader">
          <span>Date</span>
          <span>Payee or payer</span>
          <span>Category</span>
          <span>Amount</span>
          <span>Status</span>
        </div>
        {filtered.map((transaction) => (
          <div className="transactionRow" key={transaction.id}>
            <span>{transaction.date.slice(5)}</span>
            <div>
              <strong>{transaction.vendor}</strong>
              <small>{transaction.description}</small>
            </div>
            <select value={transaction.confidence === "high" ? transaction.category : ""} onChange={event=>{
              setImportStatus("");
              onCategory(transaction.id,event.target.value).catch(()=>{setImportFailed(true);setImportStatus("Could not save the category. Try again.");});
            }} aria-label={`Category for ${transaction.vendor}`}>
              {transaction.confidence !== "high" && <option value="" disabled>{transaction.category} (suggested)</option>}
              {Object.entries(groups).map(([group, labels]) => (
                <optgroup key={group} label={group}>
                  {labels.map(label => <option key={label} value={label}>{label}</option>)}
                </optgroup>
              ))}
            </select>
            <strong className={transaction.direction === "credit" ? "credit" : "debit"}>
              {money.format(transaction.amount)}
            </strong>
            <span className={`confidence ${transaction.confidence}`}>
              {transaction.confidence === "high" ? <CheckCircle2 size={16} /> : <HelpCircle size={16} />}
              {transaction.confidence}
            </span>
          </div>
        ))}
      </section>
    </div>
  );
}

function ProfitAndLoss({ data }: { data: DashboardData }) {
  const totalExpenses = data.metrics.expenses;
  return (
    <div className="screen">
      <div className="sectionTitle">
        <div>
          <p className="eyebrow">Monthly report</p>
          <h1>Profit & loss</h1>
        </div>
        <div className="monthPill">{data.business.month}</div>
      </div>

      <section className="pnlSheet">
        {data.excludedCount > 0 && <p className="reportNote">
          {data.excludedCount} {data.excludedCount === 1 ? "entry is" : "entries are"} excluded from profit and loss. Review in Transactions.
        </p>}
        {!data.pnlLines.length && <p className="reportNote">No income or expenses for this month.</p>}
        {data.pnlLines.map((line) => (
          <div className="pnlRow" key={line.label}>
            <div>
              <strong>{line.label}</strong>
              <span>{line.kind === "revenue" ? "Income" : line.kind === "cogs" ? "Direct cost" : "Operating expense"}</span>
            </div>
            <span className={line.amount >= 0 ? "credit" : "debit"}>{money.format(line.amount)}</span>
            <small>{line.changePercent === null ? "No prior baseline" : formatChange(line.changePercent) + " vs last month"}</small>
          </div>
        ))}
        <div className="pnlTotal">
          <div>
            <span>Total expenses</span>
            <strong>{money.format(totalExpenses)}</strong>
          </div>
          <div>
            <span>Net profit</span>
            <strong>{money.format(data.metrics.netProfit)}</strong>
          </div>
          <div>
            <span>Profit margin</span>
            <strong>{percentage(data.metrics.profitMargin)}</strong>
          </div>
        </div>
      </section>
    </div>
  );
}

function Insights({ data }: { data: DashboardData }) {
  return (
    <div className="screen">
      <div className="sectionTitle">
        <div>
          <p className="eyebrow">Plain English facts</p>
          <h1>Insights</h1>
        </div>
      </div>
      <div className="insightGrid">
        {data.insights.map((insight) => (
          <section className={`insightCard ${insight.severity}`} key={insight.title}>
            <div className="insightIcon">
              {insight.severity === "good" ? <CheckCircle2 size={22} /> : <AlertTriangle size={22} />}
            </div>
            <div>
              <h2>{insight.title}</h2>
              <p>{insight.detail}</p>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function Ask({ data }: { data: DashboardData }) {
  const [question, setQuestion] = useState(data.questions[0]);
  const answer = useMemo(() => {
    const m = data.metrics;
    if (question.includes("gross")) return "Income less direct costs was " + money.format(m.grossProfit) + " this month.";
    if (question.includes("operating")) return "Operating expenses totaled " + money.format(m.operatingExpenses) + " this month.";
    return "Income of " + money.format(m.revenue) + " less expenses of " + money.format(m.expenses) + " left " + money.format(m.netProfit) + ".";
  }, [data, question]);

  return (
    <div className="screen">
      <div className="sectionTitle">
        <div>
          <p className="eyebrow">Explains calculated facts only</p>
          <h1>Ask</h1>
        </div>
      </div>

      <section className="askPanel">
        <div className="questionBox">
          <Search size={20} />
          <select value={question} onChange={(event) => setQuestion(event.target.value)} aria-label="Ask a question">
            {data.questions.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </div>
        <div className="answerBox">
          <Bot size={26} />
          <p>{answer}</p>
        </div>
      </section>
    </div>
  );
}

export function BusinessDashboard({
  data,
  months, onMonth, onCategory,
  userName,

  onLogout,
  onImportCsv
}: {
  data: DashboardData;
  months:string[];
  onMonth:(month:string)=>void;
  userName:string;
  onLogout: () => void;
  onCategory: SaveCategory;
  onImportCsv: (input: {
    accountType: "BANK" | "CREDIT_CARD";
    signMode: "AUTO" | "MONEY_IN_POSITIVE" | "MONEY_OUT_POSITIVE";
    csv: string;
  }) => Promise<void>;
}) {
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const ActiveIcon = tabs.find((tab) => tab.id === activeTab)?.icon ?? Home;

  return (
    <main>
      <aside className="sidebar">
        <div className="brand">
          <span>G</span>
          <div>
            <strong>Grow</strong>
            <small>P&L for Business</small>
          </div>
        </div>

        <nav>
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                className={activeTab === tab.id ? "navButton active" : "navButton"}
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                type="button"
                title={tab.label}
              >
                <Icon size={19} />
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="sidebarFooter">
          <div className="workspacePicker">
            <ActiveIcon size={18} />
            <select aria-label="Reporting month" value={data.business.month} onChange={e=>onMonth(e.target.value)}>
              {months.map(month=><option key={month}>{month}</option>)}
            </select>
          </div>
          <div className="signedIn">
            <span>{userName}</span>
            <button type="button" onClick={onLogout} title="Sign out">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      <div className="content">
        {!data.transactions.length && activeTab==="dashboard" && <button className="primaryButton" onClick={()=>setActiveTab("transactions")}>Import your first statement</button>}
        {activeTab === "dashboard" ? <Dashboard data={data} /> : null}
        {activeTab === "transactions" ? <Transactions onCategory={onCategory} data={data} onImportCsv={onImportCsv} /> : null}
        {activeTab === "pnl" ? <ProfitAndLoss data={data} /> : null}
        {activeTab === "insights" ? <Insights data={data} /> : null}
        {activeTab === "ask" ? <Ask data={data} /> : null}
      </div>
    </main>
  );
}
