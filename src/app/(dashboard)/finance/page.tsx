import { PageHeader } from "@/components/shared/page-header";
import { requireModule } from "@/lib/auth/session";
import { listExpensesForFinance } from "@/lib/data/expenses";
import { listInvoicesForFinance } from "@/lib/data/invoices";
import { todayIST } from "@/lib/format";
import { canDownloadReports } from "@/types/roles";
import { FinanceDashboard } from "./finance-dashboard";

export default async function Page() {
  const user = await requireModule("finance");
  const [invoices, allExpenses] = await Promise.all([
    listInvoicesForFinance(),
    listExpensesForFinance(),
  ]);
  const reportInvoices = invoices.map((invoice) => ({
    id: invoice.id,
    invoiceNo: invoice.invoiceNo,
    customer: invoice.customerName,
    issueDate: invoice.issueDate,
    currency: invoice.currency,
    status: invoice.status,
    amountPaid: invoice.amountPaid,
    remainingBalance: invoice.remainingBalance,
    packageCost: invoice.packageCost,
  }));
  const toReportExpense = (expense: (typeof allExpenses)[number]) => ({
    id: expense.id,
    date: expense.date,
    description: expense.description,
    category: expense.category,
    payee: expense.payee || expense.vendor,
    currency: expense.money.currency,
    amount: expense.money.amount,
  });
  const bookingExpenses = allExpenses
    .filter((expense) => Boolean(expense.bookingId))
    .map(toReportExpense);
  const companyExpenses = allExpenses
    .filter((expense) => !expense.bookingId)
    .map(toReportExpense);

  return (
    <>
      <PageHeader title="Finance" description="Review paid invoice amounts, pending collections, expenses, and profit over a selected period." />
      <FinanceDashboard
        invoices={reportInvoices}
        bookingExpenses={bookingExpenses}
        companyExpenses={companyExpenses}
        today={todayIST()}
        canDownload={canDownloadReports(user)}
      />
    </>
  );
}
