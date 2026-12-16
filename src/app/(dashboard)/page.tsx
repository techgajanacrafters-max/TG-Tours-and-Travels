import { redirect } from "next/navigation";
import { getDefaultPath } from "@/components/layout/nav-items";
import { PageHeader } from "@/components/shared/page-header";
import { getCurrentUser, requireModule } from "@/lib/auth/session";
import { listBookingsForDashboard } from "@/lib/data/bookings";
import { listExpensesForDashboard } from "@/lib/data/expenses";
import { listInvoicesForDashboard } from "@/lib/data/invoices";
import { listPackagesForDashboard } from "@/lib/data/packages";
import type { CurrencyCode } from "@/lib/finance/currency";
import { convertMoneyEntryAmount } from "@/lib/finance/fx";
import { getSettings } from "@/lib/settings";
import { todayIST } from "@/lib/format";
import { listTargetsWithProgress } from "@/lib/data/targets";
import { DashboardOverview } from "./dashboard-overview";

function lastSixMonths(today: string) {
  const date = new Date(`${today}T00:00:00.000Z`);
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - 5);
  return Array.from({ length: 6 }, (_, index) => {
    const month = new Date(date);
    month.setUTCMonth(date.getUTCMonth() + index);
    const key = month.toISOString().slice(0, 7);
    return {
      key,
      label: new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(month),
    };
  });
}

