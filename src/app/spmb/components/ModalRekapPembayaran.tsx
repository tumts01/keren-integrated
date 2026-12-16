'use client';

import React, { useState, useMemo, useRef } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import Swal from 'sweetalert2';

interface ModalRekapPembayaranProps {
  isOpen: boolean;
  onClose: () => void;
  data: any[];
}

export default function ModalRekapPembayaran({
  isOpen,
  onClose,
  data
}: ModalRekapPembayaranProps) {
  const printIframeRef = useRef<HTMLIFrameElement | null>(null);

  // Helper date preset strings
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const startOfMonthStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  }, []);
  const currentMonthLabel = useMemo(() => {
    const d = new Date();
    const bulanPendek = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return `${bulanPendek[d.getMonth()]} ${d.getFullYear()}`;
  }, []);
  const sevenDaysAgoStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().split('T')[0];
  }, []);
  const thirtyDaysAgoStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  }, []);

  // Filter States
  const [startDate, setStartDate] = useState<string>(startOfMonthStr);
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [selectedJalur, setSelectedJalur] = useState<string>('semua');
  const [selectedMetode, setSelectedMetode] = useState<string>('semua');
  const [selectedStatus, setSelectedStatus] = useState<string>('semua'); // 'semua' | 'lunas' | 'cicilan'
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [groupMode, setGroupMode] = useState<'per_siswa' | 'per_transaksi'>('per_siswa');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isGeneratingExcel, setIsGeneratingExcel] = useState(false);

  // Helpers
  const formatRupiah = (num: number) => {
    return (num || 0).toLocaleString('id-ID');
  };

  const formatTanggalIndo = (dateStr: string) => {
    if (!dateStr) return '-';
    const clean = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
    const parts = clean.split('-');
    if (parts.length === 3) {
      const y = parts[0];
      const m = parseInt(parts[1], 10);
      const d = parseInt(parts[2], 10);
      const bulan = [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
      ];
      return `${d} ${bulan[m - 1] || ''} ${y}`;
    }
    return dateStr;
  };

  const getCleanDate = (val: string): string => {
    if (!val) return '';
    const s = String(val).trim();
    if (s.includes('T')) return s.split('T')[0];
    if (s.match(/^\d{4}-\d{2}-\d{2}/)) return s.substring(0, 10);
    const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (dmy) {
      return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    }
    return s;
  };

  // Extract all payment transactions based on filters
  const processedPayments = useMemo(() => {
    const list: any[] = [];

    data.forEach(item => {
      const dibayar = Number(item.nominalDibayarDaftarUlang || 0);
      if (dibayar <= 0) return; // hanya yang sudah ada uang masuk

      const biaya = item.biayaDaftarUlang !== undefined && item.biayaDaftarUlang !== ''
        ? Number(item.biayaDaftarUlang)
        : 4500000;
      const potongan = Number(item.potonganDaftarUlang || 0);
      const tagihan = Math.max(0, biaya - potongan);
      const sisa = Math.max(0, tagihan - dibayar);

      let statusBayar = 'cicilan';
      if (dibayar >= tagihan && tagihan > 0) {
        statusBayar = 'lunas';
      }

      // Filter Jalur
      if (selectedJalur !== 'semua' && (item.jalurPendaftaran || '').toLowerCase() !== selectedJalur.toLowerCase()) {
        return;
      }

      // Filter Status
      if (selectedStatus !== 'semua' && statusBayar !== selectedStatus) {
        return;
      }

      // Filter Metode
      const studentMetode = (item.metodeBayarDaftarUlang || 'transfer').toLowerCase();
      if (selectedMetode !== 'semua' && studentMetode !== selectedMetode.toLowerCase()) {
        return;
      }

      const riwayat = Array.isArray(item.riwayatBuktiDaftarUlang) && item.riwayatBuktiDaftarUlang.length > 0
        ? item.riwayatBuktiDaftarUlang
        : [];

      // MODE 1: PER SISWA (Default)
      if (groupMode === 'per_siswa') {
        let tgl = getCleanDate(item.tglBayarDaftarUlang);
        if (!tgl && riwayat.length > 0) {
          tgl = getCleanDate(riwayat[riwayat.length - 1].waktu);
        }
        if (!tgl && item.timestamp) {
          tgl = getCleanDate(item.timestamp);
        }
        if (!tgl) {
          tgl = todayStr;
        }

        // Cek range tanggal
        if (startDate && tgl < startDate) return;
        if (endDate && tgl > endDate) return;

        list.push({
          id: `siswa_${item.rowNumber || item.id}`,
          rowNumber: item.rowNumber,
          nomorPendaftaran: item.nomorPendaftaran || '-',
          namaLengkap: item.namaLengkap || '-',
          jalurPendaftaran: item.jalurPendaftaran || 'Reguler',
          asalSekolah: item.asalSekolah || '-',
          tanggalBayar: tgl,
          metodeBayar: item.metodeBayarDaftarUlang || 'Transfer',
          nominalMasuk: dibayar,
          tagihan,
          sisa,
          statusBayar,
          keterangan: riwayat.length > 1 ? `${riwayat.length}x Cicilan` : (item.catatanDaftarUlang || 'Daftar Ulang')
        });
      }
      // MODE 2: PER TRANSAKSI / RIWAYAT ANGSURAN
      else {
        if (riwayat.length > 0) {
          riwayat.forEach((r: any, idx: number) => {
            let tgl = getCleanDate(r.waktu) || getCleanDate(item.tglBayarDaftarUlang) || todayStr;
            if (startDate && tgl < startDate) return;
            if (endDate && tgl > endDate) return;

            const nom = Number(r.nominal) > 0 ? Number(r.nominal) : (idx === riwayat.length - 1 ? dibayar : 0);

            list.push({
              id: `trans_${item.rowNumber}_${idx}`,
              rowNumber: item.rowNumber,
              nomorPendaftaran: item.nomorPendaftaran || '-',
              namaLengkap: item.namaLengkap || '-',
              jalurPendaftaran: item.jalurPendaftaran || 'Reguler',
              asalSekolah: item.asalSekolah || '-',
              tanggalBayar: tgl,
              metodeBayar: item.metodeBayarDaftarUlang || 'Transfer',
              nominalMasuk: nom > 0 ? nom : dibayar,
              tagihan,
              sisa,
              statusBayar,
              keterangan: r.keterangan || `Angsuran ke-${r.ke || idx + 1}`
            });
          });
        } else {
          let tgl = getCleanDate(item.tglBayarDaftarUlang) || getCleanDate(item.timestamp) || todayStr;
          if (startDate && tgl < startDate) return;
          if (endDate && tgl > endDate) return;

          list.push({
            id: `siswa_${item.rowNumber || item.id}`,
            rowNumber: item.rowNumber,
            nomorPendaftaran: item.nomorPendaftaran || '-',
            namaLengkap: item.namaLengkap || '-',
            jalurPendaftaran: item.jalurPendaftaran || 'Reguler',
            asalSekolah: item.asalSekolah || '-',
            tanggalBayar: tgl,
            metodeBayar: item.metodeBayarDaftarUlang || 'Transfer',
            nominalMasuk: dibayar,
            tagihan,
            sisa,
            statusBayar,
            keterangan: item.catatanDaftarUlang || 'Daftar Ulang'
          });
        }
      }
    });

    // Urutkan berdasarkan tanggal terbaru lalu nama
    return list.sort((a, b) => {
      const cmpDate = (b.tanggalBayar || '').localeCompare(a.tanggalBayar || '');
      if (cmpDate !== 0) return cmpDate;
      return (a.namaLengkap || '').localeCompare(b.namaLengkap || '');
    });
  }, [data, startDate, endDate, selectedJalur, selectedMetode, selectedStatus, groupMode, todayStr]);

  // Summary Metrics
  const summary = useMemo(() => {
    let totalNominal = 0;
    let countLunas = 0;
    let countCicilan = 0;
    let countTransfer = 0;
    let countTunai = 0;

    processedPayments.forEach(p => {
      totalNominal += p.nominalMasuk;
      if (p.statusBayar === 'lunas') countLunas++;
      else countCicilan++;

      const m = (p.metodeBayar || '').toLowerCase();
      if (m.includes('tunai') || m.includes('cash')) countTunai++;
      else countTransfer++;
    });

    return {
      totalNominal,
      countTransaksi: processedPayments.length,
      countLunas,
      countCicilan,
      countTransfer,
      countTunai
    };
  }, [processedPayments]);

  if (!isOpen) return null;

  // Preset Handlers
  const handlePreset = (type: 'today' | '7days' | '30days' | 'this_month' | 'all') => {
    if (type === 'today') {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (type === '7days') {
      setStartDate(sevenDaysAgoStr);
      setEndDate(todayStr);
    } else if (type === '30days') {
      setStartDate(thirtyDaysAgoStr);
      setEndDate(todayStr);
    } else if (type === 'this_month') {
      setStartDate(startOfMonthStr);
      setEndDate(todayStr);
    } else if (type === 'all') {
      setStartDate('');
      setEndDate('');
    }
  };

  // Generate Modern HTML for printing
  const getDocumentHtml = () => {
    const periodeLabel = startDate && endDate
      ? `${formatTanggalIndo(startDate)} s/d ${formatTanggalIndo(endDate)}`
      : startDate
      ? `Mulai ${formatTanggalIndo(startDate)}`
      : endDate
      ? `Sampai ${formatTanggalIndo(endDate)}`
      : 'Semua Periode Pendaftaran';

    const tglCetak = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
    const jamCetak = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit'
    });

    const isLandscape = orientation === 'landscape';

    return `
      <!DOCTYPE html>
      <html lang="id">
      <head>
        <meta charset="utf-8" />
        <title>Rekap Pembayaran Masuk SPMB</title>
        <style>
          @page {
            size: A4 ${isLandscape ? 'landscape' : 'portrait'};
            margin: ${isLandscape ? '16mm 20mm 16mm 20mm' : '18mm 16mm 18mm 16mm'};
          }
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            color: #0f172a;
            background: #ffffff;
            margin: 0;
            padding: 8px 12px;
            font-size: 11px;
            line-height: 1.5;
          }
          
          /* HEADER MODERN BERSIH & TIDAK MEPET */
          .doc-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            border-bottom: 2.5px solid #059669;
            padding-bottom: 14px;
            margin-bottom: 20px;
          }
          .doc-header-left {
            display: flex;
            align-items: center;
            gap: 15px;
          }
          .doc-logo-emblem {
            width: 52px;
            height: 52px;
            border-radius: 12px;
            background: #059669;
            color: #ffffff;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 900;
            font-size: 19px;
            letter-spacing: -0.5px;
            box-shadow: 0 4px 10px rgba(5, 150, 105, 0.25);
            flex-shrink: 0;
          }
          .doc-institution {
            font-size: 16px;
            font-weight: 900;
            color: #065f46;
            letter-spacing: 0.3px;
            margin: 0;
            text-transform: uppercase;
          }
          .doc-title {
            font-size: 13px;
            font-weight: 700;
            color: #1e293b;
            margin: 3px 0 0 0;
          }
          .doc-address {
            font-size: 9.5px;
            color: #64748b;
            margin-top: 3px;
          }
          .doc-header-right {
            text-align: right;
          }
          .badge-periode {
            display: inline-block;
            background: #ecfdf5;
            border: 1px solid #a7f3d0;
            color: #047857;
            padding: 5px 14px;
            border-radius: 20px;
            font-weight: 700;
            font-size: 10px;
            margin-bottom: 5px;
          }
          .doc-print-meta {
            font-size: 9px;
            color: #64748b;
            line-height: 1.4;
          }

          /* KPI SUMMARY CARDS (LEBIH LEGA & RAPI) */
          .summary-grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 12px;
            margin-bottom: 22px;
          }
          .summary-card {
            background: #f8fafc;
            border: 1.5px solid #e2e8f0;
            border-radius: 10px;
            padding: 12px 14px;
          }
          .summary-label {
            font-size: 9.5px;
            font-weight: 700;
            color: #64748b;
            text-transform: uppercase;
            letter-spacing: 0.4px;
            margin-bottom: 3px;
          }
          .summary-value {
            font-size: 15px;
            font-weight: 900;
            color: #0f172a;
          }
          .summary-card.highlight {
            background: #ecfdf5;
            border-color: #a7f3d0;
          }
          .summary-card.highlight .summary-label {
            color: #059669;
          }
          .summary-card.highlight .summary-value {
            color: #065f46;
          }

          /* TABEL TRANSAKSI MODERN */
          table.data-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 10.5px;
            margin-bottom: 20px;
          }
          table.data-table th {
            background: #059669;
            color: #ffffff;
            font-weight: 700;
            text-align: left;
            padding: 10px 12px;
            font-size: 10px;
            letter-spacing: 0.3px;
            border: 1px solid #047857;
          }
          table.data-table th.text-center { text-align: center; }
          table.data-table th.text-right { text-align: right; }
          
          table.data-table td {
            padding: 10px 12px;
            border: 1px solid #e2e8f0;
            color: #1e293b;
            vertical-align: middle;
          }
          table.data-table tr:nth-child(even) td {
            background: #f8fafc;
          }
          table.data-table tr.total-row td {
            background: #f1f5f9;
            border-top: 2.5px solid #059669;
            font-weight: 800;
            font-size: 11.5px;
            color: #0f172a;
            padding: 12px 14px;
          }

          /* BADGES */
          .pill-badge {
            display: inline-block;
            padding: 3px 8px;
            border-radius: 12px;
            font-size: 9px;
            font-weight: 700;
            text-transform: uppercase;
          }
          .badge-lunas {
            background: #d1fae5;
            color: #047857;
            border: 1px solid #a7f3d0;
          }
          .badge-cicilan {
            background: #fef3c7;
            color: #b45309;
            border: 1px solid #fde68a;
          }
          .badge-transfer {
            background: #eff6ff;
            color: #1d4ed8;
            border: 1px solid #bfdbfe;
          }
          .badge-tunai {
            background: #f5f3ff;
            color: #6d28d9;
            border: 1px solid #ddd6fe;
          }

          /* TANDA TANGAN SECTION (DWI RETNO PALUPI, M.PD. & S. NUR AINY, S.PD. - TANPA NIP) */
          .sign-section {
            margin-top: 45px;
            display: flex;
            justify-content: space-between;
            page-break-inside: avoid;
            padding: 0 15px;
          }
          .sign-box {
            text-align: center;
            width: 260px;
          }
          .sign-role {
            font-size: 11px;
            font-weight: 600;
            color: #334155;
            margin-bottom: 70px;
            line-height: 1.5;
          }
          .sign-name {
            font-size: 11.5px;
            font-weight: 800;
            color: #0f172a;
            border-bottom: 1.5px solid #0f172a;
            display: inline-block;
            padding-bottom: 2px;
          }

          .doc-footer-note {
            margin-top: 30px;
            padding-top: 10px;
            border-top: 1px dashed #cbd5e1;
            font-size: 9px;
            color: #94a3b8;
            display: flex;
            justify-content: space-between;
          }
        </style>
      </head>
      <body>
        <!-- KOP LAPORAN MODERN -->
        <div class="doc-header">
          <div class="doc-header-left">
            <div class="doc-logo-emblem">MTS</div>
            <div>
              <h1 class="doc-institution">MTs Almaarif 01 Singosari Malang</h1>
              <div class="doc-title">Laporan Rekapitulasi Pembayaran &amp; Daftar Ulang (DPP) SPMB</div>
              <div class="doc-address">Jl. Masjid No. 33 Pagentan Singosari Malang 65153 • Telp: (0341) 458784 • Website: mtsalmaarif01.sch.id</div>
            </div>
          </div>
          <div class="doc-header-right">
            <div class="badge-periode">📅 ${periodeLabel}</div>
            <div class="doc-print-meta">Dicetak: ${tglCetak}, ${jamCetak} WIB</div>
            <div class="doc-print-meta">Oleh: Panitia SPMB / Bendahara</div>
          </div>
        </div>

        <!-- KPI SUMMARY CARDS -->
        <div class="summary-grid">
          <div class="summary-card highlight">
            <div class="summary-label">Total Uang Masuk</div>
            <div class="summary-value">Rp ${formatRupiah(summary.totalNominal)}</div>
          </div>
          <div class="summary-card">
            <div class="summary-label">Total Transaksi Murid</div>
            <div class="summary-value">${summary.countTransaksi} Data</div>
          </div>
          <div class="summary-card">
            <div class="summary-label">Status Pelunasan</div>
            <div class="summary-value" style="font-size: 12.5px;">${summary.countLunas} Lunas • ${summary.countCicilan} Cicilan</div>
          </div>
          <div class="summary-card">
            <div class="summary-label">Metode Pembayaran</div>
            <div class="summary-value" style="font-size: 12.5px;">${summary.countTransfer} Transfer • ${summary.countTunai} Tunai</div>
          </div>
        </div>

        <!-- TABEL DATA -->
        <table class="data-table">
          <thead>
            <tr>
              <th class="text-center" style="width: 35px;">NO</th>
              <th class="text-center" style="width: 90px;">TGL BAYAR</th>
              <th style="width: 110px;">NO. DAFTAR</th>
              <th>NAMA CALON MURID</th>
              <th style="width: 80px;">JALUR</th>
              <th style="width: 150px;">ASAL SD / MI</th>
              <th class="text-center" style="width: 80px;">METODE</th>
              <th class="text-center" style="width: 80px;">STATUS</th>
              <th class="text-right" style="width: 120px;">NOMINAL MASUK</th>
            </tr>
          </thead>
          <tbody>
            ${processedPayments.length === 0 ? `
              <tr>
                <td colspan="9" style="text-align: center; padding: 28px; color: #64748b;">
                  Tidak ada transaksi pembayaran pada rentang tanggal yang dipilih.
                </td>
              </tr>
            ` : processedPayments.map((p, idx) => `
              <tr>
                <td class="text-center" style="color: #64748b; font-weight: 600;">${idx + 1}</td>
                <td class="text-center" style="font-weight: 600;">${formatTanggalIndo(p.tanggalBayar)}</td>
                <td style="font-family: monospace; font-size: 9.5px; font-weight: 600;">${p.nomorPendaftaran}</td>
                <td style="font-weight: 700; color: #0f172a;">${p.namaLengkap}</td>
                <td>${p.jalurPendaftaran}</td>
                <td>${p.asalSekolah}</td>
                <td class="text-center">
                  <span class="pill-badge ${p.metodeBayar.toLowerCase().includes('tunai') ? 'badge-tunai' : 'badge-transfer'}">
                    ${p.metodeBayar}
                  </span>
                </td>
                <td class="text-center">
                  <span class="pill-badge ${p.statusBayar === 'lunas' ? 'badge-lunas' : 'badge-cicilan'}">
                    ${p.statusBayar === 'lunas' ? 'LUNAS' : 'CICILAN'}
                  </span>
                </td>
                <td class="text-right" style="font-weight: 800; color: #047857;">
                  Rp ${formatRupiah(p.nominalMasuk)}
                </td>
              </tr>
            `).join('')}
            <tr class="total-row">
              <td colspan="8" class="text-right" style="padding-right: 14px; text-transform: uppercase;">
                TOTAL KESELURUHAN PEMBAYARAN MASUK :
              </td>
              <td class="text-right" style="color: #065f46; font-size: 13px;">
                Rp ${formatRupiah(summary.totalNominal)}
              </td>
            </tr>
          </tbody>
        </table>

        <!-- PENGESAHAN / TANDA TANGAN (KEPALA: DWI RETNO PALUPI, M.PD. & BENDAHARA: S. NUR AINY, S.PD. - TANPA NIP) -->
        <div class="sign-section">
          <div class="sign-box">
            <div class="sign-role">Mengetahui,<br/>Kepala MTs Almaarif 01</div>
            <div class="sign-name">Dwi Retno Palupi, M.Pd.</div>
          </div>
          <div class="sign-box">
            <div class="sign-role">Singosari, ${tglCetak}<br/>Bendahara SPMB</div>
            <div class="sign-name">S. Nur Ainy, S.Pd.</div>
          </div>
        </div>

        <!-- FOOTER VERIFIKASI -->
        <div class="doc-footer-note">
          <span>* Dokumen resmi rekapitulasi pembayaran digenerate otomatis oleh Sistem Terpadu Madrasah SPMB.</span>
          <span>Dicetak dengan format A4 ${isLandscape ? 'Landscape' : 'Portrait'}</span>
        </div>
      </body>
      </html>
    `;
  };

  // Action: Print / Save as PDF via Browser
  const handlePrintDocument = () => {
    const htmlContent = getDocumentHtml();
    const iframe = printIframeRef.current;
    if (!iframe) return;

    const doc = iframe.contentWindow?.document;
    if (!doc) return;

    doc.open();
    doc.write(htmlContent);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    }, 450);
  };

  // Action: Direct Download PDF via jsPDF & autoTable
  const handleDownloadDirectPdf = () => {
    try {
      setIsGeneratingPdf(true);
      const isLandscape = orientation === 'landscape';
      const doc = new jsPDF(isLandscape ? 'l' : 'p', 'mm', 'a4');
      const pageWidth = isLandscape ? 297 : 210;
      const margin = isLandscape ? 16 : 14;

      const periodeLabel = startDate && endDate
        ? `${formatTanggalIndo(startDate)} s/d ${formatTanggalIndo(endDate)}`
        : startDate
        ? `Mulai ${formatTanggalIndo(startDate)}`
        : endDate
        ? `Sampai ${formatTanggalIndo(endDate)}`
        : 'Semua Periode Pendaftaran';

      const tglCetak = new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });

      // 1. Header Banner
      doc.setFillColor(5, 150, 105); // #059669
      doc.roundedRect(margin, 12, 11, 11, 2, 2, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text('MTS', margin + 5.5, 19, { align: 'center' });

      doc.setTextColor(6, 95, 70); // #065f46
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13.5);
      doc.text('MTs ALMAARIF 01 SINGOSARI MALANG', margin + 15, 17);

      doc.setTextColor(30, 41, 59);
      doc.setFontSize(10);
      doc.text('Laporan Rekapitulasi Pembayaran & Daftar Ulang (DPP) SPMB', margin + 15, 22);

      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text('Jl. Masjid No. 33 Pagentan Singosari Malang 65153 • Telp: (0341) 458784 • Website: mtsalmaarif01.sch.id', margin, 28);

      // Meta Kanan
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(5, 150, 105);
      doc.setFontSize(8.5);
      doc.text(`Periode: ${periodeLabel}`, pageWidth - margin, 17, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.setFontSize(8);
      doc.text(`Dicetak: ${tglCetak} | Oleh: Bendahara SPMB`, pageWidth - margin, 22, { align: 'right' });

      // Divider line
      doc.setDrawColor(5, 150, 105);
      doc.setLineWidth(0.7);
      doc.line(margin, 31, pageWidth - margin, 31);

      // 2. Summary Mini Cards
      const cardY = 34;
      const cardW = (pageWidth - (margin * 2) - 9) / 4;
      const cardH = 14;

      // Card 1
      doc.setFillColor(236, 253, 245); // light green
      doc.setDrawColor(167, 243, 208);
      doc.roundedRect(margin, cardY, cardW, cardH, 2, 2, 'FD');
      doc.setTextColor(5, 150, 105);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text('TOTAL UANG MASUK', margin + 4, cardY + 5);
      doc.setTextColor(6, 95, 70);
      doc.setFontSize(11);
      doc.text(`Rp ${formatRupiah(summary.totalNominal)}`, margin + 4, cardY + 11);

      // Card 2
      const c2x = margin + cardW + 3;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(c2x, cardY, cardW, cardH, 2, 2, 'FD');
      doc.setTextColor(100, 116, 139);
      doc.setFontSize(7.5);
      doc.text('TOTAL TRANSAKSI', c2x + 4, cardY + 5);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(10.5);
      doc.text(`${summary.countTransaksi} Calon Murid`, c2x + 4, cardY + 11);

      // Card 3
      const c3x = c2x + cardW + 3;
      doc.roundedRect(c3x, cardY, cardW, cardH, 2, 2, 'FD');
      doc.setTextColor(100, 116, 139);
      doc.setFontSize(7.5);
      doc.text('STATUS PELUNASAN', c3x + 4, cardY + 5);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(9);
      doc.text(`${summary.countLunas} Lunas • ${summary.countCicilan} Cicilan`, c3x + 4, cardY + 11);

      // Card 4
      const c4x = c3x + cardW + 3;
      doc.roundedRect(c4x, cardY, cardW, cardH, 2, 2, 'FD');
      doc.setTextColor(100, 116, 139);
      doc.setFontSize(7.5);
      doc.text('METODE PEMBAYARAN', c4x + 4, cardY + 5);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(9);
      doc.text(`${summary.countTransfer} Transfer • ${summary.countTunai} Tunai`, c4x + 4, cardY + 11);

      // 3. Table Data
      const tableRows = processedPayments.map((p, idx) => [
        idx + 1,
        formatTanggalIndo(p.tanggalBayar),
        p.nomorPendaftaran,
        p.namaLengkap,
        p.jalurPendaftaran,
        p.asalSekolah,
        p.metodeBayar,
        p.statusBayar.toUpperCase(),
        `Rp ${formatRupiah(p.nominalMasuk)}`
      ]);

      // Total row
      const footRows = [
        [
          { content: 'TOTAL KESELURUHAN DANA MASUK', colSpan: 8, styles: { halign: 'right', fontStyle: 'bold' } },
          { content: `Rp ${formatRupiah(summary.totalNominal)}`, styles: { halign: 'right', fontStyle: 'bold', textColor: [6, 95, 70] } }
        ]
      ];

      autoTable(doc, {
        startY: cardY + cardH + 5,
        margin: { left: margin, right: margin },
        head: [['NO', 'TGL BAYAR', 'NO. REG', 'NAMA CALON MURID', 'JALUR', 'ASAL SD / MI', 'METODE', 'STATUS', 'NOMINAL MASUK']],
        body: tableRows.length > 0 ? tableRows : [['-', '-', '-', 'Tidak ada data transaksi pembayaran pada rentang tanggal ini', '-', '-', '-', '-', '-']],
        foot: footRows as any,
        theme: 'striped',
        styles: {
          font: 'helvetica',
          fontSize: 8,
          cellPadding: 2.8,
          textColor: [30, 41, 59],
          valign: 'middle'
        },
        headStyles: {
          fillColor: [5, 150, 105],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          halign: 'left',
          fontSize: 8.5
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252]
        },
        columnStyles: isLandscape ? {
          0: { cellWidth: 10, halign: 'center' },
          1: { cellWidth: 26, halign: 'center' },
          2: { cellWidth: 28, halign: 'center' },
          3: { cellWidth: 55, fontStyle: 'bold' },
          4: { cellWidth: 24, halign: 'center' },
          5: { cellWidth: 50 },
          6: { cellWidth: 22, halign: 'center' },
          7: { cellWidth: 22, halign: 'center' },
          8: { cellWidth: 32, halign: 'right', fontStyle: 'bold' }
        } : {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 22, halign: 'center' },
          2: { cellWidth: 22, halign: 'center' },
          3: { cellWidth: 38, fontStyle: 'bold' },
          4: { cellWidth: 16, halign: 'center' },
          5: { cellWidth: 32 },
          6: { cellWidth: 16, halign: 'center' },
          7: { cellWidth: 16, halign: 'center' },
          8: { cellWidth: 24, halign: 'right', fontStyle: 'bold' }
        },
        footStyles: {
          fillColor: [241, 245, 249],
          fontSize: 9
        },
        didDrawPage: (data) => {
          // Page Numbering
          const pageH = isLandscape ? 210 : 297;
          const pageStr = `Halaman ${doc.getNumberOfPages()}`;
          doc.setFontSize(8);
          doc.setTextColor(148, 163, 184);
          doc.text(pageStr, pageWidth - margin, pageH - 8, { align: 'right' });
          doc.text('* Dokumen resmi rekapitulasi pembayaran digenerate otomatis oleh Sistem Terpadu Madrasah MTs Almaarif 01.', margin, pageH - 8);
        }
      });

      // 4. Signatures (Dwi Retno Palupi, M.Pd. & S. Nur Ainy, S.Pd. - TANPA NIP)
      let finalY = (doc as any).lastAutoTable.finalY + 14;
      const maxY = isLandscape ? 165 : 245;
      if (finalY > maxY) {
        doc.addPage();
        finalY = 25;
      }

      const signW = 60;
      // Kiri: Kamad (Dwi Retno Palupi, M.Pd.)
      doc.setTextColor(71, 85, 105);
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'normal');
      doc.text('Mengetahui,', margin + 15, finalY);
      doc.text('Kepala MTs Almaarif 01', margin + 15, finalY + 4.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(9.5);
      doc.text('Dwi Retno Palupi, M.Pd.', margin + 15, finalY + 26);
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.4);
      doc.line(margin + 15, finalY + 27, margin + 58, finalY + 27);

      // Kanan: Bendahara (S. Nur Ainy, S.Pd.)
      const signRightX = pageWidth - margin - signW;
      doc.setTextColor(71, 85, 105);
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'normal');
      doc.text(`Singosari, ${tglCetak}`, signRightX + 10, finalY);
      doc.text('Bendahara SPMB', signRightX + 10, finalY + 4.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(9.5);
      doc.text('S. Nur Ainy, S.Pd.', signRightX + 10, finalY + 26);
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.4);
      doc.line(signRightX + 10, finalY + 27, signRightX + 50, finalY + 27);

      // Save PDF
      const cleanStart = startDate || 'awal';
      const cleanEnd = endDate || 'akhir';
      const filename = `Rekap_Pembayaran_SPMB_MTs01_${cleanStart}_sd_${cleanEnd}.pdf`;
      doc.save(filename);

      Swal.fire({
        icon: 'success',
        title: 'PDF Berhasil Diunduh',
        text: `File ${filename} telah tersimpan di komputer Anda.`,
        timer: 2000,
        showConfirmButton: false
      });
    } catch (err: any) {
      console.error('Error generating PDF:', err);
      Swal.fire('Gagal Mengunduh PDF', err.message || 'Terjadi kesalahan teknis saat membuat PDF.', 'error');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Action: Direct Download Excel (.xlsx)
  const handleDownloadExcel = () => {
    try {
      setIsGeneratingExcel(true);

      const periodeLabel = startDate && endDate
        ? `${formatTanggalIndo(startDate)} s/d ${formatTanggalIndo(endDate)}`
        : startDate
        ? `Mulai ${formatTanggalIndo(startDate)}`
        : endDate
        ? `Sampai ${formatTanggalIndo(endDate)}`
        : 'Semua Periode Pendaftaran';

      const tglCetak = new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });

      const totalTagihanAll = processedPayments.reduce((acc, p) => acc + (p.tagihan || 0), 0);
      const totalSisaAll = processedPayments.reduce((acc, p) => acc + (p.sisa || 0), 0);

      // Sheet 1: Rincian Pembayaran Masuk
      const aoaDetail: any[][] = [
        ['MTs ALMAARIF 01 SINGOSARI MALANG'],
        ['LAPORAN REKAPITULASI PEMBAYARAN & DAFTAR ULANG (DPP) SPMB'],
        [`Periode: ${periodeLabel} | Jalur: ${selectedJalur === 'semua' ? 'Semua Jalur' : selectedJalur.toUpperCase()} | Status: ${selectedStatus === 'semua' ? 'Semua' : selectedStatus.toUpperCase()} | Metode: ${selectedMetode === 'semua' ? 'Semua' : selectedMetode.toUpperCase()}`],
        [`Dicetak pada: ${tglCetak} | Total Transaksi: ${summary.countTransaksi} Calon Murid (${summary.countLunas} Lunas, ${summary.countCicilan} Cicilan)`],
        [],
        [
          'No',
          'Tanggal Bayar',
          'No. Pendaftaran',
          'Nama Calon Murid',
          'Jalur',
          'Asal SD / MI',
          'Metode',
          'Status',
          'Total Tagihan (Rp)',
          'Nominal Masuk (Rp)',
          'Sisa Tagihan (Rp)',
          'Keterangan'
        ],
        ...processedPayments.map((p, idx) => [
          idx + 1,
          formatTanggalIndo(p.tanggalBayar),
          p.nomorPendaftaran,
          p.namaLengkap,
          p.jalurPendaftaran,
          p.asalSekolah,
          p.metodeBayar,
          p.statusBayar === 'lunas' ? 'LUNAS' : 'CICILAN',
          p.tagihan || 0,
          p.nominalMasuk || 0,
          p.sisa || 0,
          p.keterangan || '-'
        ]),
        [
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          'TOTAL',
          totalTagihanAll,
          summary.totalNominal,
          totalSisaAll,
          ''
        ]
      ];

      const wsDetail = XLSX.utils.aoa_to_sheet(aoaDetail);
      wsDetail['!cols'] = [
        { wch: 5 },  // No
        { wch: 18 }, // Tanggal Bayar
        { wch: 18 }, // No. Pendaftaran
        { wch: 30 }, // Nama
        { wch: 14 }, // Jalur
        { wch: 28 }, // Asal SD/MI
        { wch: 12 }, // Metode
        { wch: 11 }, // Status
        { wch: 18 }, // Tagihan
        { wch: 18 }, // Nominal Masuk
        { wch: 18 }, // Sisa
        { wch: 24 }  // Keterangan
      ];

      // Terapkan format angka ribuan (#,##0) pada kolom Tagihan (I), Nominal Masuk (J), Sisa (K)
      const dataStartRow = 7; // 1-based Excel row (index 6)
      const totalRowExcel = dataStartRow + processedPayments.length;
      for (let r = dataStartRow; r <= totalRowExcel; r++) {
        ['I', 'J', 'K'].forEach((col) => {
          const cellRef = `${col}${r}`;
          if (wsDetail[cellRef] && typeof wsDetail[cellRef].v === 'number') {
            wsDetail[cellRef].z = '#,##0';
          }
        });
      }

      // Sheet 2: Ringkasan Keuangan (per Jalur & Metode)
      const jalurMap = new Map<string, { count: number; lunas: number; cicilan: number; masuk: number; sisa: number }>();
      let nominalTransfer = 0;
      let nominalTunai = 0;

      processedPayments.forEach((p) => {
        const key = p.jalurPendaftaran || 'Reguler';
        const cur = jalurMap.get(key) || { count: 0, lunas: 0, cicilan: 0, masuk: 0, sisa: 0 };
        cur.count += 1;
        if (p.statusBayar === 'lunas') cur.lunas += 1;
        else cur.cicilan += 1;
        cur.masuk += p.nominalMasuk || 0;
        cur.sisa += p.sisa || 0;
        jalurMap.set(key, cur);

        const m = (p.metodeBayar || '').toLowerCase();
        if (m.includes('tunai') || m.includes('cash')) nominalTunai += p.nominalMasuk || 0;
        else nominalTransfer += p.nominalMasuk || 0;
      });

      const jalurEntries = Array.from(jalurMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));

      const aoaSummary: any[][] = [
        ['RINGKASAN PEMBAYARAN MASUK SPMB'],
        [`Periode: ${periodeLabel}`],
        [],
        ['RINGKASAN PER METODE PEMBAYARAN'],
        ['Metode', 'Jumlah Transaksi', 'Total Nominal Masuk (Rp)'],
        ['Transfer Bank', summary.countTransfer, nominalTransfer],
        ['Tunai / Cash', summary.countTunai, nominalTunai],
        ['TOTAL', summary.countTransaksi, summary.totalNominal],
        [],
        ['RINGKASAN PER JALUR PENDAFTARAN'],
        ['Jalur', 'Jumlah Murid', 'Lunas', 'Cicilan', 'Total Masuk (Rp)', 'Total Sisa Tagihan (Rp)'],
        ...jalurEntries.map(([jalur, s]) => [jalur, s.count, s.lunas, s.cicilan, s.masuk, s.sisa]),
        ['TOTAL', summary.countTransaksi, summary.countLunas, summary.countCicilan, summary.totalNominal, totalSisaAll]
      ];

      const wsSummary = XLSX.utils.aoa_to_sheet(aoaSummary);
      wsSummary['!cols'] = [
        { wch: 22 },
        { wch: 18 },
        { wch: 22 },
        { wch: 12 },
        { wch: 20 },
        { wch: 22 }
      ];

      // Format angka ribuan di sheet Ringkasan
      [6, 7, 8].forEach((r) => {
        const cRef = `C${r}`;
        if (wsSummary[cRef] && typeof wsSummary[cRef].v === 'number') wsSummary[cRef].z = '#,##0';
      });
      const jalurStart = 12;
      const jalurEnd = jalurStart + jalurEntries.length;
      for (let r = jalurStart; r <= jalurEnd; r++) {
        ['E', 'F'].forEach((col) => {
          const ref = `${col}${r}`;
          if (wsSummary[ref] && typeof wsSummary[ref].v === 'number') wsSummary[ref].z = '#,##0';
        });
      }

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, wsDetail, 'Rekap Pembayaran');
      XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

      const cleanStart = startDate || 'awal';
      const cleanEnd = endDate || 'akhir';
      const filename = `Rekap_Pembayaran_SPMB_MTs01_${cleanStart}_sd_${cleanEnd}.xlsx`;
      XLSX.writeFile(wb, filename);

      Swal.fire({
        icon: 'success',
        title: 'Excel Berhasil Diunduh',
        text: `File ${filename} telah tersimpan di perangkat Anda.`,
        timer: 2000,
        showConfirmButton: false
      });
    } catch (err: any) {
      console.error('Error generating Excel:', err);
      Swal.fire('Gagal Mengunduh Excel', err.message || 'Terjadi kesalahan saat membuat file Excel.', 'error');
    } finally {
      setIsGeneratingExcel(false);
    }
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.7)',
      backdropFilter: 'blur(5px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 99999,
      padding: '16px'
    }}>
      <div style={{
        background: '#ffffff',
        borderRadius: '20px',
        width: '100%',
        maxWidth: '750px',
        maxHeight: '94vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.3)',
        border: '1px solid #e2e8f0',
        overflow: 'hidden'
      }}>
        {/* MODAL HEADER */}
        <div style={{
          padding: '16px 22px',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: '#f8fafc'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                background: '#ecfdf5',
                color: '#059669',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '15px'
              }}>
                <i className="fas fa-file-invoice-dollar"></i>
              </div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#1e293b' }}>
                Rekap Pembayaran Masuk SPMB
              </h3>
            </div>
            <p style={{ margin: '3px 0 0 40px', fontSize: '11.5px', color: '#64748b' }}>
              Pilih rentang tanggal untuk mengunduh laporan berformat modern, lega, dan profesional
            </p>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              fontSize: '18px',
              color: '#94a3b8',
              cursor: 'pointer',
              padding: '6px'
            }}
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* MODAL BODY */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* RENTANG TANGGAL */}
          <div style={{
            background: '#f8fafc',
            border: '1.5px solid #e2e8f0',
            borderRadius: '14px',
            padding: '16px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <label style={{ fontSize: '13px', fontWeight: 800, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <i className="fas fa-calendar-alt" style={{ color: '#059669' }}></i> Rentang Tanggal Pembayaran
              </label>
              <span style={{ fontSize: '11px', color: '#64748b' }}>
                Filter transaksi uang masuk
              </span>
            </div>

            {/* Preset Chips */}
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '14px' }}>
              <button
                type="button"
                onClick={() => handlePreset('today')}
                style={{
                  background: startDate === todayStr && endDate === todayStr ? '#059669' : '#ffffff',
                  color: startDate === todayStr && endDate === todayStr ? '#ffffff' : '#334155',
                  border: '1px solid #cbd5e1',
                  borderRadius: '20px',
                  padding: '4px 12px',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => handlePreset('7days')}
                style={{
                  background: startDate === sevenDaysAgoStr && endDate === todayStr ? '#059669' : '#ffffff',
                  color: startDate === sevenDaysAgoStr && endDate === todayStr ? '#ffffff' : '#334155',
                  border: '1px solid #cbd5e1',
                  borderRadius: '20px',
                  padding: '4px 12px',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                7 Hari Terakhir
              </button>
              <button
                type="button"
                onClick={() => handlePreset('this_month')}
                style={{
                  background: startDate === startOfMonthStr && endDate === todayStr ? '#059669' : '#ffffff',
                  color: startDate === startOfMonthStr && endDate === todayStr ? '#ffffff' : '#334155',
                  border: '1px solid #cbd5e1',
                  borderRadius: '20px',
                  padding: '4px 12px',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Bulan Ini ({currentMonthLabel})
              </button>
              <button
                type="button"
                onClick={() => handlePreset('30days')}
                style={{
                  background: startDate === thirtyDaysAgoStr && endDate === todayStr ? '#059669' : '#ffffff',
                  color: startDate === thirtyDaysAgoStr && endDate === todayStr ? '#ffffff' : '#334155',
                  border: '1px solid #cbd5e1',
                  borderRadius: '20px',
                  padding: '4px 12px',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                30 Hari Terakhir
              </button>
              <button
                type="button"
                onClick={() => handlePreset('all')}
                style={{
                  background: !startDate && !endDate ? '#059669' : '#ffffff',
                  color: !startDate && !endDate ? '#ffffff' : '#334155',
                  border: '1px solid #cbd5e1',
                  borderRadius: '20px',
                  padding: '4px 12px',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Semua Periode
              </button>
            </div>

            {/* Input Dari & Sampai */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                  Dari Tanggal:
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={e => setStartDate(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '13px',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                  Sampai Tanggal:
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={e => setEndDate(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '13px',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            </div>
          </div>

          {/* FILTER TAMBAHAN (OPSIONAL) & ORIENTASI KERTAS */}
          <div style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '14px',
            padding: '16px'
          }}>
            <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#1e293b', marginBottom: '12px' }}>
              Filter Tambahan &amp; Format Cetak
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                  Jalur Pendaftaran
                </label>
                <select
                  value={selectedJalur}
                  onChange={e => setSelectedJalur(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '12.5px',
                    outline: 'none',
                    cursor: 'pointer'
                  }}
                >
                  <option value="semua">Semua Jalur</option>
                  <option value="inden">Inden</option>
                  <option value="reguler">Reguler</option>
                  <option value="terpadu">Terpadu</option>
                  <option value="afirmasi">Afirmasi</option>
                  <option value="prestasi">Prestasi</option>
                  <option value="mandiri">Mandiri</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                  Status Pembayaran
                </label>
                <select
                  value={selectedStatus}
                  onChange={e => setSelectedStatus(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '12.5px',
                    outline: 'none',
                    cursor: 'pointer'
                  }}
                >
                  <option value="semua">Semua (Lunas &amp; Cicilan)</option>
                  <option value="lunas">Hanya Lunas</option>
                  <option value="cicilan">Hanya Cicilan / Titipan</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                  Metode Pembayaran
                </label>
                <select
                  value={selectedMetode}
                  onChange={e => setSelectedMetode(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '12.5px',
                    outline: 'none',
                    cursor: 'pointer'
                  }}
                >
                  <option value="semua">Semua Metode</option>
                  <option value="transfer">Transfer Bank (BCA / Lainnya)</option>
                  <option value="tunai">Tunai / Cash (Bendahara)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                  Orientasi Halaman Cetak
                </label>
                <select
                  value={orientation}
                  onChange={e => setOrientation(e.target.value as any)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '12.5px',
                    outline: 'none',
                    cursor: 'pointer'
                  }}
                >
                  <option value="landscape">📄 Landscape (Melebar - Rekomendasi)</option>
                  <option value="portrait">📃 Portrait (Tegak)</option>
                </select>
              </div>
            </div>
          </div>

          {/* STATISTIK HASIL FILTER (RINGKAS & JELAS) */}
          <div style={{
            background: '#ecfdf5',
            border: '1.5px solid #a7f3d0',
            borderRadius: '14px',
            padding: '16px 20px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#065f46', textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                  HASIL PENCOCOKAN DATA PEMBAYARAN
                </div>
                <div style={{ fontSize: '20px', fontWeight: 900, color: '#047857', marginTop: '3px' }}>
                  Rp {formatRupiah(summary.totalNominal)}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#065f46' }}>
                  {summary.countTransaksi} Calon Murid Masuk
                </div>
                <div style={{ fontSize: '11.5px', color: '#047857', marginTop: '2px' }}>
                  {summary.countLunas} Lunas • {summary.countCicilan} Cicilan
                </div>
              </div>
            </div>

            <div style={{
              marginTop: '10px',
              paddingTop: '10px',
              borderTop: '1px dashed #a7f3d0',
              fontSize: '11.5px',
              color: '#065f46',
              display: 'flex',
              justifyContent: 'space-between'
            }}>
              <span>Metode: {summary.countTransfer} Transfer, {summary.countTunai} Tunai</span>
              <span>Orientasi: A4 {orientation === 'landscape' ? 'Landscape' : 'Portrait'}</span>
            </div>
          </div>
        </div>

        {/* MODAL FOOTER ACTIONS */}
        <div style={{
          padding: '14px 22px',
          borderTop: '1px solid #e2e8f0',
          background: '#f8fafc',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px'
        }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#ffffff',
              border: '1.5px solid #cbd5e1',
              color: '#475569',
              padding: '8px 18px',
              borderRadius: '8px',
              fontSize: '12.5px',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Tutup
          </button>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {/* OPSI 1: CETAK / SAVE AS PDF DARI BROWSER */}
            <button
              type="button"
              onClick={handlePrintDocument}
              disabled={processedPayments.length === 0}
              style={{
                background: '#ffffff',
                border: '1.5px solid #059669',
                color: '#059669',
                padding: '8px 14px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: processedPayments.length === 0 ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <i className="fas fa-print"></i> Cetak / Preview A4
            </button>

            {/* OPSI 2: DOWNLOAD LANGSUNG SEBAGAI EXCEL (.xlsx) */}
            <button
              type="button"
              onClick={handleDownloadExcel}
              disabled={processedPayments.length === 0 || isGeneratingExcel}
              style={{
                background: '#15803d',
                border: 'none',
                color: '#ffffff',
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: processedPayments.length === 0 || isGeneratingExcel ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                boxShadow: '0 2px 6px rgba(21, 128, 61, 0.25)'
              }}
            >
              <i className={`fas ${isGeneratingExcel ? 'fa-spinner fa-spin' : 'fa-file-excel'}`}></i>
              {isGeneratingExcel ? 'Membuat Excel...' : 'Download Excel (.xlsx)'}
            </button>

            {/* OPSI 3: DOWNLOAD LANGSUNG SEBAGAI PDF (.pdf) */}
            <button
              type="button"
              onClick={handleDownloadDirectPdf}
              disabled={processedPayments.length === 0 || isGeneratingPdf}
              style={{
                background: '#dc2626',
                border: 'none',
                color: '#ffffff',
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: processedPayments.length === 0 || isGeneratingPdf ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                boxShadow: '0 2px 6px rgba(220, 38, 38, 0.25)'
              }}
            >
              <i className={`fas ${isGeneratingPdf ? 'fa-spinner fa-spin' : 'fa-file-pdf'}`}></i>
              {isGeneratingPdf ? 'Membuat PDF...' : 'Download PDF (.pdf)'}
            </button>
          </div>
        </div>
      </div>

      {/* Hidden iframe for native browser printing */}
      <iframe
        ref={printIframeRef}
        style={{
          position: 'fixed',
          top: -9999,
          left: -9999,
          width: '1px',
          height: '1px',
          opacity: 0,
          border: 'none'
        }}
        title="Print Rekap Pembayaran"
      />
    </div>
  );
}
