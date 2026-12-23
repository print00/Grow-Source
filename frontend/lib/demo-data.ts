import { report, type Row } from "./books";

// Sample data uses the same calculation path as an imported statement.
const sample: Row[] = [
  { id: "1", posted: "2026-09-01", vendor: "Client A", description: "Project payment",
    cents: 250000, category: "Service income", confidence: "high" },
  { id: "2", posted: "2026-09-02", vendor: "Studio", description: "Design services",
    cents: -50000, category: "Direct costs", confidence: "high" },
  { id: "3", posted: "2026-09-03", vendor: "Cloud tools", description: "Subscription",
    cents: -2500, category: "Software & subscriptions", confidence: "high" }
];
export const demoDashboard = report({ owner_id: "demo", name: "Example Studio", kind: "Design" }, sample, "2026-09");
