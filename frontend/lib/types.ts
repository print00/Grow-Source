export type DashboardData = {
  restaurant: {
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
    foodCost: number;
    foodCostPercent: number | null;
    laborCost: number;
    laborCostPercent: number | null;
    primeCost: number;
    primeCostPercent: number | null;
    averageDailySales: number;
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

export type AuthSession = {
  token: string;
  user: {
    id: string;
    email: string;
    name: string;
  };
  restaurants: Array<{
    id: string;
    name: string;
    role: string;
  }>;
};
