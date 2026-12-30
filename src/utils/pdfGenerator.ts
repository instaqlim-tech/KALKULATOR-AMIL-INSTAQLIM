import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ORG_NAME,
  RECEIPT_HEADER_ORG,
  RECEIPT_PHONE,
  RECEIPT_SUBTITLE,
} from '../constants';
import type { CommissionRecord, PayerReceiptRecord } from '../types';
import {
  formatDisplayDateTime,
  formatRM,
  numberToMalayWords,
} from './formatters';

/** 80mm Thermal Counter Receipt PDF (preserving original counter receipt format) */
export function exportThermalReceiptPDF(receipt: PayerReceiptRecord): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, 195],
  });

  let y = 10;
  const centerX = 40;

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(RECEIPT_HEADER_ORG, centerX, y, { align: 'center' });
  y += 5;

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(RECEIPT_SUBTITLE, centerX, y, { align: 'center' });
  y += 4;
  doc.text(`Tel: ${RECEIPT_PHONE}`, centerX, y, { align: 'center' });
  y += 7;

  doc.setLineWidth(0.5);
  doc.line(5, y, 75, y);
  y += 5;

  doc.setFontSize(8);
  doc.text(`No Resit: ${receipt.receiptNo}`, 5, y);
  y += 4;
  doc.text(`Tarikh: ${formatDisplayDateTime(receipt.timestamp)}`, 5, y);
  y += 4;
  doc.text(`Status: ${receipt.status}`, 5, y);
  y += 6;

  doc.setLineWidth(0.2);
  doc.line(5, y, 75, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.text('MAKLUMAT PEMBAYAR:', 5, y);
  doc.setFont('helvetica', 'normal');
  y += 4.5;

  const splitNama = doc.splitTextToSize(receipt.nama || '-', 70);
  doc.text(splitNama, 5, y);
  y += splitNama.length * 3.8;

  if (receipt.alamat) {
    const splitAlamat = doc.splitTextToSize(receipt.alamat, 70);
    doc.text(splitAlamat, 5, y);
    y += splitAlamat.length * 3.5;
  }

  doc.text(`No KP: ${receipt.noKp || '-'}`, 5, y);
  y += 4;
  doc.text(`Tel: ${receipt.noHp || '-'}`, 5, y);
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.text(`JENIS: ${receipt.jenisZakat || '-'}`, 5, y);
  doc.setFont('helvetica', 'normal');
  y += 5;

  doc.setLineWidth(0.5);
  doc.line(5, y, 75, y);
  y += 6;

  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`JUMLAH: ${formatRM(receipt.jumlahBayaran)}`, 5, y);
  y += 5;

  doc.setFontSize(7);
  doc.setFont('helvetica', 'italic');
  const wordsLines = doc.splitTextToSize(`(${numberToMalayWords(receipt.jumlahBayaran)})`, 70);
  doc.text(wordsLines, 5, y);
  y += wordsLines.length * 3.5 + 4;

  doc.setLineWidth(0.2);
  doc.line(5, y, 75, y);
  y += 5;

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text('Pegawai Bertugas:', 5, y);
  y += 4;
  doc.setFont('helvetica', 'bold');
  doc.text(receipt.pegawai || '-', 5, y);
  y += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.text('Resit ini adalah notifikasi janaan komputer.', centerX, y, { align: 'center' });
  y += 3.2;
  doc.text('Resit Rasmi akan dikeluarkan setelah pengesahan.', centerX, y, { align: 'center' });
  y += 3.2;
  doc.text('Sila hubungi no. di atas untuk pertanyaan.', centerX, y, { align: 'center' });
  y += 3.2;
  doc.text('Terima kasih atas sumbangan zakat anda.', centerX, y, { align: 'center' });

  const safeName = (receipt.nama || 'Pembayar').replace(/[^a-zA-Z0-9]/g, '_');
  doc.save(`Resit_Terma_${receipt.receiptNo}_${safeName}.pdf`);
}

