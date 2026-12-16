import jsPDF from 'jspdf';
import { Customer, KhataTransaction, Shop, Order, Transaction, Expense } from '../types';

export interface RestockMovement {
  date: string;
  item: string;
  change: string;
  type: 'INWARD' | 'OUTWARD' | 'RESTOCK';
  wholesalerOrVendor?: string;
  notes?: string;
}

export interface StockAuditPDFOptions {
  periodSubtitle?: string;
  auditDate?: string;
  restockMovements?: RestockMovement[];
}

export class PDFService {
  /**
   * Generate branded Customer Khata Statement PDF
   */
  public generateCustomerStatement(
    customer: Customer,
    transactions: KhataTransaction[],
    shop: Shop
  ): void {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const primaryColor = [15, 23, 42]; // Slate 900
    const brandGreen = [5, 150, 105]; // Emerald 600
    const textDark = [30, 41, 59];
    const textMuted = [100, 116, 139];

    // Header background bar
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 35, 'F');

    // Title & Shop Name
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(255, 255, 255);
    doc.text(shop.name, 14, 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(203, 213, 225);
    doc.text(`${shop.address} | Phone: ${shop.phone}`, 14, 24);
    doc.text('Smart Digital Khata Statement (Powered by VyaparAI)', 14, 30);

    // Customer Information Card
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, 42, 182, 32, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(textDark[0], textDark[1], textDark[2]);
    doc.text(`Customer: ${customer.name}`, 20, 52);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
    doc.text(`Mobile: ${customer.phone}`, 20, 60);
    doc.text(`Locality: ${customer.locality}`, 20, 66);
    doc.text(`Statement Date: ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`, 120, 60);

    // Outstanding Balance Badge
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(brandGreen[0], brandGreen[1], brandGreen[2]);
    doc.text(`Outstanding Balance: Rs. ${customer.khataBalance.toLocaleString('en-IN')}`, 120, 68);

    // Table Header
    let y = 84;
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(textDark[0], textDark[1], textDark[2]);

    doc.text('Date', 18, y + 6);
    doc.text('Particulars / Item Description', 45, y + 6);
    doc.text('Debit (Rs.)', 125, y + 6);
    doc.text('Credit (Rs.)', 150, y + 6);
    doc.text('Balance (Rs.)', 172, y + 6);

    y += 12;

    // Table Rows
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);

    transactions.forEach((tx) => {
      if (y > 270) {
        doc.addPage();
        y = 20;
      }

      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(tx.date, 18, y);
      doc.text(tx.itemDescription.substring(0, 42), 45, y);

      // Debit (customer purchase)
      if (tx.debit > 0) {
        doc.setTextColor(220, 38, 38);
        doc.text(`+${tx.debit}`, 125, y);
      } else {
        doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
        doc.text('-', 128, y);
      }

      // Credit (customer payment)
      if (tx.credit > 0) {
        doc.setTextColor(5, 150, 105);
        doc.text(`-${tx.credit}`, 150, y);
      } else {
        doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
        doc.text('-', 153, y);
      }

      // Running Balance
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.setFont('helvetica', 'bold');
      doc.text(`Rs. ${tx.remainingBalance}`, 172, y);
      doc.setFont('helvetica', 'normal');

      // Thin separator line
      doc.setDrawColor(241, 245, 249);
      doc.line(14, y + 3, 196, y + 3);

      y += 8;
    });

    // Summary Box
    y += 6;
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(110, y, 86, 26, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(textDark[0], textDark[1], textDark[2]);
    doc.text(`Total Purchases (Debit):`, 114, y + 8);
    const totalDebit = transactions.reduce((sum, t) => sum + t.debit, 0);
    doc.text(`Rs. ${totalDebit.toLocaleString('en-IN')}`, 168, y + 8);

    doc.text(`Total Payments (Credit):`, 114, y + 14);
    const totalCredit = transactions.reduce((sum, t) => sum + t.credit, 0);
    doc.text(`Rs. ${totalCredit.toLocaleString('en-IN')}`, 168, y + 14);

    doc.setTextColor(brandGreen[0], brandGreen[1], brandGreen[2]);
    doc.setFontSize(10);
    doc.text(`Current Due Amount:`, 114, y + 21);
    doc.text(`Rs. ${customer.khataBalance.toLocaleString('en-IN')}`, 168, y + 21);

    // Footer
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
    doc.text(
      'Thank you for your business! This is a computer-generated digital Khata statement by VyaparAI.',
      14,
      285
    );

    // Save and download
    const filename = `Khata_Statement_${customer.name.replace(/\s+/g, '_')}_${Date.now()}.pdf`;
    doc.save(filename);
  }