export default async function DashboardPage() {
  const currentUser = await getCurrentUser();
  if (currentUser?.role === "employee") {
    redirect(getDefaultPath(currentUser));
  }
  const user = await requireModule("dashboard");
  const today = todayIST();
  const months = lastSixMonths(today);
  const monthKeys = new Set(months.map(({ key }) => key));
  const canViewFinancials = user.role === "admin" || user.role === "manager";
  const [bookings, packages, expenses, invoices, settings, targets] = await Promise.all([
    listBookingsForDashboard(),
    listPackagesForDashboard(),
    canViewFinancials ? listExpensesForDashboard() : Promise.resolve([]),
    canViewFinancials ? listInvoicesForDashboard() : Promise.resolve([]),
    canViewFinancials ? getSettings() : Promise.resolve(null),
    canViewFinancials
      ? listTargetsWithProgress()
      : user.role === "employee"
        ? listTargetsWithProgress({ employeeId: user.uid })
        : Promise.resolve([]),
  ]);  const packageById = new Map(packages.map((pkg) => [pkg.id, pkg]));
  const expensesByBooking = new Map<string, typeof expenses>();
  const bookingById = new Map(bookings.map((booking) => [booking.id, booking]));

  for (const expense of expenses) {
    if (!expense.bookingId || !bookingById.has(expense.bookingId)) continue;
    expensesByBooking.set(expense.bookingId, [
      ...(expensesByBooking.get(expense.bookingId) ?? []),
      expense,
    ]);
  }

  const revenue: Partial<Record<CurrencyCode, number>> = {};
  const pendingCollection: Partial<Record<CurrencyCode, number>> = {};
  const bookingExpenseTotals: Partial<Record<CurrencyCode, number>> = {};
  const companyExpenseTotals: Partial<Record<CurrencyCode, number>> = {};
  const cost: Partial<Record<CurrencyCode, number>> = {};
  const profit: Partial<Record<CurrencyCode, number>> = {};
  const unavailable: Partial<Record<CurrencyCode, boolean>> = {};
  const monthly = months.map((month) => ({
    ...month,
    bookings: 0,
    travelers: 0,
    revenue: {} as Partial<Record<CurrencyCode, number>>,
    bookingExpenses: {} as Partial<Record<CurrencyCode, number>>,
    companyExpenses: {} as Partial<Record<CurrencyCode, number>>,
    expenses: {} as Partial<Record<CurrencyCode, number>>,
    profit: {} as Partial<Record<CurrencyCode, number>>,
    unavailable: {} as Partial<Record<CurrencyCode, boolean>>,
  }));
  const monthByKey = new Map(monthly.map((month) => [month.key, month]));
  const statuses = { open: 0, closed: 0, completed: 0, cancelled: 0 };
  let activeTravelers = 0;

  for (const expense of expenses) {
    if (expense.bookingId) continue;
    const currency = expense.money.currency;
    companyExpenseTotals[currency] = (companyExpenseTotals[currency] ?? 0) + expense.money.amount;

    const month = monthByKey.get(expense.date.slice(0, 7));
    if (month) {
      month.companyExpenses[currency] = (month.companyExpenses[currency] ?? 0) + expense.money.amount;
      month.expenses[currency] = (month.expenses[currency] ?? 0) + expense.money.amount;
    }
  }

  for (const booking of bookings) {
    statuses[booking.status]++;
    if (booking.status === "cancelled") continue;
    activeTravelers += booking.memberCount;

    const pkg = packageById.get(booking.packageId);
    const packageCostPerMember = pkg?.cost && settings
      ? convertMoneyEntryAmount(pkg.cost, booking.currency, settings.fx.rates)
      : pkg?.cost ? undefined : 0;
    const packageCost = packageCostPerMember === undefined
      ? null
      : packageCostPerMember * booking.memberCount;
    const bookingExpenses = (expensesByBooking.get(booking.id) ?? []).reduce<number | null>(
      (total, expense) => {
        if (total === null || !settings) return null;
        const converted = convertMoneyEntryAmount(expense.money, booking.currency, settings.fx.rates);
        return converted === undefined ? null : total + converted;
      },
      0,
    );
    const totalExpenses = packageCost === null || bookingExpenses === null
      ? null
      : packageCost + bookingExpenses;
    if (totalExpenses !== null) {
      bookingExpenseTotals[booking.currency] =
        (bookingExpenseTotals[booking.currency] ?? 0) + totalExpenses;
    }
    if (totalExpenses === null) {
      unavailable[booking.currency] = true;
    } else {
      cost[booking.currency] = (cost[booking.currency] ?? 0) + totalExpenses;
    }

    const monthKey = booking.travelStart.slice(0, 7);
    if (!monthKeys.has(monthKey)) continue;
    const month = monthByKey.get(monthKey)!;
    month.bookings++;
    month.travelers += booking.memberCount;
    if (totalExpenses !== null) {
      month.bookingExpenses[booking.currency] =
        (month.bookingExpenses[booking.currency] ?? 0) + totalExpenses;
    }
    if (totalExpenses === null) {
      month.unavailable[booking.currency] = true;
    } else {
      month.expenses[booking.currency] = (month.expenses[booking.currency] ?? 0) + totalExpenses;
    }
  }

  for (const invoice of invoices) {
    if (invoice.status === "cancelled") continue;
    const currency = invoice.currency;
    revenue[currency] = (revenue[currency] ?? 0) + invoice.amountPaid;
    pendingCollection[currency] =
      (pendingCollection[currency] ?? 0) + invoice.remainingBalance;

    const month = monthByKey.get(invoice.issueDate.slice(0, 7));
    if (month) {
      month.revenue[currency] = (month.revenue[currency] ?? 0) + invoice.amountPaid;
    }
  }
  for (const currency of Object.keys(companyExpenseTotals) as CurrencyCode[]) {
    cost[currency] = (cost[currency] ?? 0) + (companyExpenseTotals[currency] ?? 0);
  }
  for (const currency of Object.keys(revenue) as CurrencyCode[]) {
    if (!unavailable[currency]) {
      profit[currency] = revenue[currency]! - (cost[currency] ?? 0);
    }
  }
  for (const month of monthly) {
    const monthCurrencies = new Set([
      ...Object.keys(month.revenue),
      ...Object.keys(month.expenses),
    ] as CurrencyCode[]);
    for (const currency of monthCurrencies) {
      if (!month.unavailable[currency]) {
        month.profit[currency] =
          (month.revenue[currency] ?? 0) - (month.expenses[currency] ?? 0);
      }
    }
  }

  const upcoming = bookings
    .filter((booking) =>
      (booking.status === "open" || booking.status === "closed")
      && booking.travelStart >= today,
    )
    .sort((a, b) => a.travelStart.localeCompare(b.travelStart))
    .slice(0, 5)
    .map((booking) => ({
      id: booking.id,
      bookingNo: booking.bookingNo,
      title: booking.title,
      destination: booking.destination,
      travelStart: booking.travelStart,
      memberCount: booking.memberCount,
      maxPersons: booking.maxPersons,
      currency: booking.currency,
      totalAmount: booking.totalAmount,
      status: booking.status === "open" ? "open" as const : "closed" as const,
    }));
  const currencies = Array.from(new Set(
    [
      ...invoices.filter((invoice) => invoice.status !== "cancelled").map((invoice) => invoice.currency),
      ...bookings.filter((booking) => booking.status !== "cancelled").map((booking) => booking.currency),
      ...Object.keys(companyExpenseTotals) as CurrencyCode[],
    ],
  )).sort();

  const isManagement = user.role === "admin" || user.role === "manager";
  const adminTargets = isManagement
    ? targets.filter((t) => t.assignmentType === "admin" || t.employeeId === user.uid || (!t.employeeId && !t.assignmentType))
    : [];
  const employeeTargets = isManagement
    ? targets.filter((t) => t.assignmentType === "employee" || (t.employeeId && t.employeeId !== user.uid && t.assignmentType !== "admin"))
    : targets;

  return (
    <>
      <PageHeader
        title={`Welcome, ${user.name.split(" ")[0]}`}
        description="Here's what's happening at TG Tours and Travels."
      />

      <DashboardOverview
        today={today}
        months={monthly}
        currencies={currencies}
        revenue={revenue}
        pendingCollection={pendingCollection}
        bookingExpenses={bookingExpenseTotals}
        companyExpenses={companyExpenseTotals}
        expenses={cost}
        profit={profit}
        unavailable={unavailable}
        bookingCount={bookings.filter((booking) => booking.status !== "cancelled").length}
        activeTravelers={activeTravelers}
        statuses={statuses}
        upcoming={upcoming}
        showFinancials={canViewFinancials}
        adminTargets={adminTargets}
        employeeTargets={employeeTargets}
      />
    </>
  );
}
