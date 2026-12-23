export type DashboardData = {
  excludedCount: number;
  business: {
    id: string;
    name: string;
    type: string;
    month: string;
  };
  metrics: {
    revenue: number;
    expenses: number;
    netProfit: number;
    profitMargin: number | null;
    directCosts: number;
    grossProfit: number;
    operatingExpenses: number;
    revenueChangePercent: number | null;
    profitChangePercent: number | null;
  };
  moneyFlow: Array<{
    label: string;
    amount: number;
    percentOfRevenue: number | null;
    tone: string;
  }>;
  topVendors: Array<{
    name: string;
    category: string;
    amount: number;
    changePercent: number | null;
  }>;
  transactions: Array<{
    id: string;
    date: string;
    vendor: string;
    description: string;
    amount: number;
    category: string;
    confidence: "high" | "medium" | "low";
    direction: "credit" | "debit";
  }>;
  pnlLines: Array<{
    label: string;
    amount: number;
    kind: "revenue" | "cogs" | "expense";
    changePercent: number | null;
  }>;
  insights: Array<{
    title: string;
    detail: string;
    severity: "good" | "warning" | "alert";
  }>;
  questions: string[];
};