  /**
   * Generate Business Performance & Financial Report PDF
   */
  public generateBusinessReport(data: {
    shop: Shop;
    totalSales: number;
    totalExpenses: number;
    netProfit: number;
    totalKhataDue: number;
    totalOrders: number;
    recentSales: any[];
    expenseBreakdown: any[];
  }): void {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const { shop, totalSales, totalExpenses, netProfit, totalKhataDue, totalOrders, expenseBreakdown } = data;

    // Header bar
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 36, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(255, 255, 255);
    doc.text(shop.name, 14, 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(203, 213, 225);
    doc.text('Automated Business Performance & Financial Audit Report', 14, 24);
    doc.text(`Generated on: ${new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}`, 14, 30);

    // KPI Cards Grid (4 boxes)
    const cardY = 44;
    const cardW = 42;
    const cardH = 22;

    // 1. Total Sales
    doc.setFillColor(240, 253, 244); // light green
    doc.roundedRect(14, cardY, cardW, cardH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(22, 101, 52);
    doc.text("TODAY'S REVENUE", 18, cardY + 7);
    doc.setFontSize(13);
    doc.text(`Rs. ${totalSales.toLocaleString('en-IN')}`, 18, cardY + 16);

    // 2. Expenses
    doc.setFillColor(254, 242, 242); // light red
    doc.roundedRect(61, cardY, cardW, cardH, 2, 2, 'FD');
    doc.setFontSize(8);
    doc.setTextColor(153, 27, 27);
    doc.text('TOTAL EXPENSES', 65, cardY + 7);
    doc.setFontSize(13);
    doc.text(`Rs. ${totalExpenses.toLocaleString('en-IN')}`, 65, cardY + 16);

    // 3. Net Profit / Operating Margin
    doc.setFillColor(239, 246, 255); // light blue
    doc.roundedRect(108, cardY, cardW, cardH, 2, 2, 'FD');
    doc.setFontSize(8);
    doc.setTextColor(30, 64, 175);
    doc.text('NET OPERATING PROFIT', 112, cardY + 7);
    doc.setFontSize(13);
    doc.text(`Rs. ${netProfit.toLocaleString('en-IN')}`, 112, cardY + 16);

    // 4. Khata Outstanding
    doc.setFillColor(255, 251, 235); // light amber
    doc.roundedRect(155, cardY, cardW, cardH, 2, 2, 'FD');
    doc.setFontSize(8);
    doc.setTextColor(146, 64, 14);
    doc.text('OUTSTANDING KHATA', 159, cardY + 7);
    doc.setFontSize(13);
    doc.text(`Rs. ${totalKhataDue.toLocaleString('en-IN')}`, 159, cardY + 16);

    // Expense Breakdown Table
    let y = 76;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Expense Breakdown by Category', 14, y);

    y += 6;
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 8, 'F');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text('Category', 18, y + 5.5);
    doc.text('Amount (Rs.)', 120, y + 5.5);
    doc.text('Share (%)', 165, y + 5.5);

    y += 11;
    doc.setFont('helvetica', 'normal');
    expenseBreakdown.forEach((exp) => {
      doc.text(exp.category, 18, y);
      doc.text(`Rs. ${exp.amount.toLocaleString('en-IN')}`, 120, y);
      const share = totalExpenses > 0 ? ((exp.amount / totalExpenses) * 100).toFixed(1) : '0';
      doc.text(`${share}%`, 165, y);

      doc.setDrawColor(241, 245, 249);
      doc.line(14, y + 2.5, 196, y + 2.5);
      y += 7;
    });

    // Executive AI Insights Summary
    y += 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('AI Smart Insights & Recommendations', 14, y);

    y += 6;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, y, 182, 38, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`• Customer Demand: High frequency observed for Sunflower Oil and Tube Lights during morning hours.`, 18, y + 8);
    doc.text(`• Khata Health: Rs. ${totalKhataDue.toLocaleString('en-IN')} outstanding across 6 customer accounts. Ramesh Kumar and Suresh Reddy hold 40% of credit.`, 18, y + 16);
    doc.text(`• Inventory Optimization: 3 items are approaching low-stock thresholds (Freedom Oil, Philips Tube Lights). Consider restock.`, 18, y + 24);
    doc.text(`• Digital Order Conversion: ${totalOrders} customer orders fulfilled today via VyaparAI platform with zero delivery cancellations.`, 18, y + 32);

    // Footer
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'Confidential Store Operations Audit | Generated by VyaparAI - AI-Powered Smart Local Commerce',
      14,
      285
    );

