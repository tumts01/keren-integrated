'use client';

import React, { useState, useMemo, useRef } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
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

  // Action: Direct Download Styled & Print-Ready Excel (.xlsx) via ExcelJS
  const handleDownloadExcel = async () => {
    try {
      setIsGeneratingExcel(true);

      const excelModule: any = await import('exceljs');
      const ExcelJS = excelModule.default?.Workbook ? excelModule.default : excelModule;
      const fileSaverModule: any = await import('file-saver');
      const saveAs = fileSaverModule.saveAs || fileSaverModule.default;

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

      const wb = new ExcelJS.Workbook();
      wb.creator = 'KEREN Integrated - MTs Almaarif 01 Singosari';
      wb.created = new Date();

      const thinBorder: any = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };

      const headerBorder: any = {
        top: { style: 'medium', color: { argb: 'FF047857' } },
        bottom: { style: 'medium', color: { argb: 'FF047857' } },
        left: { style: 'thin', color: { argb: 'FF047857' } },
        right: { style: 'thin', color: { argb: 'FF047857' } },
      };

      const totalBorder: any = {
        top: { style: 'medium', color: { argb: 'FF059669' } },
        bottom: { style: 'double', color: { argb: 'FF059669' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };

      const currencyFmt = '"Rp "#,##0';

      // ============================================================
      // SHEET 1: REKAP PEMBAYARAN (SIAP CETAK A4)
      // ============================================================
      const ws = wb.addWorksheet('Rekap Pembayaran', {
        pageSetup: {
          paperSize: 9, // A4
          orientation: orientation === 'landscape' ? 'landscape' : 'portrait',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          horizontalCentered: true,
          margins: {
            left: 0.35,
            right: 0.35,
            top: 0.45,
            bottom: 0.45,
            header: 0.2,
            footer: 0.2,
          },
          printTitlesRow: '7:7',
        },
        views: [{ state: 'frozen', ySplit: 7, showGridLines: true }],
      });

      ws.columns = [
        { key: 'no', width: 5.5 },
        { key: 'tgl', width: 15.5 },
        { key: 'noreg', width: 16 },
        { key: 'nama', width: 28 },
        { key: 'jalur', width: 12 },
        { key: 'asal', width: 24 },
        { key: 'metode', width: 11.5 },
        { key: 'status', width: 11 },
        { key: 'tagihan', width: 16 },
        { key: 'masuk', width: 17 },
        { key: 'sisa', width: 16 },
        { key: 'ket', width: 20 },
      ];

      // Row 1: Instansi
      ws.mergeCells('A1:L1');
      const r1 = ws.getCell('A1');
      r1.value = 'MTs ALMAARIF 01 SINGOSARI MALANG';
      r1.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FF065F46' } };
      r1.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(1).height = 24;

      // Row 2: Judul Laporan
      ws.mergeCells('A2:L2');
      const r2 = ws.getCell('A2');
      r2.value = 'LAPORAN REKAPITULASI PEMBAYARAN & DAFTAR ULANG (DPP) SPMB';
      r2.font = { name: 'Calibri', size: 11.5, bold: true, color: { argb: 'FF0F172A' } };
      r2.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(2).height = 20;

      // Row 3: Alamat + Garis Kop
      ws.mergeCells('A3:L3');
      const r3 = ws.getCell('A3');
      r3.value = 'Jl. Masjid No. 33 Pagentan Singosari Malang 65153 • Telp: (0341) 458784 • Website: mtsalmaarif01.sch.id';
      r3.font = { name: 'Calibri', size: 9, color: { argb: 'FF64748B' } };
      r3.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(3).height = 17;
      for (let c = 1; c <= 12; c++) {
        ws.getRow(3).getCell(c).border = {
          bottom: { style: 'medium', color: { argb: 'FF059669' } },
        };
      }

      // Row 4: Info Periode & Filter
      ws.mergeCells('A4:L4');
      const r4 = ws.getCell('A4');
      r4.value = `Periode: ${periodeLabel}   |   Jalur: ${
        selectedJalur === 'semua' ? 'Semua Jalur' : selectedJalur.toUpperCase()
      }   |   Status: ${
        selectedStatus === 'semua' ? 'Semua' : selectedStatus.toUpperCase()
      }   |   Metode: ${
        selectedMetode === 'semua' ? 'Semua' : selectedMetode.toUpperCase()
      }   |   Dicetak: ${tglCetak}`;
      r4.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF047857' } };
      r4.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
      r4.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(4).height = 20;

      // Row 5: Ringkasan KPI
      ws.mergeCells('A5:L5');
      const r5 = ws.getCell('A5');
      r5.value = `Total Uang Masuk: Rp ${formatRupiah(summary.totalNominal)}   •   Jumlah: ${summary.countTransaksi} Calon Murid (${summary.countLunas} Lunas, ${summary.countCicilan} Cicilan)   •   Metode: ${summary.countTransfer} Transfer, ${summary.countTunai} Tunai`;
      r5.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF065F46' } };
      r5.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
      r5.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(5).height = 20;
      for (let c = 1; c <= 12; c++) {
        ws.getRow(5).getCell(c).border = {
          bottom: { style: 'thin', color: { argb: 'FFA7F3D0' } },
        };
      }

      // Row 6: Spacer
      ws.getRow(6).height = 8;

      // Row 7: Table Header
      const headers = [
        'NO',
        'TGL BAYAR',
        'NO. DAFTAR',
        'NAMA CALON MURID',
        'JALUR',
        'ASAL SD / MI',
        'METODE',
        'STATUS',
        'TOTAL TAGIHAN',
        'NOMINAL MASUK',
        'SISA TAGIHAN',
        'KETERANGAN',
      ];
      const headerRow = ws.getRow(7);
      headerRow.height = 28;
      headers.forEach((h, idx) => {
        const cell = headerRow.getCell(idx + 1);
        cell.value = h;
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = headerBorder;
      });

      // Data Rows (mulai baris 8)
      const dataStartRow = 8;
      processedPayments.forEach((p, idx) => {
        const rowNum = dataStartRow + idx;
        const row = ws.getRow(rowNum);
        row.height = 22;

        const isEven = idx % 2 === 1;
        const rowBg = isEven ? 'FFF8FAFC' : 'FFFFFFFF';
        const isLunas = p.statusBayar === 'lunas';
        const isTunai = (p.metodeBayar || '').toLowerCase().includes('tunai');

        const values = [
          idx + 1,
          formatTanggalIndo(p.tanggalBayar),
          p.nomorPendaftaran,
          p.namaLengkap,
          p.jalurPendaftaran,
          p.asalSekolah,
          p.metodeBayar,
          isLunas ? 'LUNAS' : 'CICILAN',
          p.tagihan || 0,
          p.nominalMasuk || 0,
          p.sisa || 0,
          p.keterangan || '-',
        ];

        values.forEach((val, colIdx) => {
          const cell = row.getCell(colIdx + 1);
          cell.value = val;
          cell.border = thinBorder;
          cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF1E293B' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };

          if (colIdx === 0 || colIdx === 1 || colIdx === 2 || colIdx === 4) {
            cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
          } else if (colIdx === 3) {
            cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
            cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
          } else if (colIdx === 5 || colIdx === 11) {
            cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
          } else if (colIdx === 6) {
            // Metode
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            cell.font = {
              name: 'Calibri',
              size: 9,
              bold: true,
              color: { argb: isTunai ? 'FF6D28D9' : 'FF1D4ED8' },
            };
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: isTunai ? 'FFF5F3FF' : 'FFEFF6FF' },
            };
          } else if (colIdx === 7) {
            // Status
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            cell.font = {
              name: 'Calibri',
              size: 9,
              bold: true,
              color: { argb: isLunas ? 'FF047857' : 'FFB45309' },
            };
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: isLunas ? 'FFD1FAE5' : 'FFFEF3C7' },
            };
          } else if (colIdx === 8 || colIdx === 9 || colIdx === 10) {
            // Rupiah columns
            cell.numFmt = currencyFmt;
            cell.alignment = { horizontal: 'right', vertical: 'middle' };
            if (colIdx === 9) {
              cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF047857' } };
            }
          }
        });
      });

      const dataEndRow = dataStartRow + processedPayments.length - 1;
      const totalRowNum = dataStartRow + processedPayments.length;
      const totalRow = ws.getRow(totalRowNum);
      totalRow.height = 26;

      ws.mergeCells(`A${totalRowNum}:H${totalRowNum}`);
      const totalLabelCell = totalRow.getCell(1);
      totalLabelCell.value = 'TOTAL KESELURUHAN PEMBAYARAN MASUK';
      totalLabelCell.alignment = { horizontal: 'right', vertical: 'middle' };

      if (processedPayments.length > 0) {
        totalRow.getCell(9).value = {
          formula: `SUM(I${dataStartRow}:I${dataEndRow})`,
          result: totalTagihanAll,
        };
        totalRow.getCell(10).value = {
          formula: `SUM(J${dataStartRow}:J${dataEndRow})`,
          result: summary.totalNominal,
        };
        totalRow.getCell(11).value = {
          formula: `SUM(K${dataStartRow}:K${dataEndRow})`,
          result: totalSisaAll,
        };
      } else {
        totalRow.getCell(9).value = 0;
        totalRow.getCell(10).value = 0;
        totalRow.getCell(11).value = 0;
      }
      totalRow.getCell(12).value = '';

      for (let c = 1; c <= 12; c++) {
        const cell = totalRow.getCell(c);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
        cell.border = totalBorder;
        cell.font = {
          name: 'Calibri',
          size: c === 10 ? 10.5 : 9.5,
          bold: true,
          color: { argb: 'FF065F46' },
        };
        if (c >= 9 && c <= 11) {
          cell.numFmt = currencyFmt;
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
        }
      }

      // ============================================================
      // 3 TANDA TANGAN SEJAJAR (KEPALA MADRASAH - BENDAHARA YAYASAN - BENDAHARA SPMB)
      // ============================================================
      const signStart = totalRowNum + 3;

      // Baris 1: Mengetahui / Singosari, tanggal
      ws.mergeCells(`A${signStart}:D${signStart}`);
      ws.mergeCells(`E${signStart}:H${signStart}`);
      ws.mergeCells(`I${signStart}:L${signStart}`);
      ws.getCell(`A${signStart}`).value = 'Mengetahui,';
      ws.getCell(`E${signStart}`).value = 'Mengetahui,';
      ws.getCell(`I${signStart}`).value = `Singosari, ${tglCetak}`;

      // Baris 2: Jabatan
      const roleRow = signStart + 1;
      ws.mergeCells(`A${roleRow}:D${roleRow}`);
      ws.mergeCells(`E${roleRow}:H${roleRow}`);
      ws.mergeCells(`I${roleRow}:L${roleRow}`);
      ws.getCell(`A${roleRow}`).value = 'Kepala Madrasah,';
      ws.getCell(`E${roleRow}`).value = 'Bendahara Yayasan,';
      ws.getCell(`I${roleRow}`).value = 'Bendahara SPMB,';

      [signStart, roleRow].forEach((rNum) => {
        ws.getRow(rNum).height = 17;
        ['A', 'E', 'I'].forEach((col) => {
          const cell = ws.getCell(`${col}${rNum}`);
          cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF334155' } };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        });
      });

      // Ruang tanda tangan 4 baris
      for (let rNum = signStart + 2; rNum <= signStart + 5; rNum++) {
        ws.getRow(rNum).height = 18;
      }

      // Baris Nama Pejabat (Bold + Underline)
      const nameRow = signStart + 6;
      ws.getRow(nameRow).height = 20;
      ws.mergeCells(`A${nameRow}:D${nameRow}`);
      ws.mergeCells(`E${nameRow}:H${nameRow}`);
      ws.mergeCells(`I${nameRow}:L${nameRow}`);
      ws.getCell(`A${nameRow}`).value = 'Dwi Retno Palupi, M.Pd.';
      ws.getCell(`E${nameRow}`).value = 'H. Moh. Mufid Habib, S.Ag';
      ws.getCell(`I${nameRow}`).value = 'S. Nur Ainy, S.Pd.';

      ['A', 'E', 'I'].forEach((col) => {
        const cell = ws.getCell(`${col}${nameRow}`);
        cell.font = {
          name: 'Calibri',
          size: 10.5,
          bold: true,
          underline: true,
          color: { argb: 'FF0F172A' },
        };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      });

      // ============================================================
      // SHEET 2: RINGKASAN KEUANGAN (TERSTYLING & SIAP CETAK)
      // ============================================================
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

      const wsSum = wb.addWorksheet('Ringkasan', {
        pageSetup: {
          paperSize: 9, // A4
          orientation: 'portrait',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 1,
          horizontalCentered: true,
          margins: { left: 0.45, right: 0.45, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
        },
        views: [{ showGridLines: true }],
      });

      wsSum.columns = [
        { width: 22 },
        { width: 14 },
        { width: 12 },
        { width: 12 },
        { width: 20 },
        { width: 20 },
      ];

      wsSum.mergeCells('A1:F1');
      wsSum.getCell('A1').value = 'MTs ALMAARIF 01 SINGOSARI MALANG';
      wsSum.getCell('A1').font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF065F46' } };
      wsSum.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
      wsSum.getRow(1).height = 22;

      wsSum.mergeCells('A2:F2');
      wsSum.getCell('A2').value = 'RINGKASAN PEMBAYARAN MASUK SPMB';
      wsSum.getCell('A2').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
      wsSum.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };
      wsSum.getRow(2).height = 19;

      wsSum.mergeCells('A3:F3');
      wsSum.getCell('A3').value = `Periode: ${periodeLabel}   •   Dicetak: ${tglCetak}`;
      wsSum.getCell('A3').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF047857' } };
      wsSum.getCell('A3').alignment = { horizontal: 'center', vertical: 'middle' };
      wsSum.getRow(3).height = 18;
      for (let c = 1; c <= 6; c++) {
        wsSum.getRow(3).getCell(c).border = { bottom: { style: 'medium', color: { argb: 'FF059669' } } };
      }

      // Sub-tabel 1: Per Metode Pembayaran
      wsSum.mergeCells('A5:F5');
      wsSum.getCell('A5').value = 'A. RINGKASAN PER METODE PEMBAYARAN';
      wsSum.getCell('A5').font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF065F46' } };
      wsSum.getRow(5).height = 20;

      wsSum.mergeCells('A6:B6');
      wsSum.mergeCells('C6:D6');
      wsSum.mergeCells('E6:F6');
      wsSum.getCell('A6').value = 'METODE PEMBAYARAN';
      wsSum.getCell('C6').value = 'JUMLAH TRANSAKSI';
      wsSum.getCell('E6').value = 'TOTAL NOMINAL MASUK';
      wsSum.getRow(6).height = 24;
      for (let c = 1; c <= 6; c++) {
        const cell = wsSum.getRow(6).getCell(c);
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = headerBorder;
      }

      const metodeRows = [
        ['Transfer Bank', summary.countTransfer, nominalTransfer],
        ['Tunai / Cash', summary.countTunai, nominalTunai],
      ];
      metodeRows.forEach((mRow, idx) => {
        const rNum = 7 + idx;
        wsSum.getRow(rNum).height = 21;
        wsSum.mergeCells(`A${rNum}:B${rNum}`);
        wsSum.mergeCells(`C${rNum}:D${rNum}`);
        wsSum.mergeCells(`E${rNum}:F${rNum}`);
        wsSum.getCell(`A${rNum}`).value = mRow[0];
        wsSum.getCell(`C${rNum}`).value = mRow[1];
        wsSum.getCell(`E${rNum}`).value = mRow[2];
        for (let c = 1; c <= 6; c++) {
          const cell = wsSum.getRow(rNum).getCell(c);
          cell.border = thinBorder;
          cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF1E293B' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF' } };
        }
        wsSum.getCell(`A${rNum}`).alignment = { horizontal: 'left', vertical: 'middle' };
        wsSum.getCell(`C${rNum}`).alignment = { horizontal: 'center', vertical: 'middle' };
        wsSum.getCell(`E${rNum}`).alignment = { horizontal: 'right', vertical: 'middle' };
        wsSum.getCell(`E${rNum}`).numFmt = currencyFmt;
      });

      // Total Metode (Row 9)
      wsSum.getRow(9).height = 23;
      wsSum.mergeCells('A9:B9');
      wsSum.mergeCells('C9:D9');
      wsSum.mergeCells('E9:F9');
      wsSum.getCell('A9').value = 'TOTAL';
      wsSum.getCell('C9').value = { formula: 'SUM(C7:C8)', result: summary.countTransaksi };
      wsSum.getCell('E9').value = { formula: 'SUM(E7:E8)', result: summary.totalNominal };
      for (let c = 1; c <= 6; c++) {
        const cell = wsSum.getRow(9).getCell(c);
        cell.border = totalBorder;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF065F46' } };
      }
      wsSum.getCell('A9').alignment = { horizontal: 'left', vertical: 'middle' };
      wsSum.getCell('C9').alignment = { horizontal: 'center', vertical: 'middle' };
      wsSum.getCell('E9').alignment = { horizontal: 'right', vertical: 'middle' };
      wsSum.getCell('E9').numFmt = currencyFmt;

      // Sub-tabel 2: Per Jalur Pendaftaran
      wsSum.mergeCells('A11:F11');
      wsSum.getCell('A11').value = 'B. RINGKASAN PER JALUR PENDAFTARAN';
      wsSum.getCell('A11').font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF065F46' } };
      wsSum.getRow(11).height = 20;

      const jalurHeaders = ['JALUR', 'JUMLAH MURID', 'LUNAS', 'CICILAN', 'TOTAL MASUK', 'SISA TAGIHAN'];
      wsSum.getRow(12).height = 24;
      jalurHeaders.forEach((h, i) => {
        const cell = wsSum.getRow(12).getCell(i + 1);
        cell.value = h;
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = headerBorder;
      });

      const jalurDataStart = 13;
      jalurEntries.forEach(([jalur, s], idx) => {
        const rNum = jalurDataStart + idx;
        const row = wsSum.getRow(rNum);
        row.height = 21;
        const vals = [jalur, s.count, s.lunas, s.cicilan, s.masuk, s.sisa];
        vals.forEach((v, ci) => {
          const cell = row.getCell(ci + 1);
          cell.value = v;
          cell.border = thinBorder;
          cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF1E293B' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF' } };
          if (ci === 0) cell.alignment = { horizontal: 'left', vertical: 'middle' };
          else if (ci <= 3) cell.alignment = { horizontal: 'center', vertical: 'middle' };
          else {
            cell.alignment = { horizontal: 'right', vertical: 'middle' };
            cell.numFmt = currencyFmt;
            if (ci === 4) cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF047857' } };
          }
        });
      });

      const jalurTotalRowNum = jalurDataStart + jalurEntries.length;
      const jTotRow = wsSum.getRow(jalurTotalRowNum);
      jTotRow.height = 23;
      jTotRow.getCell(1).value = 'TOTAL';
      if (jalurEntries.length > 0) {
        const endR = jalurTotalRowNum - 1;
        jTotRow.getCell(2).value = { formula: `SUM(B${jalurDataStart}:B${endR})`, result: summary.countTransaksi };
        jTotRow.getCell(3).value = { formula: `SUM(C${jalurDataStart}:C${endR})`, result: summary.countLunas };
        jTotRow.getCell(4).value = { formula: `SUM(D${jalurDataStart}:D${endR})`, result: summary.countCicilan };
        jTotRow.getCell(5).value = { formula: `SUM(E${jalurDataStart}:E${endR})`, result: summary.totalNominal };
        jTotRow.getCell(6).value = { formula: `SUM(F${jalurDataStart}:F${endR})`, result: totalSisaAll };
      } else {
        for (let c = 2; c <= 6; c++) jTotRow.getCell(c).value = 0;
      }
      for (let c = 1; c <= 6; c++) {
        const cell = jTotRow.getCell(c);
        cell.border = totalBorder;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF065F46' } };
        if (c === 1) cell.alignment = { horizontal: 'left', vertical: 'middle' };
        else if (c <= 4) cell.alignment = { horizontal: 'center', vertical: 'middle' };
        else {
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
          cell.numFmt = currencyFmt;
        }
      }

      // 3 Tanda Tangan di Sheet Ringkasan juga
      const sumSignStart = jalurTotalRowNum + 3;
      wsSum.mergeCells(`A${sumSignStart}:B${sumSignStart}`);
      wsSum.mergeCells(`C${sumSignStart}:D${sumSignStart}`);
      wsSum.mergeCells(`E${sumSignStart}:F${sumSignStart}`);
      wsSum.getCell(`A${sumSignStart}`).value = 'Mengetahui,';
      wsSum.getCell(`C${sumSignStart}`).value = 'Mengetahui,';
      wsSum.getCell(`E${sumSignStart}`).value = `Singosari, ${tglCetak}`;

      const sumRoleRow = sumSignStart + 1;
      wsSum.mergeCells(`A${sumRoleRow}:B${sumRoleRow}`);
      wsSum.mergeCells(`C${sumRoleRow}:D${sumRoleRow}`);
      wsSum.mergeCells(`E${sumRoleRow}:F${sumRoleRow}`);
      wsSum.getCell(`A${sumRoleRow}`).value = 'Kepala Madrasah,';
      wsSum.getCell(`C${sumRoleRow}`).value = 'Bendahara Yayasan,';
      wsSum.getCell(`E${sumRoleRow}`).value = 'Bendahara SPMB,';

      [sumSignStart, sumRoleRow].forEach((rNum) => {
        wsSum.getRow(rNum).height = 17;
        ['A', 'C', 'E'].forEach((col) => {
          const cell = wsSum.getCell(`${col}${rNum}`);
          cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF334155' } };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        });
      });

      for (let rNum = sumSignStart + 2; rNum <= sumSignStart + 5; rNum++) {
        wsSum.getRow(rNum).height = 18;
      }

      const sumNameRow = sumSignStart + 6;
      wsSum.getRow(sumNameRow).height = 20;
      wsSum.mergeCells(`A${sumNameRow}:B${sumNameRow}`);
      wsSum.mergeCells(`C${sumNameRow}:D${sumNameRow}`);
      wsSum.mergeCells(`E${sumNameRow}:F${sumNameRow}`);
      wsSum.getCell(`A${sumNameRow}`).value = 'Dwi Retno Palupi, M.Pd.';
      wsSum.getCell(`C${sumNameRow}`).value = 'H. Moh. Mufid Habib, S.Ag';
      wsSum.getCell(`E${sumNameRow}`).value = 'S. Nur Ainy, S.Pd.';

      ['A', 'C', 'E'].forEach((col) => {
        const cell = wsSum.getCell(`${col}${sumNameRow}`);
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: true,
          underline: true,
          color: { argb: 'FF0F172A' },
        };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      });

      // ============================================================
      // SHEET 3: REKAP POTONGAN PER JALUR LENGKAP DENGAN NAMA (JADI 1 SHEET)
      // ============================================================
      const potonganList: Array<{
        nomorPendaftaran: string;
        namaLengkap: string;
        jalurPendaftaran: string;
        asalSekolah: string;
        biaya: number;
        potongan: number;
        tagihan: number;
        keteranganPotongan: string;
      }> = [];

      data.forEach((item) => {
        const potongan = Number(item.potonganDaftarUlang || 0);
        if (potongan <= 0) return;

        const biaya =
          item.biayaDaftarUlang !== undefined && item.biayaDaftarUlang !== ''
            ? Number(item.biayaDaftarUlang)
            : 4500000;
        const tagihan = Math.max(0, biaya - potongan);
        const dibayar = Number(item.nominalDibayarDaftarUlang || 0);
        const statusBayar = dibayar >= tagihan ? 'lunas' : 'cicilan';

        if (
          selectedJalur !== 'semua' &&
          (item.jalurPendaftaran || '').toLowerCase() !== selectedJalur.toLowerCase()
        ) {
          return;
        }
        if (selectedStatus !== 'semua' && statusBayar !== selectedStatus) {
          return;
        }
        const studentMetode = (item.metodeBayarDaftarUlang || 'transfer').toLowerCase();
        if (selectedMetode !== 'semua' && studentMetode !== selectedMetode.toLowerCase()) {
          return;
        }
        if (startDate || endDate) {
          const riwayat =
            Array.isArray(item.riwayatBuktiDaftarUlang) && item.riwayatBuktiDaftarUlang.length > 0
              ? item.riwayatBuktiDaftarUlang
              : [];
          let tgl = getCleanDate(item.tglBayarDaftarUlang);
          if (!tgl && riwayat.length > 0) tgl = getCleanDate(riwayat[riwayat.length - 1].waktu);
          if (!tgl && item.timestamp) tgl = getCleanDate(item.timestamp);
          if (tgl) {
            if (startDate && tgl < startDate) return;
            if (endDate && tgl > endDate) return;
          }
        }

        potonganList.push({
          nomorPendaftaran: item.nomorPendaftaran || '-',
          namaLengkap: item.namaLengkap || '-',
          jalurPendaftaran: item.jalurPendaftaran || 'Reguler',
          asalSekolah: item.asalSekolah || '-',
          biaya,
          potongan,
          tagihan,
          keteranganPotongan:
            item.keteranganPotongan || item.catatanDaftarUlang || 'Keringanan / Potongan',
        });
      });

      const potByJalur = new Map<string, typeof potonganList>();
      potonganList.forEach((p) => {
        const key = p.jalurPendaftaran || 'Reguler';
        const arr = potByJalur.get(key) || [];
        arr.push(p);
        potByJalur.set(key, arr);
      });

      const potJalurEntries = Array.from(potByJalur.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([jalur, items]) => [
          jalur,
          items.sort((a, b) => (a.namaLengkap || '').localeCompare(b.namaLengkap || '')),
        ] as const);

      const grandTotalBiayaPot = potonganList.reduce((acc, p) => acc + p.biaya, 0);
      const grandTotalPotongan = potonganList.reduce((acc, p) => acc + p.potongan, 0);
      const grandTotalTagihanPot = potonganList.reduce((acc, p) => acc + p.tagihan, 0);

      const wsPot = wb.addWorksheet('Rekap Potongan', {
        pageSetup: {
          paperSize: 9, // A4
          orientation: 'landscape',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          horizontalCentered: true,
          margins: { left: 0.35, right: 0.35, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
        },
        views: [{ showGridLines: true }],
      });

      wsPot.columns = [
        { width: 5.5 },  // A: No
        { width: 16 },   // B: No. Daftar
        { width: 28 },   // C: Nama Calon Murid
        { width: 13.5 }, // D: Jalur
        { width: 24 },   // E: Asal SD/MI
        { width: 16 },   // F: Biaya Normal
        { width: 17 },   // G: Nominal Potongan
        { width: 16 },   // H: Tagihan Netto
        { width: 26 },   // I: Keterangan Potongan
      ];

      // Kop Sheet 3
      wsPot.mergeCells('A1:I1');
      wsPot.getCell('A1').value = 'MTs ALMAARIF 01 SINGOSARI MALANG';
      wsPot.getCell('A1').font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FF065F46' } };
      wsPot.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
      wsPot.getRow(1).height = 24;

      wsPot.mergeCells('A2:I2');
      wsPot.getCell('A2').value = 'REKAPITULASI POTONGAN / KERINGANAN BIAYA (DPP) PER JALUR - SPMB';
      wsPot.getCell('A2').font = { name: 'Calibri', size: 11.5, bold: true, color: { argb: 'FF0F172A' } };
      wsPot.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };
      wsPot.getRow(2).height = 20;

      wsPot.mergeCells('A3:I3');
      wsPot.getCell('A3').value = 'Jl. Masjid No. 33 Pagentan Singosari Malang 65153 • Telp: (0341) 458784 • Website: mtsalmaarif01.sch.id';
      wsPot.getCell('A3').font = { name: 'Calibri', size: 9, color: { argb: 'FF64748B' } };
      wsPot.getCell('A3').alignment = { horizontal: 'center', vertical: 'middle' };
      wsPot.getRow(3).height = 17;
      for (let c = 1; c <= 9; c++) {
        wsPot.getRow(3).getCell(c).border = { bottom: { style: 'medium', color: { argb: 'FF059669' } } };
      }

      wsPot.mergeCells('A4:I4');
      wsPot.getCell('A4').value = `Periode: ${periodeLabel}   |   Jalur: ${
        selectedJalur === 'semua' ? 'Semua Jalur' : selectedJalur.toUpperCase()
      }   |   Dicetak: ${tglCetak}`;
      wsPot.getCell('A4').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF047857' } };
      wsPot.getCell('A4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
      wsPot.getCell('A4').alignment = { horizontal: 'center', vertical: 'middle' };
      wsPot.getRow(4).height = 20;

      wsPot.mergeCells('A5:I5');
      wsPot.getCell('A5').value = `Total Penerima Potongan: ${potonganList.length} Calon Murid (${potJalurEntries.length} Jalur)   •   Total Nominal Potongan: Rp ${formatRupiah(grandTotalPotongan)}`;
      wsPot.getCell('A5').font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF065F46' } };
      wsPot.getCell('A5').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
      wsPot.getCell('A5').alignment = { horizontal: 'center', vertical: 'middle' };
      wsPot.getRow(5).height = 20;
      for (let c = 1; c <= 9; c++) {
        wsPot.getRow(5).getCell(c).border = { bottom: { style: 'thin', color: { argb: 'FFA7F3D0' } } };
      }

      // --- BAGIAN A: RINGKASAN POTONGAN PER JALUR ---
      let curRow = 7;
      wsPot.mergeCells(`A${curRow}:I${curRow}`);
      wsPot.getCell(`A${curRow}`).value = 'A. RINGKASAN POTONGAN PER JALUR';
      wsPot.getCell(`A${curRow}`).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF065F46' } };
      wsPot.getRow(curRow).height = 20;
      curRow++;

      // Header Ringkasan Potongan
      wsPot.getRow(curRow).height = 24;
      wsPot.mergeCells(`B${curRow}:C${curRow}`);
      wsPot.mergeCells(`E${curRow}:F${curRow}`);
      wsPot.mergeCells(`H${curRow}:I${curRow}`);
      wsPot.getCell(`A${curRow}`).value = 'NO';
      wsPot.getCell(`B${curRow}`).value = 'JALUR PENDAFTARAN';
      wsPot.getCell(`D${curRow}`).value = 'PENERIMA';
      wsPot.getCell(`E${curRow}`).value = 'TOTAL BIAYA NORMAL';
      wsPot.getCell(`G${curRow}`).value = 'TOTAL POTONGAN';
      wsPot.getCell(`H${curRow}`).value = 'TOTAL TAGIHAN NETTO';
      for (let c = 1; c <= 9; c++) {
        const cell = wsPot.getRow(curRow).getCell(c);
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = headerBorder;
      }
      curRow++;

      const sumPotStart = curRow;
      if (potJalurEntries.length === 0) {
        wsPot.mergeCells(`A${curRow}:I${curRow}`);
        wsPot.getCell(`A${curRow}`).value = 'Belum ada data calon murid yang menerima potongan pada filter ini.';
        wsPot.getCell(`A${curRow}`).alignment = { horizontal: 'center', vertical: 'middle' };
        wsPot.getCell(`A${curRow}`).font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF64748B' } };
        wsPot.getRow(curRow).height = 22;
        for (let c = 1; c <= 9; c++) wsPot.getRow(curRow).getCell(c).border = thinBorder;
        curRow++;
      } else {
        potJalurEntries.forEach(([jalur, items], idx) => {
          const sumBiaya = items.reduce((a, x) => a + x.biaya, 0);
          const sumPot = items.reduce((a, x) => a + x.potongan, 0);
          const sumTag = items.reduce((a, x) => a + x.tagihan, 0);

          wsPot.getRow(curRow).height = 21;
          wsPot.mergeCells(`B${curRow}:C${curRow}`);
          wsPot.mergeCells(`E${curRow}:F${curRow}`);
          wsPot.mergeCells(`H${curRow}:I${curRow}`);

          wsPot.getCell(`A${curRow}`).value = idx + 1;
          wsPot.getCell(`B${curRow}`).value = jalur;
          wsPot.getCell(`D${curRow}`).value = items.length;
          wsPot.getCell(`E${curRow}`).value = sumBiaya;
          wsPot.getCell(`G${curRow}`).value = sumPot;
          wsPot.getCell(`H${curRow}`).value = sumTag;

          const rowBg = idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
          for (let c = 1; c <= 9; c++) {
            const cell = wsPot.getRow(curRow).getCell(c);
            cell.border = thinBorder;
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
            cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF1E293B' } };
          }
          wsPot.getCell(`A${curRow}`).alignment = { horizontal: 'center', vertical: 'middle' };
          wsPot.getCell(`B${curRow}`).alignment = { horizontal: 'left', vertical: 'middle' };
          wsPot.getCell(`B${curRow}`).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
          wsPot.getCell(`D${curRow}`).alignment = { horizontal: 'center', vertical: 'middle' };
          wsPot.getCell(`E${curRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
          wsPot.getCell(`E${curRow}`).numFmt = currencyFmt;
          wsPot.getCell(`G${curRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
          wsPot.getCell(`G${curRow}`).numFmt = currencyFmt;
          wsPot.getCell(`G${curRow}`).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFB45309' } };
          wsPot.getCell(`H${curRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
          wsPot.getCell(`H${curRow}`).numFmt = currencyFmt;
          curRow++;
        });

        const sumPotEnd = curRow - 1;
        wsPot.getRow(curRow).height = 24;
        wsPot.mergeCells(`A${curRow}:C${curRow}`);
        wsPot.mergeCells(`E${curRow}:F${curRow}`);
        wsPot.mergeCells(`H${curRow}:I${curRow}`);
        wsPot.getCell(`A${curRow}`).value = 'TOTAL KESELURUHAN POTONGAN';
        wsPot.getCell(`D${curRow}`).value = {
          formula: `SUM(D${sumPotStart}:D${sumPotEnd})`,
          result: potonganList.length,
        };
        wsPot.getCell(`E${curRow}`).value = {
          formula: `SUM(E${sumPotStart}:E${sumPotEnd})`,
          result: grandTotalBiayaPot,
        };
        wsPot.getCell(`G${curRow}`).value = {
          formula: `SUM(G${sumPotStart}:G${sumPotEnd})`,
          result: grandTotalPotongan,
        };
        wsPot.getCell(`H${curRow}`).value = {
          formula: `SUM(H${sumPotStart}:H${sumPotEnd})`,
          result: grandTotalTagihanPot,
        };
        for (let c = 1; c <= 9; c++) {
          const cell = wsPot.getRow(curRow).getCell(c);
          cell.border = totalBorder;
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF065F46' } };
        }
        wsPot.getCell(`A${curRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
        wsPot.getCell(`D${curRow}`).alignment = { horizontal: 'center', vertical: 'middle' };
        ['E', 'G', 'H'].forEach((col) => {
          wsPot.getCell(`${col}${curRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
          wsPot.getCell(`${col}${curRow}`).numFmt = currencyFmt;
        });
        curRow++;
      }

      // --- BAGIAN B: DAFTAR LENGKAP PENERIMA POTONGAN PER JALUR ---
      curRow += 1;
      wsPot.mergeCells(`A${curRow}:I${curRow}`);
      wsPot.getCell(`A${curRow}`).value = 'B. DAFTAR LENGKAP NAMA PENERIMA POTONGAN PER JALUR';
      wsPot.getCell(`A${curRow}`).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF065F46' } };
      wsPot.getRow(curRow).height = 20;
      curRow++;

      const potDetailHeaders = [
        'NO',
        'NO. DAFTAR',
        'NAMA CALON MURID',
        'JALUR',
        'ASAL SD / MI',
        'BIAYA NORMAL',
        'NOMINAL POTONGAN',
        'TAGIHAN NETTO',
        'KETERANGAN POTONGAN',
      ];
      wsPot.getRow(curRow).height = 26;
      potDetailHeaders.forEach((h, i) => {
        const cell = wsPot.getRow(curRow).getCell(i + 1);
        cell.value = h;
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = headerBorder;
      });
      curRow++;

      if (potJalurEntries.length === 0) {
        wsPot.mergeCells(`A${curRow}:I${curRow}`);
        wsPot.getCell(`A${curRow}`).value = 'Tidak ada rincian nama penerima potongan.';
        wsPot.getCell(`A${curRow}`).alignment = { horizontal: 'center', vertical: 'middle' };
        wsPot.getCell(`A${curRow}`).font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF64748B' } };
        wsPot.getRow(curRow).height = 22;
        for (let c = 1; c <= 9; c++) wsPot.getRow(curRow).getCell(c).border = thinBorder;
        curRow++;
      } else {
        let globalNo = 1;
        const subtotalRowNums: number[] = [];

        potJalurEntries.forEach(([jalur, items]) => {
          // Banner sub-kelompok per jalur
          wsPot.mergeCells(`A${curRow}:I${curRow}`);
          wsPot.getCell(`A${curRow}`).value = `JALUR: ${jalur.toUpperCase()} (${items.length} Calon Murid)`;
          wsPot.getCell(`A${curRow}`).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF065F46' } };
          wsPot.getCell(`A${curRow}`).alignment = { horizontal: 'left', vertical: 'middle' };
          wsPot.getRow(curRow).height = 21;
          for (let c = 1; c <= 9; c++) {
            const cell = wsPot.getRow(curRow).getCell(c);
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
            cell.border = thinBorder;
          }
          curRow++;

          const grpStart = curRow;
          items.forEach((p, idx) => {
            const row = wsPot.getRow(curRow);
            row.height = 22;
            const rowBg = idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
            const vals = [
              globalNo++,
              p.nomorPendaftaran,
              p.namaLengkap,
              p.jalurPendaftaran,
              p.asalSekolah,
              p.biaya,
              p.potongan,
              p.tagihan,
              p.keteranganPotongan,
            ];
            vals.forEach((v, ci) => {
              const cell = row.getCell(ci + 1);
              cell.value = v;
              cell.border = thinBorder;
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
              cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF1E293B' } };
              if (ci === 0 || ci === 1 || ci === 3) {
                cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
              } else if (ci === 2) {
                cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
                cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
              } else if (ci === 4 || ci === 8) {
                cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
              } else {
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
                cell.numFmt = currencyFmt;
                if (ci === 6) {
                  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
                  cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFB45309' } };
                }
              }
            });
            curRow++;
          });

          const grpEnd = curRow - 1;
          const subBiaya = items.reduce((a, x) => a + x.biaya, 0);
          const subPot = items.reduce((a, x) => a + x.potongan, 0);
          const subTag = items.reduce((a, x) => a + x.tagihan, 0);

          // Subtotal per Jalur
          wsPot.getRow(curRow).height = 22;
          wsPot.mergeCells(`A${curRow}:E${curRow}`);
          wsPot.getCell(`A${curRow}`).value = `Subtotal Jalur ${jalur} (${items.length} Calon Murid)`;
          wsPot.getCell(`F${curRow}`).value = { formula: `SUM(F${grpStart}:F${grpEnd})`, result: subBiaya };
          wsPot.getCell(`G${curRow}`).value = { formula: `SUM(G${grpStart}:G${grpEnd})`, result: subPot };
          wsPot.getCell(`H${curRow}`).value = { formula: `SUM(H${grpStart}:H${grpEnd})`, result: subTag };
          wsPot.getCell(`I${curRow}`).value = '';
          for (let c = 1; c <= 9; c++) {
            const cell = wsPot.getRow(curRow).getCell(c);
            cell.border = thinBorder;
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
            cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
          }
          wsPot.getCell(`A${curRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
          ['F', 'G', 'H'].forEach((col) => {
            wsPot.getCell(`${col}${curRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
            wsPot.getCell(`${col}${curRow}`).numFmt = currencyFmt;
          });
          wsPot.getCell(`G${curRow}`).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFB45309' } };
          subtotalRowNums.push(curRow);
          curRow++;
        });

        // Grand Total Potongan (menjumlahkan seluruh baris subtotal jalur)
        wsPot.getRow(curRow).height = 26;
        wsPot.mergeCells(`A${curRow}:E${curRow}`);
        wsPot.getCell(`A${curRow}`).value = `GRAND TOTAL POTONGAN SELURUH JALUR (${potonganList.length} Calon Murid)`;
        wsPot.getCell(`F${curRow}`).value = {
          formula: `SUM(${subtotalRowNums.map((r) => `F${r}`).join(',')})`,
          result: grandTotalBiayaPot,
        };
        wsPot.getCell(`G${curRow}`).value = {
          formula: `SUM(${subtotalRowNums.map((r) => `G${r}`).join(',')})`,
          result: grandTotalPotongan,
        };
        wsPot.getCell(`H${curRow}`).value = {
          formula: `SUM(${subtotalRowNums.map((r) => `H${r}`).join(',')})`,
          result: grandTotalTagihanPot,
        };
        wsPot.getCell(`I${curRow}`).value = '';
        for (let c = 1; c <= 9; c++) {
          const cell = wsPot.getRow(curRow).getCell(c);
          cell.border = totalBorder;
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
          cell.font = { name: 'Calibri', size: c === 7 ? 10.5 : 9.5, bold: true, color: { argb: 'FF065F46' } };
        }
        wsPot.getCell(`A${curRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
        ['F', 'G', 'H'].forEach((col) => {
          wsPot.getCell(`${col}${curRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
          wsPot.getCell(`${col}${curRow}`).numFmt = currencyFmt;
        });
        curRow++;
      }

      // 3 Tanda Tangan Sejajar di Sheet 3
      const potSignStart = curRow + 2;
      wsPot.mergeCells(`A${potSignStart}:C${potSignStart}`);
      wsPot.mergeCells(`D${potSignStart}:F${potSignStart}`);
      wsPot.mergeCells(`G${potSignStart}:I${potSignStart}`);
      wsPot.getCell(`A${potSignStart}`).value = 'Mengetahui,';
      wsPot.getCell(`D${potSignStart}`).value = 'Mengetahui,';
      wsPot.getCell(`G${potSignStart}`).value = `Singosari, ${tglCetak}`;

      const potRoleRow = potSignStart + 1;
      wsPot.mergeCells(`A${potRoleRow}:C${potRoleRow}`);
      wsPot.mergeCells(`D${potRoleRow}:F${potRoleRow}`);
      wsPot.mergeCells(`G${potRoleRow}:I${potRoleRow}`);
      wsPot.getCell(`A${potRoleRow}`).value = 'Kepala Madrasah,';
      wsPot.getCell(`D${potRoleRow}`).value = 'Bendahara Yayasan,';
      wsPot.getCell(`G${potRoleRow}`).value = 'Bendahara SPMB,';

      [potSignStart, potRoleRow].forEach((rNum) => {
        wsPot.getRow(rNum).height = 17;
        ['A', 'D', 'G'].forEach((col) => {
          const cell = wsPot.getCell(`${col}${rNum}`);
          cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF334155' } };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        });
      });

      for (let rNum = potSignStart + 2; rNum <= potSignStart + 5; rNum++) {
        wsPot.getRow(rNum).height = 18;
      }

      const potNameRow = potSignStart + 6;
      wsPot.getRow(potNameRow).height = 20;
      wsPot.mergeCells(`A${potNameRow}:C${potNameRow}`);
      wsPot.mergeCells(`D${potNameRow}:F${potNameRow}`);
      wsPot.mergeCells(`G${potNameRow}:I${potNameRow}`);
      wsPot.getCell(`A${potNameRow}`).value = 'Dwi Retno Palupi, M.Pd.';
      wsPot.getCell(`D${potNameRow}`).value = 'H. Moh. Mufid Habib, S.Ag';
      wsPot.getCell(`G${potNameRow}`).value = 'S. Nur Ainy, S.Pd.';

      ['A', 'D', 'G'].forEach((col) => {
        const cell = wsPot.getCell(`${col}${potNameRow}`);
        cell.font = {
          name: 'Calibri',
          size: 10.5,
          bold: true,
          underline: true,
          color: { argb: 'FF0F172A' },
        };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      });

      // Tulis buffer & download
      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });

      const cleanStart = startDate || 'awal';
      const cleanEnd = endDate || 'akhir';
      const filename = `Rekap_Pembayaran_SPMB_MTs01_${cleanStart}_sd_${cleanEnd}.xlsx`;
      saveAs(blob, filename);

      Swal.fire({
        icon: 'success',
        title: 'Excel Siap Cetak Berhasil Diunduh',
        text: `File ${filename} sudah rapi dengan tabel bergaris & 3 tanda tangan.`,
        timer: 2200,
        showConfirmButton: false,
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
