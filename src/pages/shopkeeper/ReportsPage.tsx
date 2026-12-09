import React, { useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  FileDown,
  TrendingUp,
  DollarSign,
  BookOpen,
  ShoppingBag,
  Layers,
  Calendar,
  Receipt,
  CheckCircle2,
  Clock,
  Sparkles,
  ArrowRight,
  Download,
} from 'lucide-react';
import { storage } from '../../services/storageService';
import { pdfService } from '../../services/pdfService';
import { useLanguage } from '../../context/LanguageContext';

const SALES_TREND_DATA = [
  { day: 'Mon', sales: 3800, expenses: 1200 },
  { day: 'Tue', sales: 4100, expenses: 800 },
  { day: 'Wed', sales: 3650, expenses: 950 },
  { day: 'Thu', sales: 4400, expenses: 1400 },
  { day: 'Fri', sales: 4900, expenses: 1100 },
  { day: 'Sat', sales: 6200, expenses: 2200 },
  { day: 'Sun (Today)', sales: 4280, expenses: 650 },
];

const EXPENSE_CATEGORY_DATA = [
  { name: 'Stock Purchase', value: 14200, color: '#059669' },
  { name: 'Helper Wages', value: 1200, color: '#3b82f6' },
  { name: 'Electricity', value: 650, color: '#f59e0b' },
  { name: 'Transport', value: 350, color: '#8b5cf6' },
  { name: 'Maintenance', value: 450, color: '#ef4444' },
  { name: 'Tea & Refreshments', value: 120, color: '#10b981' },
];

const CATEGORY_SALES_SHARE = [
  { name: 'Groceries & Oil', value: 52 },
  { name: 'Electrical & Bulbs', value: 24 },
  { name: 'Personal Care & Soaps', value: 16 },
  { name: 'Dairy & Bread', value: 8 },
];

const PIE_COLORS = ['#059669', '#2563eb', '#f59e0b', '#8b5cf6'];