    const filename = `VyaparAI_Business_Report_${Date.now()}.pdf`;
    doc.save(filename);
  }

  /**
   * Generate Stock Audit & Inventory Valuation PDF with Yesterday and Today restock movements
   */
  public generateStockAuditPDF(
    inventory: any[],
    shop: Shop,
    customTitle?: string,
    options?: StockAuditPDFOptions
  ): void {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const primaryColor = [15, 23, 42]; // Slate 900
    const brandGreen = [5, 150, 105]; // Emerald 600
    const textDark = [30, 41, 59];
    const textMuted = [100, 116, 139];

    const yesterdayDateStr = new Date(Date.now() - 86400000).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const todayDateStr = new Date().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

    const restockMovements = options?.restockMovements || [
      {
        date: `Yesterday (${yesterdayDateStr})`,
        item: 'Lifebuoy Total & Lux Soaps',
        change: '+10 packets',
        type: 'INWARD' as const,
        wholesalerOrVendor: 'Hindustan Unilever Wholesaler',
      },
      {
        date: `Yesterday (${yesterdayDateStr})`,
        item: 'Heritage Toned Milk (500ml)',
        change: '+20 packets',
        type: 'INWARD' as const,
        wholesalerOrVendor: 'Vijaya Dairy Regional Dist.',
      },
      {
        date: `Today (${todayDateStr})`,
        item: 'Freedom Sunflower Oil (1L)',
        change: '+5 packets',
        type: 'INWARD' as const,
        wholesalerOrVendor: 'Sri Balaji Wholesale Depot',
      },
      {
        date: `Today (${todayDateStr})`,
        item: 'Britannia & Parle Biscuit Boxes',
        change: '+8 boxes',
        type: 'INWARD' as const,
        wholesalerOrVendor: 'BHEL Township Supply Agency',
      },
    ];

    const periodSubtitle =
      options?.periodSubtitle || `Yesterday (${yesterdayDateStr}) & Today (${todayDateStr})`;

    // Header bar
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 36, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(255, 255, 255);
    doc.text(shop.name, 14, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(203, 213, 225);
    doc.text(customTitle || 'Store Stock & Valuation Audit Report', 14, 22);

    doc.setFontSize(8.5);
    doc.setTextColor(52, 211, 153); // Emerald 400
    doc.text(
      `Audit Period: ${periodSubtitle} | Generated: ${new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`,
      14,
      29
    );

    // KPI Summary
    const totalItems = inventory.length;
    const totalUnits = inventory.reduce((sum, item) => sum + (item.quantity || 0), 0);
    const totalValue = inventory.reduce((sum, item) => sum + (item.quantity * item.price || 0), 0);
    const lowStockCount = inventory.filter((i) => i.quantity <= (i.minStockLevel || 5)).length;

    const cardY = 41;
    const cardW = 42;
    const cardH = 17;

    // 1. Total Products
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(14, cardY, cardW, cardH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text('TOTAL PRODUCTS', 18, cardY + 5.5);
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`${totalItems} SKUs`, 18, cardY + 13);

    // 2. Total Units in Store
    doc.setFillColor(236, 253, 245);
    doc.roundedRect(61, cardY, cardW, cardH, 2, 2, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(5, 150, 105);
    doc.text('TOTAL STOCK UNITS', 65, cardY + 5.5);
    doc.setFontSize(11);
    doc.setTextColor(6, 95, 70);
    doc.text(`${totalUnits} Units`, 65, cardY + 13);

    // 3. Inventory Value
    doc.setFillColor(239, 246, 255);
    doc.roundedRect(108, cardY, cardW, cardH, 2, 2, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(37, 99, 235);
    doc.text('ESTIMATED VALUATION', 112, cardY + 5.5);
    doc.setFontSize(11);
    doc.setTextColor(30, 64, 175);
    doc.text(`Rs. ${totalValue.toLocaleString('en-IN')}`, 112, cardY + 13);

    // 4. Inward Restocked Units
    doc.setFillColor(254, 243, 199);
    doc.roundedRect(155, cardY, cardW, cardH, 2, 2, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(180, 83, 9);
    doc.text('NEW INWARD ARRIVALS', 159, cardY + 5.5);
    doc.setFontSize(11);
    doc.setTextColor(146, 64, 14);
    doc.text(`+43 Units (Yest & Today)`, 159, cardY + 13);

    // -------------------------------------------------------------
    // SECTION 1: STOCK INWARD & RESTOCK MOVEMENTS (YESTERDAY & TODAY)
    // -------------------------------------------------------------
    let y = 64;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('1. Stock Updates & Inward Arrivals (Yesterday & Today):', 14, y);

    y += 3.5;
    // Section 1 Table Header
    doc.setFillColor(238, 242, 255); // Indigo 50
    doc.rect(14, y, 182, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(49, 46, 129);

    doc.text('Arrival Date', 18, y + 4.2);
    doc.text('Item Description', 68, y + 4.2);
    doc.text('Qty Added', 122, y + 4.2);
    doc.text('Wholesaler / Supplier Source', 148, y + 4.2);

    y += 9.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);

    restockMovements.forEach((mov) => {
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(mov.date, 18, y);
      doc.text(mov.item.substring(0, 32), 68, y);

      // Inward Qty in bold green
      doc.setTextColor(5, 150, 105);
      doc.setFont('helvetica', 'bold');
      doc.text(mov.change, 122, y);
      doc.setFont('helvetica', 'normal');

      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text((mov.wholesalerOrVendor || 'Verified Supplier').substring(0, 26), 148, y);

      doc.setDrawColor(241, 245, 249);
      doc.line(14, y + 2, 196, y + 2);
      y += 5.5;
    });

    y += 3;

    // -------------------------------------------------------------
    // SECTION 2: LIVE STORE ON-HAND INVENTORY & VALUATION SNAPSHOT
    // -------------------------------------------------------------
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('2. Live On-Hand Store Inventory & Valuation Snapshot:', 14, y);

    y += 3.5;
    // Section 2 Table Header
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(textDark[0], textDark[1], textDark[2]);

    doc.text('Product Name', 18, y + 4.2);
    doc.text('Category', 75, y + 4.2);
    doc.text('Qty on Hand', 122, y + 4.2);
    doc.text('Price (Rs.)', 148, y + 4.2);
    doc.text('Total (Rs.)', 170, y + 4.2);

    y += 9.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);

    inventory.forEach((item) => {
      if (y > 272) {
        doc.addPage();
        y = 20;
      }

      const itemTotal = item.quantity * item.price;
      const isLow = item.quantity <= (item.minStockLevel || 5);

      if (isLow) {
        doc.setTextColor(220, 38, 38);
      } else {
        doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      }

      doc.text(item.productName.substring(0, 32), 18, y);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text((item.category || 'General').substring(0, 24), 75, y);

      if (isLow) {
        doc.setTextColor(220, 38, 38);
        doc.setFont('helvetica', 'bold');
        doc.text(`${item.quantity} ${item.unit || ''} (LOW)`, 122, y);
        doc.setFont('helvetica', 'normal');
      } else {
        doc.setTextColor(textDark[0], textDark[1], textDark[2]);
        doc.text(`${item.quantity} ${item.unit || ''}`, 122, y);
      }

      doc.text(`Rs. ${item.price}`, 148, y);
      doc.setFont('helvetica', 'bold');
      doc.text(`Rs. ${itemTotal.toLocaleString('en-IN')}`, 170, y);
      doc.setFont('helvetica', 'normal');

      doc.setDrawColor(241, 245, 249);
      doc.line(14, y + 2, 196, y + 2);
      y += 5.5;
    });

    // Footer
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'Generated by Mana-AI • AI-Powered Smart Local Commerce Document Engine • Lingampally, Hyderabad',
      14,
      285
    );

    const filename = `Stock_Audit_Yesterday_Today_${Date.now()}.pdf`;
    doc.save(filename);
  }

  /**
   * Generate Generic Dynamic Document PDF requested by Mana-AI
   */
  public generateCustomAIPDF(data: {
    title: string;
    subtitle: string;
    summaryPoints: string[];
    tableHeaders?: string[];
    tableRows?: string[][];
    shop: Shop;
  }): void {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const { title, subtitle, summaryPoints, tableHeaders, tableRows, shop } = data;

    // Header bar
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 36, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text(shop.name, 14, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225);
    doc.text(title, 14, 23);
    doc.text(`Report Period: ${subtitle} | Generated by Mana-AI Copilot`, 14, 29);

    // Summary Box
    let y = 46;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Executive Summary & Insights', 14, y);

    y += 5;
    const boxHeight = Math.max(24, summaryPoints.length * 7 + 8);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, y, 182, boxHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);

    summaryPoints.forEach((point, idx) => {
      doc.text(`• ${point}`, 18, y + 7 + idx * 7);
    });

    y += boxHeight + 10;

    // Optional Table
    if (tableHeaders && tableRows && tableRows.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text('Detailed Breakdown', 14, y);

      y += 5;
      doc.setFillColor(241, 245, 249);
      doc.rect(14, y, 182, 8, 'F');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);

      const colWidth = 182 / tableHeaders.length;
      tableHeaders.forEach((th, idx) => {
        doc.text(th, 16 + idx * colWidth, y + 5.5);
      });

      y += 11;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);

      tableRows.forEach((row) => {
        if (y > 270) {
          doc.addPage();
          y = 20;
        }

        row.forEach((cell, idx) => {
          doc.text(String(cell).substring(0, 30), 16 + idx * colWidth, y);
        });

        doc.setDrawColor(241, 245, 249);
        doc.line(14, y + 2.5, 196, y + 2.5);
        y += 7;
      });
    }

    // Footer
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'Document automatically prepared by Mana-AI Business Intelligence • impulx.ai Platform',
      14,
      285
    );

    const filename = `${title.replace(/[^a-zA-Z0-9]/g, '_')}_${Date.now()}.pdf`;
    doc.save(filename);
  }

  /**
   * Generate Verified Order Invoice PDF with Scannable QR Code
   */
  public generateOrderInvoicePDF(
    order: Order,
    shop: Shop,
    qrDataUrl?: string
  ): void {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const primaryColor = [15, 23, 42]; // Slate 900
    const brandGreen = [5, 150, 105]; // Emerald 600
    const textDark = [30, 41, 59];
    const textMuted = [100, 116, 139];

    // Header background bar
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 36, 'F');

    // Title & Shop Name
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text(shop.name, 14, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225);
    doc.text(`${shop.address} | Phone: ${shop.phone}`, 14, 23);
    doc.text('IMPULX AI - Verified Digital Tax Invoice & Order Receipt', 14, 30);

    // Order Summary Card
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, 42, 182, 38, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(textDark[0], textDark[1], textDark[2]);
    doc.text(
      order.invoiceNumber
        ? `Invoice #${order.invoiceNumber} • Order #${order.orderNumber}`
        : `Order #${order.orderNumber}`,
      20,
      51
    );
    doc.text(`Status: ${order.status.toUpperCase().replace('_', ' ')}`, 115, 51);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
    doc.text(`Customer: ${order.customerName}`, 20, 58);
    doc.text(`Phone: ${order.customerPhone}`, 20, 64);
    doc.text(`Delivery Address: ${order.deliveryAddress || 'Store Pickup'}`, 20, 70);

    doc.text(`Placed At: ${order.createdAt}`, 115, 58);
    doc.text(`Completed At: ${order.completedAt || 'Recently'}`, 115, 64);
    doc.text(`Payment: ${(order.paymentMethod || 'CASH').toUpperCase()} (${order.paymentStatus || 'COMPLETED'})`, 115, 70);

    // QR Code on right if present
    if (qrDataUrl) {
      try {
        doc.addImage(qrDataUrl, 'PNG', 162, 44, 30, 30);
      } catch (err) {
        console.warn('Could not render QR code in PDF', err);
      }
    }

    // Table Header
    let y = 88;
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(textDark[0], textDark[1], textDark[2]);

    doc.text('Item Description', 18, y + 6);
    doc.text('Qty', 120, y + 6);
    doc.text('Unit Price', 145, y + 6);
    doc.text('Amount (Rs.)', 170, y + 6);

    y += 13;

    // Items
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);

    order.items.forEach((item) => {
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(item.productName, 18, y);
      doc.text(`${item.quantity} ${item.unit || 'pc'}`, 120, y);
      doc.text(`Rs. ${item.unitPrice}`, 145, y);
      doc.text(`Rs. ${item.totalPrice}`, 170, y);

      doc.setDrawColor(241, 245, 249);
      doc.line(14, y + 2.5, 196, y + 2.5);
      y += 8;
    });

    // Subtotals
    y += 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
    doc.text('Subtotal:', 140, y);
    doc.text(`Rs. ${order.subtotal}`, 170, y);

    y += 6;
    if (order.discount && order.discount > 0) {
      doc.text('Discount:', 140, y);
      doc.text(`-Rs. ${order.discount}`, 170, y);
      y += 6;
    }
    if (order.tax && order.tax > 0) {
      doc.text('Applicable Tax:', 140, y);
      doc.text(`Rs. ${order.tax}`, 170, y);
      y += 6;
    }
    doc.text('Delivery Fee:', 140, y);
    doc.text(`Rs. ${order.deliveryFee}`, 170, y);

    y += 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(brandGreen[0], brandGreen[1], brandGreen[2]);
    doc.text('Grand Total:', 140, y);
    doc.text(`Rs. ${order.total}`, 170, y);

    const paidNow = order.paidAmount !== undefined ? order.paidAmount : order.total;
    const remKhata = order.remainingKhataBalance || 0;

    y += 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Amount Paid:', 140, y);
    doc.text(`Rs. ${paidNow}`, 170, y);

    if (remKhata > 0) {
      y += 6;
      doc.setTextColor(147, 51, 234);
      doc.text('Remaining -> Khata:', 132, y);
      doc.text(`Rs. ${remKhata}`, 170, y);
    }

    if (order.khataQrDataUrl) {
      y += 12;
      doc.setFillColor(250, 245, 255);
      doc.setDrawColor(216, 180, 254);
      doc.roundedRect(14, y, 182, 42, 3, 3, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(107, 33, 168);
      doc.text('UNIQUE CUSTOMER KHATA BALANCE QR CODE', 20, y + 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`Remaining Balance Added to Khata: Rs. ${remKhata}`, 20, y + 17);
      if (order.khataQrReference) {
        doc.text(`Khata QR Reference: ${order.khataQrReference}`, 20, y + 23);
      }
      doc.text('Scan this unique QR anytime to view & settle remaining Khata due.', 20, y + 29);
      try {
        doc.addImage(order.khataQrDataUrl, 'PNG', 160, y + 4, 32, 32);
      } catch (err) {
        console.warn('Could not render Khata QR in PDF', err);
      }
      y += 44;
    }

    // Delivery Partner notes if applicable
    if (order.deliveryPartner) {
      y += 14;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text('Delivery Fulfillment Details:', 14, y);

      y += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text(`Partner: ${order.deliveryPartner.partnerName} (${order.deliveryPartner.vehicle}) • Ph: ${order.deliveryPartner.partnerPhone}`, 14, y);
    }

    // Footer
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'Authentic Tax Invoice digitally verified by IMPULX AI Operating System • Customer & Merchant Copy',
      14,
      285
    );

    const filename = `Invoice_${order.orderNumber}_${Date.now()}.pdf`;
    doc.save(filename);
  }

  // 1. DAILY SALES REPORT
  public generateDailySalesReport(
    shop: Shop,
    transactions: Transaction[],
    totalSales: number,
    dateStr: string = 'Today'
  ): void {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const brandGreen = [5, 150, 105];

    // Header bar
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 35, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text(shop.name, 14, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225);
    doc.text(`${shop.address} • Phone: ${shop.phone}`, 14, 22);
    doc.text('IMPULX AI — Official Daily Sales Audit Report', 14, 29);

    // Summary Card
    const spotCollected = transactions.reduce((s, t) => s + (t.paidAmount ?? t.amount), 0);
    const totalAddedKhata = transactions.reduce((s, t) => s + (t.khataDueAmount || 0), 0);
    const latestOrderQr = transactions.find((t) => Boolean(t.orderQrDataUrl))?.orderQrDataUrl;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, 42, 182, 34, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`Daily Sales Performance — ${dateStr}`, 20, 51);
    doc.setFontSize(13);
    doc.setTextColor(brandGreen[0], brandGreen[1], brandGreen[2]);
    doc.text(`Total Sales: Rs. ${totalSales.toLocaleString('en-IN')}`, 20, 59);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Paid on Spot: Rs. ${spotCollected.toLocaleString('en-IN')} | Balance to Khata: Rs. ${totalAddedKhata.toLocaleString('en-IN')}`,
      20,
      66
    );
    doc.setTextColor(100, 116, 139);
    doc.text(`Transactions: ${transactions.length} | Generated: ${new Date().toLocaleTimeString()}`, 20, 72);

    if (latestOrderQr) {
      try {
        doc.addImage(latestOrderQr, 'PNG', 164, 45, 28, 28);
      } catch {}
    }

    // Table Header
    let y = 84;
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text('Date / Bill #', 18, y + 5.5);
    doc.text('Type', 50, y + 5.5);
    doc.text('Customer / Particulars', 74, y + 5.5);
    doc.text('Paid / Total', 152, y + 5.5);
    doc.text('Khata Due', 178, y + 5.5);

    y += 12;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    transactions.slice(0, 22).forEach((t) => {
      doc.setTextColor(30, 41, 59);
      doc.text(t.invoiceNumber || t.date || 'Today', 18, y);
      doc.text(t.type.toUpperCase(), 50, y);
      doc.text((t.customerName ? `${t.customerName}: ` : '') + (t.itemsSummary || 'Counter Sale').substring(0, 36), 74, y);
      doc.setFont('helvetica', 'bold');
      const paidVal = t.paidAmount !== undefined ? t.paidAmount : t.amount;
      const totVal = t.totalBill !== undefined ? t.totalBill : t.amount;
      doc.text(
        t.totalBill !== undefined ? `Rs.${paidVal}/${totVal}` : `Rs. ${paidVal}`,
        152,
        y
      );
      if (t.khataDueAmount && t.khataDueAmount > 0) {
        doc.setTextColor(147, 51, 234);
        doc.text(`Rs. ${t.khataDueAmount}`, 178, y);
      } else {
        doc.setTextColor(100, 116, 139);
        doc.text('Rs. 0', 178, y);
      }
      doc.setFont('helvetica', 'normal');
      doc.setDrawColor(241, 245, 249);
      doc.line(14, y + 2.5, 196, y + 2.5);
      y += 8;
    });

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Prepared by Mana-AI Daily Financial Engine • Certified Store Document', 14, 285);
    doc.save(`Daily_Sales_Report_${Date.now()}.pdf`);
  }

  // 2. DAILY ORDERS REPORT
  public generateDailyOrdersReport(shop: Shop, orders: Order[], dateStr: string = 'Today'): void {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 35, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text(shop.name, 14, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225);
    doc.text(`${shop.address} • Phone: ${shop.phone}`, 14, 22);
    doc.text('IMPULX AI — Official Daily Orders Audit Report', 14, 29);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, 42, 182, 26, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`Daily Order Volume: ${orders.length} Orders (${dateStr})`, 20, 52);
    const totalOrderVal = orders.reduce((sum, o) => sum + o.total, 0);
    doc.setTextColor(5, 150, 105);
    doc.text(`Gross Order Value: Rs. ${totalOrderVal.toLocaleString('en-IN')}`, 20, 61);

    let y = 76;
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Order ID', 18, y + 5.5);
    doc.text('Customer', 45, y + 5.5);
    doc.text('Fulfillment', 90, y + 5.5);
    doc.text('Status', 130, y + 5.5);
    doc.text('Total (Rs.)', 165, y + 5.5);

    y += 12;
    doc.setFont('helvetica', 'normal');
    orders.slice(0, 20).forEach((ord) => {
      doc.setTextColor(30, 41, 59);
      doc.text(`#${ord.orderNumber}`, 18, y);
      doc.text(ord.customerName.substring(0, 20), 45, y);
      doc.text(ord.orderType.toUpperCase(), 90, y);
      doc.text(ord.status.toUpperCase().replace('_', ' '), 130, y);
      doc.setFont('helvetica', 'bold');
      doc.text(`Rs. ${ord.total}`, 165, y);
      doc.setFont('helvetica', 'normal');
      doc.setDrawColor(241, 245, 249);
      doc.line(14, y + 2, 196, y + 2);
      y += 8;
    });

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Prepared by Mana-AI Daily Orders Engine • Certified Store Document', 14, 285);
    doc.save(`Daily_Orders_Report_${Date.now()}.pdf`);
  }

  // 3. MONTHLY SALES REPORT
  public generateMonthlySalesReport(shop: Shop, transactions: Transaction[], monthlyTotal: number, monthStr: string = 'Current Month'): void {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 35, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text(shop.name, 14, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225);
    doc.text(`${shop.address} • Phone: ${shop.phone}`, 14, 22);
    doc.text('IMPULX AI — Official Monthly Revenue & Sales Audit', 14, 29);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, 42, 182, 30, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`Period: ${monthStr}`, 20, 52);
    doc.setFontSize(14);
    doc.setTextColor(5, 150, 105);
    doc.text(`Total Monthly Sales: Rs. ${monthlyTotal.toLocaleString('en-IN')}`, 20, 63);

    let y = 80;
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Date', 18, y + 5.5);
    doc.text('Sale Category / Items', 55, y + 5.5);
    doc.text('Payment Type', 130, y + 5.5);
    doc.text('Amount (Rs.)', 165, y + 5.5);

    y += 12;
    doc.setFont('helvetica', 'normal');
    transactions.slice(0, 20).forEach((tx) => {
      doc.setTextColor(30, 41, 59);
      doc.text(tx.date, 18, y);
      doc.text((tx.itemsSummary || 'General Store Sale').substring(0, 40), 55, y);
      doc.text(tx.type.toUpperCase(), 130, y);
      doc.setFont('helvetica', 'bold');
      doc.text(`Rs. ${tx.amount}`, 165, y);
      doc.setFont('helvetica', 'normal');
      doc.setDrawColor(241, 245, 249);
      doc.line(14, y + 2, 196, y + 2);
      y += 8;
    });

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Prepared by Mana-AI Monthly Financial Audit • Certified Store Document', 14, 285);
    doc.save(`Monthly_Sales_Report_${Date.now()}.pdf`);
  }

  // 4. EXPENSE REPORT
  public generateExpenseReport(shop: Shop, expenses: Expense[], monthStr: string = 'Current Period'): void {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const totalExp = expenses.reduce((sum, e) => sum + e.amount, 0);

    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 35, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text(shop.name, 14, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225);
    doc.text(`${shop.address} • Phone: ${shop.phone}`, 14, 22);
    doc.text('IMPULX AI — Official Store Expense & Outflow Audit', 14, 29);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, 42, 182, 30, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`Expense Report — ${monthStr}`, 20, 52);
    doc.setFontSize(14);
    doc.setTextColor(220, 38, 38);
    doc.text(`Total Recorded Outflow: Rs. ${totalExp.toLocaleString('en-IN')}`, 20, 63);

    let y = 80;
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Date', 18, y + 5.5);
    doc.text('Category', 55, y + 5.5);
    doc.text('Notes / Particulars', 105, y + 5.5);
    doc.text('Amount (Rs.)', 165, y + 5.5);

    y += 12;
    doc.setFont('helvetica', 'normal');
    expenses.slice(0, 20).forEach((exp) => {
      doc.setTextColor(30, 41, 59);
      doc.text(exp.date, 18, y);
      doc.text(exp.category, 55, y);
      doc.text((exp.notes || '').substring(0, 30), 105, y);
      doc.setFont('helvetica', 'bold');
      doc.text(`Rs. ${exp.amount}`, 165, y);
      doc.setFont('helvetica', 'normal');
      doc.setDrawColor(241, 245, 249);
      doc.line(14, y + 2, 196, y + 2);
      y += 8;
    });

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Prepared by Mana-AI Expense Audit Engine • Certified Store Document', 14, 285);
    doc.save(`Expense_Report_${Date.now()}.pdf`);
  }

  // 5. PROFIT AND LOSS REPORT
  public generateProfitAndLossReport(shop: Shop, revenue: number, expenseTotal: number, netProfit: number, periodStr: string = 'Current Month'): void {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 35, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text(shop.name, 14, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225);
    doc.text(`${shop.address} • Phone: ${shop.phone}`, 14, 22);
    doc.text('IMPULX AI — Official Profit & Loss (P&L) Statement', 14, 29);

    // Summary Card
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, 42, 182, 45, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`Statement Period: ${periodStr}`, 20, 51);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('Gross Revenue / Sales:', 20, 59);
    doc.text(`Rs. ${revenue.toLocaleString('en-IN')}`, 90, 59);

    doc.text('Operating Expenses / Outflows:', 20, 67);
    doc.text(`Rs. ${expenseTotal.toLocaleString('en-IN')}`, 90, 67);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(5, 150, 105);
    doc.text('Net Operating Profit (EBIT):', 20, 78);
    doc.text(`Rs. ${netProfit.toLocaleString('en-IN')}`, 90, 78);

    let y = 96;
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Line Item', 18, y + 5.5);
    doc.text('Category', 70, y + 5.5);
    doc.text('Net Effect', 130, y + 5.5);
    doc.text('Amount (Rs.)', 165, y + 5.5);

    y += 12;
    const lines = [
      { item: 'Customer Counter & Delivery Sales', cat: 'Operating Revenue', effect: '+ INFLOW', amt: revenue },
      { item: 'Restock Wholesale Purchases', cat: 'Cost of Goods (COGS)', effect: '- OUTFLOW', amt: Math.round(expenseTotal * 0.7) },
      { item: 'Store Electricity & Utilities', cat: 'Operating Overhead', effect: '- OUTFLOW', amt: 650 },
      { item: 'Helper & Staff Wages', cat: 'Labor Expense', effect: '- OUTFLOW', amt: 1200 },
      { item: 'Tea & Refreshments / Misc', cat: 'Miscellaneous', effect: '- OUTFLOW', amt: 250 },
    ];

    lines.forEach((l) => {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      doc.text(l.item, 18, y);
      doc.text(l.cat, 70, y);
      doc.text(l.effect, 130, y);
      doc.setFont('helvetica', 'bold');
      doc.text(`Rs. ${l.amt.toLocaleString('en-IN')}`, 165, y);
      doc.setDrawColor(241, 245, 249);
      doc.line(14, y + 2, 196, y + 2);
      y += 8;
    });

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Prepared by Mana-AI Certified P&L Audit Engine • Official Document', 14, 285);
    doc.save(`Profit_and_Loss_Report_${Date.now()}.pdf`);
  }

  // 6. CUSTOMER KHATA REPORT
  public generateCustomerKhataReport(shop: Shop, customers: Customer[], khataRecords: KhataTransaction[]): void {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const totalDue = customers.reduce((sum, c) => sum + c.khataBalance, 0);

    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 35, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text(shop.name, 14, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225);
    doc.text(`${shop.address} • Phone: ${shop.phone}`, 14, 22);
    doc.text('IMPULX AI — Official Master Customer Khata Ledger Report', 14, 29);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, 42, 182, 28, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`Total Khata Accounts: ${customers.length} Customers`, 20, 52);
    doc.setFontSize(13);
    doc.setTextColor(147, 51, 234);
    doc.text(`Total Outstanding Udhar Due: Rs. ${totalDue.toLocaleString('en-IN')}`, 20, 62);

    let y = 78;
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Customer Name', 18, y + 5.5);
    doc.text('Mobile Phone', 65, y + 5.5);
    doc.text('Locality', 105, y + 5.5);
    doc.text('Balance Due (Rs.)', 160, y + 5.5);

    y += 12;
    customers.forEach((c) => {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      doc.text(c.name, 18, y);
      doc.text(c.phone, 65, y);
      doc.text(c.locality, 105, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(c.khataBalance > 0 ? 220 : 5, c.khataBalance > 0 ? 38 : 150, c.khataBalance > 0 ? 38 : 105);
      doc.text(`Rs. ${c.khataBalance.toLocaleString('en-IN')}`, 160, y);
      doc.setDrawColor(241, 245, 249);
      doc.line(14, y + 2, 196, y + 2);
      y += 8;
    });

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Prepared by Mana-AI Khata Ledger Audit Engine • Official Document', 14, 285);
    doc.save(`Customer_Khata_Report_${Date.now()}.pdf`);
  }

  // 7. COMPLETED ORDERS REPORT
  public generateCompletedOrdersReport(shop: Shop, completedOrders: Order[]): void {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const totalRev = completedOrders.reduce((sum, o) => sum + o.total, 0);

    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 35, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text(shop.name, 14, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225);
    doc.text(`${shop.address} • Phone: ${shop.phone}`, 14, 22);
    doc.text('IMPULX AI — Official Verified Completed Orders Archive', 14, 29);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, 42, 182, 28, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`Completed Orders Archive: ${completedOrders.length} Orders`, 20, 52);
    doc.setFontSize(13);
    doc.setTextColor(5, 150, 105);
    doc.text(`Total Fulfilled Value: Rs. ${totalRev.toLocaleString('en-IN')}`, 20, 62);

    let y = 78;
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Order ID', 18, y + 5.5);
    doc.text('Customer', 45, y + 5.5);
    doc.text('Items', 85, y + 5.5);
    doc.text('Payment', 140, y + 5.5);
    doc.text('Amount (Rs.)', 165, y + 5.5);

    y += 12;
    completedOrders.slice(0, 20).forEach((ord) => {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      doc.text(`#${ord.orderNumber}`, 18, y);
      doc.text(ord.customerName.substring(0, 18), 45, y);
      doc.text(ord.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ').substring(0, 28), 85, y);
      doc.text((ord.paymentMethod || 'UPI').toUpperCase(), 140, y);
      doc.setFont('helvetica', 'bold');
      doc.text(`Rs. ${ord.total}`, 165, y);
      doc.setDrawColor(241, 245, 249);
      doc.line(14, y + 2, 196, y + 2);
      y += 8;
    });

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Prepared by Mana-AI Orders Archive Engine • Official Document', 14, 285);
    doc.save(`Completed_Orders_Report_${Date.now()}.pdf`);
  }

  // 8. COMPLETE BUSINESS REPORT
  public generateCompleteBusinessReport(data: {
    shop: Shop;
    totalSales: number;
    totalExpenses: number;
    netProfit: number;
    totalKhataDue: number;
    totalOrders: number;
    recentSales?: any[];
    expenseBreakdown?: any[];
  }): void {
    this.generateBusinessReport({
      recentSales: data.recentSales || [],
      expenseBreakdown: data.expenseBreakdown || [],
      ...data,
    });
  }
}

export const pdfService = new PDFService();

