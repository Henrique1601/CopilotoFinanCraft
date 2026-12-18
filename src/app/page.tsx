import FinanCraftApp from "@/components/FinanCraftApp";
import { getMonthlySummary, listTransactions } from "@/lib/db";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const transactions = listTransactions(currentMonth);
  const summary = getMonthlySummary(currentMonth);

  return (
    <main>
      <FinanCraftApp
        initialMonth={currentMonth}
        initialTransactions={transactions}
        initialSummary={summary}
      />
    </main>
  );
}