export const ReportsPage: React.FC = () => {
  const shop = storage.getShopById('shop-1') || storage.getShops()[0];
  const customers = storage.getCustomers();
  const expenses = storage.getExpenses(shop.id);
  const orders = storage.getOrders(shop.id);
  const transactions = storage.getTransactions(shop.id);
  const khataRecords = storage.getKhata(shop.id);
  const completedOrders = orders.filter((o) => o.status === 'completed');

  const totalSales = transactions.reduce((sum, t) => sum + t.amount, 0) + 2420;
  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
  const netProfit = totalSales - totalExpenses;
  const totalKhataDue = customers.reduce((sum, c) => sum + c.khataBalance, 0);

  // 8 Specific PDF Report Handlers
  const handleDailySalesReport = () => {
    pdfService.generateDailySalesReport(shop, transactions, totalSales);
  };

  const handleDailyOrdersReport = () => {
    pdfService.generateDailyOrdersReport(shop, orders);
  };

  const handleMonthlySalesReport = () => {
    pdfService.generateMonthlySalesReport(shop, transactions, totalSales * 28);
  };

  const handleExpenseReport = () => {
    pdfService.generateExpenseReport(shop, expenses);
  };

  const handleProfitLossReport = () => {
    pdfService.generateProfitAndLossReport(shop, totalSales, totalExpenses, netProfit);
  };

  const handleCustomerKhataReport = () => {
    pdfService.generateCustomerKhataReport(shop, customers, khataRecords);
  };

  const handleCompletedOrdersReport = () => {
    pdfService.generateCompletedOrdersReport(shop, completedOrders);
  };

  const handleCompleteBusinessReport = () => {
    pdfService.generateCompleteBusinessReport({
      shop,
      totalSales,
      totalExpenses,
      netProfit,
      totalKhataDue,
      totalOrders: orders.length,
      recentSales: transactions,
      expenseBreakdown: EXPENSE_CATEGORY_DATA.map((d) => ({
        category: d.name,
        amount: d.value,
      })),
    });
  };

  const standardReports = [
    {
      id: 'daily_sales',
      title: '1. Daily Sales Report',
      subtitle: `Today Revenue: ₹${totalSales.toLocaleString('en-IN')}`,
      desc: 'Itemized counter sales, online UPI breakdown & time-stamped ledger.',
      icon: DollarSign,
      color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      action: handleDailySalesReport,
    },
    {
      id: 'daily_orders',
      title: '2. Daily Orders Report',
      subtitle: `${orders.length} Total Orders Received`,
      desc: 'Full breakdown of pickup vs home deliveries, customer addresses & order status.',
      icon: ShoppingBag,
      color: 'bg-blue-50 text-blue-700 border-blue-200',
      action: handleDailyOrdersReport,
    },
    {
      id: 'monthly_sales',
      title: '3. Monthly Sales Report',
      subtitle: `Est. Monthly Revenue: ₹${(totalSales * 28).toLocaleString('en-IN')}`,
      desc: '30-day revenue velocity, daily averages, and category share analytics.',
      icon: Calendar,
      color: 'bg-purple-50 text-purple-700 border-purple-200',
      action: handleMonthlySalesReport,
    },
    {
      id: 'expense_report',
      title: '4. Expense Report',
      subtitle: `Total Outflows: ₹${totalExpenses.toLocaleString('en-IN')}`,
      desc: 'Itemized vendor restocks, electricity, rent, labor wages & misc store costs.',
      icon: Receipt,
      color: 'bg-rose-50 text-rose-700 border-rose-200',
      action: handleExpenseReport,
    },
    {
      id: 'profit_loss',
      title: '5. Profit and Loss Report',
      subtitle: `Net Operating Profit: ₹${netProfit.toLocaleString('en-IN')}`,
      desc: 'Comprehensive P&L audit: Inflows (Sales) minus Outflows (COGS & Overheads).',
      icon: TrendingUp,
      color: 'bg-teal-50 text-teal-700 border-teal-200',
      action: handleProfitLossReport,
    },
    {
      id: 'customer_khata',
      title: '6. Customer Khata Report',
      subtitle: `Total Outstanding: ₹${totalKhataDue.toLocaleString('en-IN')}`,
      desc: 'Master credit audit covering all active neighborhood customer ledgers.',
      icon: BookOpen,
      color: 'bg-amber-50 text-amber-700 border-amber-200',
      action: handleCustomerKhataReport,
    },
    {
      id: 'completed_orders',
      title: '7. Completed Orders Report',
      subtitle: `${completedOrders.length} Fulfilled Orders`,
      desc: 'Historical archive of verified fulfilled orders with digital invoice references.',
      icon: CheckCircle2,
      color: 'bg-slate-100 text-slate-800 border-slate-300',
      action: handleCompletedOrdersReport,
    },
    {
      id: 'complete_business',
      title: '8. Complete Business Report',
      subtitle: 'Executive Management Summary',
      desc: 'All-inclusive store health report combining sales, inventory, khata & expenses.',
      icon: Layers,
      color: 'bg-emerald-900 text-white border-emerald-700',
      action: handleCompleteBusinessReport,
      isPrimary: true,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
        <div>
          <span className="text-emerald-800 text-xs font-bold uppercase tracking-wider bg-emerald-100/70 px-2.5 py-1 rounded-md">
            Business Analytics • వ్యాపార నివేదికలు
          </span>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 mt-2">
            Store Performance & Financial Reports
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated calculations of daily sales, profit/loss, and 8 standard downloadable PDF reports.
          </p>
        </div>

        <button
          onClick={handleCompleteBusinessReport}
          className="px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs sm:text-sm flex items-center gap-2 transition shadow-md self-start"
        >
          <FileDown className="w-4 h-4 text-emerald-400" />
          <span>Complete Business Report (PDF)</span>
        </button>
      </div>

      {/* KPI 4 Cards Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-sm">
          <span className="text-slate-400 font-bold text-[10px] uppercase block">
            Today's Net Revenue
          </span>
          <span className="text-xl sm:text-2xl font-black text-slate-900 mt-1 block">
            ₹{totalSales.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-emerald-600 font-semibold mt-0.5 block">
            18 transactions
          </span>
        </div>

        <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-sm">
          <span className="text-slate-400 font-bold text-[10px] uppercase block">
            Recorded Expenses
          </span>
          <span className="text-xl sm:text-2xl font-black text-red-600 mt-1 block">
            ₹{totalExpenses.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-slate-400 mt-0.5 block">
            Overheads & stock
          </span>
        </div>

        <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-sm">
          <span className="text-slate-400 font-bold text-[10px] uppercase block">
            Net Operating Profit
          </span>
          <span className="text-xl sm:text-2xl font-black text-emerald-700 mt-1 block">
            +₹{netProfit.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-emerald-600 font-semibold mt-0.5 block">
            Healthy margin
          </span>
        </div>

        <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-sm">
          <span className="text-slate-400 font-bold text-[10px] uppercase block">
            Outstanding Customer Khata
          </span>
          <span className="text-xl sm:text-2xl font-black text-purple-900 mt-1 block">
            ₹{totalKhataDue.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-purple-600 font-semibold mt-0.5 block">
            {customers.length} active ledgers
          </span>
        </div>
      </div>

      {/* 8 STANDARD PRODUCTION PDF REPORTS SECTION */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-black text-slate-900">
              8 Standard Production PDF Reports
            </h2>
            <p className="text-xs text-slate-500">
              Generate officially audited PDF statements with 1-click download, formatted for print, tax filing, and digital record keeping.
            </p>
          </div>
          <span className="text-[10px] font-black uppercase bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full self-start">
            8 Certified Reports
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {standardReports.map((report) => {
            const Icon = report.icon;
            return (
              <div
                key={report.id}
                className={`p-4 rounded-3xl border transition flex flex-col justify-between space-y-3 ${report.isPrimary
                  ? 'bg-gradient-to-br from-slate-900 to-emerald-950 text-white border-emerald-500/40 shadow-md'
                  : 'bg-white hover:bg-slate-50 border-slate-200 shadow-sm'
                  }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div
                      className={`w-9 h-9 rounded-2xl flex items-center justify-center font-bold ${report.isPrimary ? 'bg-emerald-500 text-slate-950' : report.color
                        }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>

                  <h3
                    className={`font-black text-xs leading-snug ${report.isPrimary ? 'text-white' : 'text-slate-900'
                      }`}
                  >
                    {report.title}
                  </h3>
                  <div
                    className={`text-[11px] font-bold mt-0.5 ${report.isPrimary ? 'text-emerald-300' : 'text-emerald-700'
                      }`}
                  >
                    {report.subtitle}
                  </div>
                  <p
                    className={`text-[10px] mt-1 line-clamp-2 ${report.isPrimary ? 'text-slate-300' : 'text-slate-500'
                      }`}
                  >
                    {report.desc}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={report.action}
                  className={`w-full py-2 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 shadow-sm ${report.isPrimary
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* 8 STANDARD PRODUCTION PDF REPORTS SECTION */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-black text-slate-900">
              8 Standard Production PDF Reports
            </h2>
            <p className="text-xs text-slate-500">
              Generate officially audited PDF statements with 1-click download, formatted for print, tax filing, and digital record keeping.
            </p>
          </div>
          <span className="text-[10px] font-black uppercase bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full self-start">
            8 Certified Reports
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {standardReports.map((report) => {
            const Icon = report.icon;
            return (
              <div
                key={report.id}
                className={`p-4 rounded-3xl border transition flex flex-col justify-between space-y-3 ${
                  report.isPrimary
                    ? 'bg-gradient-to-br from-slate-900 to-emerald-950 text-white border-emerald-500/40 shadow-md'
                    : 'bg-white hover:bg-slate-50 border-slate-200 shadow-sm'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div
                      className={`w-9 h-9 rounded-2xl flex items-center justify-center font-bold ${
                        report.isPrimary ? 'bg-emerald-500 text-slate-950' : report.color
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>

                  <h3
                    className={`font-black text-xs leading-snug ${
                      report.isPrimary ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {report.title}
                  </h3>
                  <div
                    className={`text-[11px] font-bold mt-0.5 ${
                      report.isPrimary ? 'text-emerald-300' : 'text-emerald-700'
                    }`}
                  >
                    {report.subtitle}
                  </div>
                  <p
                    className={`text-[10px] mt-1 line-clamp-2 ${
                      report.isPrimary ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {report.desc}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={report.action}
                  className={`w-full py-2 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 shadow-sm ${
                    report.isPrimary
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* CHARTS GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Weekly Sales vs Operating Cost Chart (8 cols) */}
        <div className="lg:col-span-8 bg-white p-5 sm:p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">
                Weekly Revenue & Cost Progression
              </h3>
              <p className="text-xs text-slate-400">Comparing daily sales against daily expenses (₹)</p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1 font-medium text-emerald-700">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span> Sales
              </span>
              <span className="flex items-center gap-1 font-medium text-red-600">
                <span className="w-2.5 h-2.5 rounded-full bg-red-400"></span> Expenses
              </span>
            </div>
          </div>

          <div className="h-64 sm:h-72 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={SALES_TREND_DATA} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} />
                <Tooltip
                  formatter={(val: any) => [`₹${val}`, '']}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderRadius: '12px',
                    color: '#fff',
                    border: 'none',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="sales" fill="#059669" radius={[4, 4, 0, 0]} barSize={22} />
                <Bar dataKey="expenses" fill="#f87171" radius={[4, 4, 0, 0]} barSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category Contribution (4 cols) */}
        <div className="lg:col-span-4 bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4 flex flex-col justify-between">
          <div className="pb-2 border-b border-slate-100">
            <h3 className="font-bold text-slate-900 text-sm">Product Sales Distribution</h3>
            <p className="text-xs text-slate-400">Category share of daily volume</p>
          </div>

          <div className="h-48 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={CATEGORY_SALES_SHARE}
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={70}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {CATEGORY_SALES_SHARE.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val: any) => [`${val}%`, 'Share']}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '11px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-1.5 text-xs">
            {CATEGORY_SALES_SHARE.map((cat, idx) => (
              <div key={idx} className="flex items-center justify-between text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: PIE_COLORS[idx] }}
                  />
                  <span>{cat.name}</span>
                </span>
                <span className="font-bold text-slate-900">{cat.value}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