/** Formal A4 Digital Receipt PDF for payer filing & tax reference */
export function exportA4ReceiptPDF(receipt: PayerReceiptRecord): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  // Top Header Band
  doc.setFillColor(4, 120, 87);
  doc.rect(0, 0, 210, 34, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(RECEIPT_HEADER_ORG, 16, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`${RECEIPT_SUBTITLE} · ${ORG_NAME}`, 16, 23);
  doc.text(`Telefon: ${RECEIPT_PHONE} · Emel: amil.instaqlim@gmail.com`, 16, 28.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('RESIT DIGITAL ZAKAT', 194, 16, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`No. Resit: ${receipt.receiptNo}`, 194, 23, { align: 'right' });
  doc.text(`Status: ${receipt.status}`, 194, 28.5, { align: 'right' });

  // Reset dark ink
  doc.setTextColor(15, 23, 42);

  // Meta Info Row
  let y = 46;
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('TARIKH & MASA TRANSAKSI', 16, y);
  doc.text('PEGAWAI / AMIL BERTUGAS', 115, y);

  y += 5.5;
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.text(formatDisplayDateTime(receipt.timestamp), 16, y);
  doc.text(receipt.pegawai || '-', 115, y);

  y += 10;
  doc.setDrawColor(226, 232, 240);
  doc.line(16, y, 194, y);
  y += 10;

  // Payer Details Box
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('MAKLUMAT PEMBAYAR ZAKAT', 16, y);
  y += 7;

  const payerRows: [string, string][] = [
    ['Nama Penuh', receipt.nama || '-'],
    ['No. Kad Pengenalan', receipt.noKp || '-'],
    ['No. Telefon', receipt.noHp || '-'],
    ['Alamat', receipt.alamat || '-'],
    ['Emel', receipt.email || '-'],
  ];

  autoTable(doc, {
    startY: y,
    margin: { left: 16, right: 16 },
    theme: 'plain',
    styles: {
      fontSize: 10,
      cellPadding: { top: 2.5, bottom: 2.5, left: 0, right: 4 },
      textColor: [15, 23, 42],
    },
    columnStyles: {
      0: { cellWidth: 48, fontStyle: 'bold', textColor: [71, 85, 105] },
      1: { cellWidth: 'auto' },
    },
    body: payerRows,
  });

  const afterPayerY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;

  // Payment Breakdown Table
  autoTable(doc, {
    startY: afterPayerY,
    margin: { left: 16, right: 16 },
    head: [['Perkara / Jenis Sumbangan', 'Rujukan Bukti', 'Jumlah (RM)']],
    body: [
      [
        receipt.jenisZakat || 'Zakat',
        receipt.namaFail || 'Bayaran Kaunter / Talian',
        formatRM(receipt.jumlahBayaran),
      ],
    ],
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 9.5,
    },
    bodyStyles: {
      fontSize: 10.5,
      textColor: [15, 23, 42],
      cellPadding: 5,
    },
    columnStyles: {
      2: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const afterPaymentY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Amount Summary Box
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(16, afterPaymentY, 178, 24, 2, 2, 'FD');

  doc.setFontSize(9);
  doc.setTextColor(4, 120, 87);
  doc.setFont('helvetica', 'bold');
  doc.text('JUMLAH BAYARAN DITERIMA', 22, afterPaymentY + 8);

  doc.setFontSize(16);
  doc.text(formatRM(receipt.jumlahBayaran), 188, afterPaymentY + 10, { align: 'right' });

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(6, 95, 70);
  const words = doc.splitTextToSize(
    `Ringgit Malaysia: ${numberToMalayWords(receipt.jumlahBayaran)}`,
    166
  );
  doc.text(words, 22, afterPaymentY + 16.5);

  // Verification note
  let footerY = afterPaymentY + 38;
  if (receipt.catatanPengesahan) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text('Catatan Pengesahan:', 16, footerY);
    doc.setFont('helvetica', 'normal');
    doc.text(receipt.catatanPengesahan, 52, footerY);
    footerY += 10;
  }

  doc.setDrawColor(226, 232, 240);
  doc.line(16, footerY, 194, footerY);
  footerY += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Dokumen ini adalah resit digital janaan komputer Sistem Rekod Amil YPJN - INSTAQLIM dan tidak memerlukan tandatangan fizikal.',
    16,
    footerY
  );
  footerY += 5;
  doc.text(
    `Resit rasmi penuh akan dikeluarkan selepas pengesahan pihak pentadbiran. Sebarang pertanyaan sila hubungi ${RECEIPT_PHONE}.`,
    16,
    footerY
  );

  const safeName = (receipt.nama || 'Pembayar').replace(/[^a-zA-Z0-9]/g, '_');
  doc.save(`Resit_Rasmi_A4_${receipt.receiptNo}_${safeName}.pdf`);
}

/** Export Admin Commission Ledger to Landscape A4 PDF */
export function exportCommissionLedgerPDF(
  records: CommissionRecord[],
  filterSummary: string
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const generatedAt = formatDisplayDateTime(new Date().toISOString());

  const totalKutipan = records.reduce((s, r) => s + r.amount, 0);
  const totalKomisyen = records.reduce((s, r) => s + r.totalCommission, 0);
  const totalResit = records.reduce((s, r) => s + r.receiptCount, 0);

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`LAPORAN REKOD KUTIPAN & KOMISYEN AMIL — ${ORG_NAME}`, 14, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Dijana pada: ${generatedAt}  |  Penapis: ${filterSummary}`, 14, 19.5);

  // KPI strip
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`Jumlah Rekod: ${records.length}`, 14, 34);
  doc.text(`Jumlah Kutipan: ${formatRM(totalKutipan)}`, 75, 34);
  doc.text(`Jumlah Komisyen: ${formatRM(totalKomisyen)}`, 155, 34);
  doc.text(`Bilangan Resit: ${totalResit}`, 235, 34);

  autoTable(doc, {
    startY: 39,
    margin: { left: 14, right: 14 },
    head: [
      [
        'Tarikh',
        'Pegawai / Amil',
        'Kategori',
        'Lokasi',
        'Kutipan (RM)',
        'Asas (RM)',
        'Resit',
        'Upah Resit',
        'Jumlah Komisyen',
        'Catatan',
      ],
    ],
    body: records.map((r) => [
      formatDisplayDateTime(r.timestamp),
      r.picName,
      r.category,
      r.location,
      formatRM(r.amount),
      formatRM(r.baseCommission),
      `${r.receiptCount}${r.isAdditionalData ? ' (+Data)' : ''}`,
      formatRM(r.receiptFee),
      formatRM(r.totalCommission),
      r.notes || '-',
    ]),
    headStyles: {
      fillColor: [4, 120, 87],
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [30, 41, 59],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'center' },
      7: { halign: 'right' },
      8: { halign: 'right', fontStyle: 'bold', textColor: [4, 120, 87] },
    },
  });

  doc.save(`Laporan_Komisyen_Amil_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/** Export Admin Payer / Digital Receipt Directory to Landscape A4 PDF */
export function exportPayersLedgerPDF(
  records: PayerReceiptRecord[],
  filterSummary: string
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const generatedAt = formatDisplayDateTime(new Date().toISOString());
  const totalBayaran = records.reduce((s, r) => s + r.jumlahBayaran, 0);

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`LAPORAN DATA PEMBAYAR & RESIT DIGITAL — ${ORG_NAME}`, 14, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Dijana pada: ${generatedAt}  |  Penapis: ${filterSummary}`, 14, 19.5);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`Jumlah Pembayar: ${records.length}`, 14, 34);
  doc.text(`Jumlah Sumbangan: ${formatRM(totalBayaran)}`, 95, 34);

  autoTable(doc, {
    startY: 39,
    margin: { left: 14, right: 14 },
    head: [
      [
        'No. Resit',
        'Tarikh',
        'Nama Pembayar',
        'No. KP',
        'No. HP',
        'Jenis Zakat',
        'Pegawai',
        'Jumlah (RM)',
        'Status',
      ],
    ],
    body: records.map((r) => [
      r.receiptNo,
      formatDisplayDateTime(r.timestamp),
      r.nama,
      r.noKp || '-',
      r.noHp || '-',
      r.jenisZakat,
      r.pegawai,
      formatRM(r.jumlahBayaran),
      r.status,
    ]),
    headStyles: {
      fillColor: [4, 120, 87],
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [30, 41, 59],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      7: { halign: 'right', fontStyle: 'bold', textColor: [4, 120, 87] },
    },
  });

  doc.save(`Laporan_Data_Pembayar_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/** Export Executive Analytics Report PDF */
export function exportAnalyticsReportPDF(params: {
  commissions: CommissionRecord[];
  payers: PayerReceiptRecord[];
  byOfficer: { name: string; kutipan: number; komisyen: number; rekod: number }[];
  byLocation: { name: string; kutipan: number; rekod: number }[];
  byZakatType: { name: string; jumlah: number; bil: number }[];
  filterSummary?: string;
}): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const generatedAt = formatDisplayDateTime(new Date().toISOString());

  const totalKutipan = params.commissions.reduce((s, r) => s + r.amount, 0);
  const totalKomisyen = params.commissions.reduce((s, r) => s + r.totalCommission, 0);
  const totalPayerAmount = params.payers.reduce((s, r) => s + r.jumlahBayaran, 0);
  const verifiedCount = params.payers.filter((p) => p.status === 'Disahkan').length;

  doc.setFillColor(4, 120, 87);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14.5);
  doc.text(`LAPORAN ANALITIK EKSEKUTIF — ${ORG_NAME}`, 14, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(`Dijana pada: ${generatedAt}`, 14, 19);
  doc.text(
    `Skop / Penapis: ${params.filterSummary || 'Semua Rekod'}`,
    14,
    25.5
  );

  autoTable(doc, {
    startY: 38,
    margin: { left: 14, right: 14 },
    head: [['Metrik Utama', 'Nilai']],
    body: [
      ['Jumlah Kutipan Amil (Tab Komisyen)', formatRM(totalKutipan)],
      ['Jumlah Komisyen & Upah Resit', formatRM(totalKomisyen)],
      ['Bilangan Rekod Kutipan Amil', `${params.commissions.length} rekod`],
      ['Jumlah Bayaran Direkod (Tab Pembayar)', formatRM(totalPayerAmount)],
      ['Bilangan Resit Digital (Disahkan / Jumlah)', `${verifiedCount} / ${params.payers.length} resit`],
    ],
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 9.5 },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
  });

  const y1 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Prestasi Mengikut Pegawai / Amil', 14, y1);

  autoTable(doc, {
    startY: y1 + 3,
    margin: { left: 14, right: 14 },
    head: [['Pegawai / Amil', 'Bil. Rekod', 'Jumlah Kutipan (RM)', 'Jumlah Komisyen (RM)']],
    body:
      params.byOfficer.length > 0
        ? params.byOfficer.map((o) => [
            o.name,
            String(o.rekod),
            formatRM(o.kutipan),
            formatRM(o.komisyen),
          ])
        : [['Tiada data', '-', '-', '-']],
    headStyles: { fillColor: [4, 120, 87], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const y2 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Pecahan Mengikut Lokasi Pembayaran', 14, y2);

  autoTable(doc, {
    startY: y2 + 3,
    margin: { left: 14, right: 14 },
    head: [['Lokasi Pembayaran', 'Bil. Rekod', 'Jumlah Kutipan (RM)']],
    body:
      params.byLocation.length > 0
        ? params.byLocation.map((l) => [l.name, String(l.rekod), formatRM(l.kutipan)])
        : [['Tiada data', '-', '-']],
    headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    columnStyles: { 1: { halign: 'center' }, 2: { halign: 'right', fontStyle: 'bold' } },
  });

  if (params.byZakatType.length > 0) {
    const y3 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Pecahan Mengikut Jenis Zakat (Data Pembayar)', 14, y3);

    autoTable(doc, {
      startY: y3 + 3,
      margin: { left: 14, right: 14 },
      head: [['Jenis Zakat / Sumbangan', 'Bil. Pembayar', 'Jumlah Bayaran (RM)']],
      body: params.byZakatType.map((z) => [z.name, String(z.bil), formatRM(z.jumlah)]),
      headStyles: { fillColor: [4, 120, 87], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5 },
      columnStyles: { 1: { halign: 'center' }, 2: { halign: 'right', fontStyle: 'bold' } },
    });
  }

  doc.save(`Laporan_Analitik_Amil_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/** Export Admin Payer Contact Directory (Nama Penuh, No HP, No KP, Email only) to Portrait A4 PDF */
export function exportPayerContactsPDF(
  records: PayerReceiptRecord[],
  filterSummary: string
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const generatedAt = formatDisplayDateTime(new Date().toISOString());

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(`SENARAI DATA PEMBAYAR — ${ORG_NAME}`, 14, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Dijana pada: ${generatedAt}  |  Penapis: ${filterSummary}`, 14, 19.5);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`Jumlah Rekod Dipaparkan: ${records.length}`, 14, 34);

  autoTable(doc, {
    startY: 39,
    margin: { left: 14, right: 14 },
    head: [['Bil.', 'Nama Penuh', 'No. HP', 'No. KP', 'Emel']],
    body: records.map((r, idx) => [
      String(idx + 1),
      r.nama || '-',
      r.noHp || '-',
      r.noKp || '-',
      r.email || '-',
    ]),
    headStyles: {
      fillColor: [4, 120, 87],
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8.2,
      textColor: [30, 41, 59],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      2: { cellWidth: 32 },
      3: { cellWidth: 36 },
    },
  });

  doc.save(`Senarai_Data_Pembayar_${new Date().toISOString().slice(0, 10)}.pdf`);
}
