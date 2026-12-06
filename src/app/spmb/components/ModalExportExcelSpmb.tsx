'use client';

import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import Swal from 'sweetalert2';
import { getApplicantLocation } from './MonitoringSpmb';

interface ModalExportExcelSpmbProps {
  isOpen: boolean;
  onClose: () => void;
  applicants: any[];
  filteredApplicants: any[];
  selectedIds: (string | number)[];
  isTableFiltered: boolean;
}

type ExportSource = 'multi_jalur' | 'table_filtered' | 'selected';

function sanitizeSheetName(name: string, used: Set<string>): string {
  const cleaned = (name || 'Sheet')
    .replace(/[\\/?*\[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 28) || 'Jalur';

  let candidate = cleaned;
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
    counter++;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export function exportSpmbRowsToExcel(
  exportList: any[],
  options?: {
    filenameSuffix?: string;
    splitSheetPerJalur?: boolean;
  }
) {
  if (!exportList || exportList.length === 0) {
    Swal.fire({
      icon: 'info',
      title: 'Tidak Ada Data',
      text: 'Tidak ada data pendaftar yang dapat diekspor ke Excel.',
      confirmButtonColor: '#059669',
    });
    return;
  }

  const formatVerif = (v: string) => {
    const s = (v || 'menunggu').toLowerCase();
    if (s === 'valid') return 'Valid';
    if (s === 'perbaikan') return 'Perlu Perbaikan';
    return 'Menunggu';
  };

  const formatStatusPenerimaan = (v: string) => {
    const s = (v || 'proses').toLowerCase();
    if (s === 'diterima') return 'Diterima';
    if (s === 'cadangan') return 'Cadangan';
    if (s === 'tidak_diterima') return 'Tidak Diterima';
    return 'Dalam Proses';
  };

  const formatStatusDU = (v: string) => {
    const s = (v || 'belum_bayar').toLowerCase();
    if (s === 'lunas') return 'Lunas';
    if (s === 'cicilan' || s === 'sebagian') return 'Cicilan / Sebagian';
    if (s === 'menunggu_verifikasi') return 'Menunggu Verifikasi';
    return 'Belum Bayar';
  };

  const COL_WIDTHS = [
    { wch: 5 },  // No
    { wch: 20 }, // Waktu Daftar
    { wch: 20 }, // No. Pendaftaran
    { wch: 28 }, // Nama Lengkap
    { wch: 15 }, // NISN
    { wch: 14 }, // Jenis Kelamin
    { wch: 26 }, // TTL
    { wch: 10 }, // Agama
    { wch: 18 }, // Jalur
    { wch: 28 }, // Asal Sekolah
    { wch: 14 }, // NPSN
    { wch: 28 }, // Alamat Sekolah
    { wch: 36 }, // Alamat Lengkap
    { wch: 22 }, // Wilayah
    { wch: 24 }, // Nama Ayah
    { wch: 16 }, // Pendidikan Ayah
    { wch: 20 }, // Pekerjaan Ayah
    { wch: 16 }, // WA Ayah
    { wch: 24 }, // Nama Ibu
    { wch: 16 }, // Pendidikan Ibu
    { wch: 20 }, // Pekerjaan Ibu
    { wch: 16 }, // WA Ibu
    { wch: 24 }, // Prestasi
    { wch: 15 }, // Verifikasi KK
    { wch: 26 }, // Catatan KK
    { wch: 16 }, // Verifikasi Rapor
    { wch: 26 }, // Catatan Rapor
    { wch: 34 }, // Jadwal Wawancara
    { wch: 14 }, // Sesi
    { wch: 24 }, // Penguji / Ruang
    { wch: 16 }, // Status Penerimaan
    { wch: 36 }, // Catatan Penerimaan
    { wch: 18 }, // Status DU
    { wch: 20 }, // Nominal DU
  ];

  const mapItemsToRows = (items: any[]) =>
    items.map((item, idx) => {
      const lokasi = getApplicantLocation(item.alamatLengkap || '', item.alamatSekolahAsal || '');
      const detailJadwal = item.detailJadwalTes || null;
      const pengujiRuang = detailJadwal
        ? [detailJadwal.penguji, detailJadwal.ruang].filter(Boolean).join(' - ')
        : '';

      return {
        No: idx + 1,
        'Waktu Daftar': item.timestamp || '-',
        'No. Pendaftaran': item.nomorPendaftaran || '-',
        'Nama Lengkap': item.namaLengkap || '-',
        NISN: item.nisn ? String(item.nisn) : '-',
        'Jenis Kelamin': item.jenisKelamin || '-',
        'Tempat, Tanggal Lahir': item.tempatTanggalLahir || '-',
        Agama: item.agama || '-',
        'Jalur Pendaftaran': item.jalurPendaftaran || '-',
        'Asal Sekolah': item.asalSekolah || '-',
        'NPSN Asal Sekolah': item.npsnSekolahAsal ? String(item.npsnSekolahAsal) : '-',
        'Alamat Sekolah Asal': item.alamatSekolahAsal || '-',
        'Alamat Lengkap': item.alamatLengkap || '-',
        Wilayah: lokasi || '-',
        'Nama Ayah': item.namaAyah || '-',
        'Pendidikan Ayah': item.pendidikanAyah || '-',
        'Pekerjaan Ayah': item.pekerjaanAyah || '-',
        'No. WA Ayah': item.nomorWaAyah ? String(item.nomorWaAyah) : '-',
        'Nama Ibu': item.namaIbu || '-',
        'Pendidikan Ibu': item.pendidikanIbu || '-',
        'Pekerjaan Ibu': item.pekerjaanIbu || '-',
        'No. WA Ibu': item.nomorWaIbu ? String(item.nomorWaIbu) : '-',
        Prestasi: item.prestasi || '-',
        'Verifikasi KK': formatVerif(item.statusVerifikasi),
        'Catatan KK': item.catatanVerifikasi || '-',
        'Verifikasi Rapor': formatVerif(item.statusVerifikasiRapor),
        'Catatan Rapor': item.catatanVerifikasiRapor || '-',
        'Jadwal Wawancara': item.jadwalTes || 'Belum Dijadwalkan',
        'Sesi Wawancara': detailJadwal?.sesi || '-',
        'Penguji / Ruang': pengujiRuang || '-',
        'Status Penerimaan': formatStatusPenerimaan(item.statusKelulusan),
        'Catatan Penerimaan': item.catatanKelulusan || '-',
        'Status Daftar Ulang': formatStatusDU(item.statusDaftarUlang),
        'Nominal Daftar Ulang (Rp)': Number(item.nominalDibayarDaftarUlang || 0),
      };
    });

  const wb = XLSX.utils.book_new();
  const usedSheetNames = new Set<string>();

  // Sheet 1: Data Pendaftar Gabungan
  const wsData = XLSX.utils.json_to_sheet(mapItemsToRows(exportList));
  wsData['!cols'] = COL_WIDTHS;
  const mainSheetName = sanitizeSheetName('Data Pendaftar SPMB', usedSheetNames);
  XLSX.utils.book_append_sheet(wb, wsData, mainSheetName);

  // Sheet 2: Ringkasan Rekap per Jalur
  const jalurGroupMap = new Map<string, any[]>();
  const jalurStatMap = new Map<
    string,
    {
      total: number;
      diterima: number;
      cadangan: number;
      tidakDiterima: number;
      proses: number;
      kkValid: number;
      raporValid: number;
      sudahJadwal: number;
    }
  >();

  for (const item of exportList) {
    const jalur = (item.jalurPendaftaran || 'Reguler').trim();
    if (!jalurGroupMap.has(jalur)) jalurGroupMap.set(jalur, []);
    jalurGroupMap.get(jalur)!.push(item);

    if (!jalurStatMap.has(jalur)) {
      jalurStatMap.set(jalur, {
        total: 0,
        diterima: 0,
        cadangan: 0,
        tidakDiterima: 0,
        proses: 0,
        kkValid: 0,
        raporValid: 0,
        sudahJadwal: 0,
      });
    }
    const stat = jalurStatMap.get(jalur)!;
    stat.total++;
    const st = (item.statusKelulusan || 'proses').toLowerCase();
    if (st === 'diterima') stat.diterima++;
    else if (st === 'cadangan') stat.cadangan++;
    else if (st === 'tidak_diterima') stat.tidakDiterima++;
    else stat.proses++;

    if ((item.statusVerifikasi || '').toLowerCase() === 'valid') stat.kkValid++;
    if ((item.statusVerifikasiRapor || '').toLowerCase() === 'valid') stat.raporValid++;
    if (item.jadwalTes && String(item.jadwalTes).trim()) stat.sudahJadwal++;
  }

  const sortedJalurs = Array.from(jalurStatMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));

  const summaryRows: any[] = sortedJalurs.map(([jalur, s]) => ({
    'Jalur Pendaftaran': jalur,
    'Total Pendaftar': s.total,
    Diterima: s.diterima,
    Cadangan: s.cadangan,
    'Tidak Diterima': s.tidakDiterima,
    'Dalam Proses': s.proses,
    'KK Valid': s.kkValid,
    'Rapor Valid': s.raporValid,
    'Sudah Dijadwalkan': s.sudahJadwal,
  }));

  summaryRows.push({
    'Jalur Pendaftaran': 'TOTAL',
    'Total Pendaftar': exportList.length,
    Diterima: summaryRows.reduce((a, b) => a + b.Diterima, 0),
    Cadangan: summaryRows.reduce((a, b) => a + b.Cadangan, 0),
    'Tidak Diterima': summaryRows.reduce((a, b) => a + b['Tidak Diterima'], 0),
    'Dalam Proses': summaryRows.reduce((a, b) => a + b['Dalam Proses'], 0),
    'KK Valid': summaryRows.reduce((a, b) => a + b['KK Valid'], 0),
    'Rapor Valid': summaryRows.reduce((a, b) => a + b['Rapor Valid'], 0),
    'Sudah Dijadwalkan': summaryRows.reduce((a, b) => a + b['Sudah Dijadwalkan'], 0),
  });

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 24 },
    { wch: 16 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 18 },
  ];
  const summarySheetName = sanitizeSheetName('Ringkasan Rekap', usedSheetNames);
  XLSX.utils.book_append_sheet(wb, wsSummary, summarySheetName);

  // Optional: Sheet terpisah per jalur
  if (options?.splitSheetPerJalur && sortedJalurs.length > 1) {
    for (const [jalur] of sortedJalurs) {
      const items = jalurGroupMap.get(jalur) || [];
      if (items.length === 0) continue;
      const wsJalur = XLSX.utils.json_to_sheet(mapItemsToRows(items));
      wsJalur['!cols'] = COL_WIDTHS;
      const sheetName = sanitizeSheetName(jalur, usedSheetNames);
      XLSX.utils.book_append_sheet(wb, wsJalur, sheetName);
    }
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const cleanSuffix = options?.filenameSuffix
    ? `_${options.filenameSuffix.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40)}`
    : '';
  XLSX.writeFile(wb, `Rekap_Pendaftar_SPMB_${dateStamp}${cleanSuffix}.xlsx`);
}

export default function ModalExportExcelSpmb({
  isOpen,
  onClose,
  applicants,
  filteredApplicants,
  selectedIds,
  isTableFiltered,
}: ModalExportExcelSpmbProps) {
  const [source, setSource] = useState<ExportSource>('multi_jalur');
  const [selectedJalurs, setSelectedJalurs] = useState<string[]>([]);
  const [filterStatus, setFilterStatus] = useState<string>('semua');
  const [filterKk, setFilterKk] = useState<string>('semua');
  const [filterRapor, setFilterRapor] = useState<string>('semua');
  const [splitSheetPerJalur, setSplitSheetPerJalur] = useState<boolean>(false);

  const jalurOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of applicants) {
      const j = (a.jalurPendaftaran || 'Reguler').trim();
      counts.set(j, (counts.get(j) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [applicants]);

  useEffect(() => {
    if (!isOpen) return;
    setSource('multi_jalur');
    setSelectedJalurs(jalurOptions.map((j) => j.name));
    setFilterStatus('semua');
    setFilterKk('semua');
    setFilterRapor('semua');
    setSplitSheetPerJalur(false);
  }, [isOpen, jalurOptions]);

  const toggleJalur = (name: string) => {
    setSelectedJalurs((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const matchedRows = useMemo(() => {
    if (source === 'selected') {
      const set = new Set(selectedIds.map(String));
      return applicants.filter((a) => set.has(String(a.rowNumber)));
    }
    if (source === 'table_filtered') {
      return filteredApplicants;
    }

    if (selectedJalurs.length === 0) return [];

    return applicants.filter((item) => {
      const jalur = (item.jalurPendaftaran || 'Reguler').trim();
      if (!selectedJalurs.includes(jalur)) return false;

      if (filterStatus !== 'semua') {
        const st = (item.statusKelulusan || 'proses').toLowerCase();
        if (st !== filterStatus) return false;
      }

      if (filterKk !== 'semua') {
        const kk = (item.statusVerifikasi || 'menunggu').toLowerCase();
        if (kk !== filterKk) return false;
      }

      if (filterRapor !== 'semua') {
        const rp = (item.statusVerifikasiRapor || 'menunggu').toLowerCase();
        if (rp !== filterRapor) return false;
      }

      return true;
    });
  }, [applicants, filteredApplicants, selectedIds, source, selectedJalurs, filterStatus, filterKk, filterRapor]);

  const distinctMatchedJalurs = useMemo(() => {
    return Array.from(new Set(matchedRows.map((r) => (r.jalurPendaftaran || 'Reguler').trim())));
  }, [matchedRows]);

  const handleDownload = () => {
    if (matchedRows.length === 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Data Kosong',
        text: 'Pilih minimal satu jalur atau ubah filter agar ada data murid yang diekspor.',
        confirmButtonColor: '#15803d',
      });
      return;
    }

    let suffix = '';
    if (source === 'selected') {
      suffix = 'Terpilih';
    } else if (source === 'table_filtered') {
      suffix = isTableFiltered ? 'Terfilter' : 'Semua';
    } else if (selectedJalurs.length === jalurOptions.length) {
      suffix = filterStatus !== 'semua' ? `SemuaJalur_${filterStatus}` : 'SemuaJalur';
    } else if (selectedJalurs.length <= 2) {
      suffix = selectedJalurs.join('_');
    } else {
      suffix = `${selectedJalurs.length}_Jalur`;
    }

    exportSpmbRowsToExcel(matchedRows, {
      filenameSuffix: suffix,
      splitSheetPerJalur,
    });
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1050,
        background: 'rgba(15, 23, 42, 0.6)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '14px',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#ffffff',
          borderRadius: '18px',
          width: '100%',
          maxWidth: '680px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.3)',
        }}
      >
        {/* Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #166534 0%, #15803d 60%, #16a34a 100%)',
            color: 'white',
            padding: '16px 22px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '11px',
                background: 'rgba(255,255,255,0.18)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.2rem',
                flexShrink: 0,
              }}
            >
              <i className="fas fa-file-excel"></i>
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
                Export Excel Data Pendaftar SPMB
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', opacity: 0.9 }}>
                Pilih beberapa jalur sekaligus atau ekspor sesuai filter tabel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.16)',
              border: 'none',
              color: 'white',
              width: '34px',
              height: '34px',
              borderRadius: '9px',
              cursor: 'pointer',
              fontSize: '0.95rem',
            }}
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '18px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* 1. Sumber Data */}
          <div>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#0f172a', marginBottom: '8px' }}>
              1. Pilih Sumber Data
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setSource('multi_jalur')}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: `2px solid ${source === 'multi_jalur' ? '#15803d' : '#e2e8f0'}`,
                  background: source === 'multi_jalur' ? '#f0fdf4' : 'white',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontSize: '0.82rem', fontWeight: 800, color: source === 'multi_jalur' ? '#166534' : '#1e293b' }}>
                  <i className="fas fa-tags" style={{ marginRight: '6px' }}></i>
                  Pilih Jalur (Multi)
                </div>
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                  Centang 1 atau beberapa jalur
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSource('table_filtered')}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: `2px solid ${source === 'table_filtered' ? '#15803d' : '#e2e8f0'}`,
                  background: source === 'table_filtered' ? '#f0fdf4' : 'white',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontSize: '0.82rem', fontWeight: 800, color: source === 'table_filtered' ? '#166534' : '#1e293b' }}>
                  <i className="fas fa-filter" style={{ marginRight: '6px' }}></i>
                  Filter Tabel ({filteredApplicants.length})
                </div>
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                  {isTableFiltered ? 'Sesuai hasil filter aktif' : 'Seluruh data di tabel'}
                </div>
              </button>

              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => setSource('selected')}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: `2px solid ${source === 'selected' ? '#15803d' : '#e2e8f0'}`,
                  background: selectedIds.length === 0 ? '#f1f5f9' : source === 'selected' ? '#f0fdf4' : 'white',
                  opacity: selectedIds.length === 0 ? 0.55 : 1,
                  cursor: selectedIds.length === 0 ? 'not-allowed' : 'pointer',
                }}
              >
                <div style={{ fontSize: '0.82rem', fontWeight: 800, color: source === 'selected' ? '#166534' : '#1e293b' }}>
                  <i className="fas fa-check-square" style={{ marginRight: '6px' }}></i>
                  Tercentang ({selectedIds.length})
                </div>
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>
                  {selectedIds.length > 0 ? `${selectedIds.length} murid dicentang` : 'Belum ada centang'}
                </div>
              </button>
            </div>
          </div>

          {/* 2. Multi-pilih Jalur & Filter Tambahan */}
          {source === 'multi_jalur' && (
            <>
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', flexWrap: 'wrap', gap: '6px' }}>
                  <label style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>
                    2. Pilih Jalur Pendaftaran ({selectedJalurs.length}/{jalurOptions.length} dipilih)
                  </label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => setSelectedJalurs(jalurOptions.map((j) => j.name))}
                      style={{ background: 'none', border: 'none', color: '#15803d', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                    >
                      Pilih Semua
                    </button>
                    <span style={{ color: '#cbd5e1' }}>|</span>
                    <button
                      type="button"
                      onClick={() => setSelectedJalurs([])}
                      style={{ background: 'none', border: 'none', color: '#64748b', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {jalurOptions.map((j) => {
                    const active = selectedJalurs.includes(j.name);
                    return (
                      <button
                        key={j.name}
                        type="button"
                        onClick={() => toggleJalur(j.name)}
                        style={{
                          padding: '7px 12px',
                          borderRadius: '999px',
                          border: `1.5px solid ${active ? '#15803d' : '#cbd5e1'}`,
                          background: active ? '#dcfce7' : 'white',
                          color: active ? '#166534' : '#475569',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '7px',
                          transition: 'all 0.12s ease',
                        }}
                      >
                        <i
                          className={`fas ${active ? 'fa-check-circle' : 'fa-circle'}`}
                          style={{ fontSize: '0.78rem', opacity: active ? 1 : 0.3 }}
                        ></i>
                        <span>{j.name}</span>
                        <span
                          style={{
                            background: active ? '#15803d' : '#e2e8f0',
                            color: active ? 'white' : '#475569',
                            borderRadius: '999px',
                            padding: '1px 7px',
                            fontSize: '0.72rem',
                          }}
                        >
                          {j.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Filter Tambahan Opsional */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                    Status Penerimaan
                  </label>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.8rem', background: 'white' }}
                  >
                    <option value="semua">Semua Status</option>
                    <option value="diterima">Diterima</option>
                    <option value="cadangan">Cadangan</option>
                    <option value="tidak_diterima">Tidak Diterima</option>
                    <option value="proses">Dalam Proses</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                    Verifikasi KK
                  </label>
                  <select
                    value={filterKk}
                    onChange={(e) => setFilterKk(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.8rem', background: 'white' }}
                  >
                    <option value="semua">Semua KK</option>
                    <option value="valid">Valid</option>
                    <option value="menunggu">Menunggu</option>
                    <option value="perbaikan">Perlu Perbaikan</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                    Verifikasi Rapor
                  </label>
                  <select
                    value={filterRapor}
                    onChange={(e) => setFilterRapor(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.8rem', background: 'white' }}
                  >
                    <option value="semua">Semua Rapor</option>
                    <option value="valid">Valid</option>
                    <option value="menunggu">Menunggu</option>
                    <option value="perbaikan">Perlu Perbaikan</option>
                  </select>
                </div>
              </div>
            </>
          )}

          {/* Opsi Pisah Sheet per Jalur */}
          {distinctMatchedJalurs.length > 1 && (
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                padding: '11px 14px',
                borderRadius: '10px',
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={splitSheetPerJalur}
                onChange={(e) => setSplitSheetPerJalur(e.target.checked)}
                style={{ width: '16px', height: '16px', marginTop: '2px', accentColor: '#15803d', cursor: 'pointer' }}
              />
              <div>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#166534' }}>
                  Buat sheet terpisah untuk masing-masing jalur ({distinctMatchedJalurs.length} jalur)
                </div>
                <div style={{ fontSize: '0.74rem', color: '#15803d', marginTop: '2px' }}>
                  Selain sheet gabungan &amp; Ringkasan Rekap, setiap jalur juga akan dibuatkan tab sheet sendiri.
                </div>
              </div>
            </label>
          )}

          {/* Ringkasan Hasil Export */}
          <div
            style={{
              background: matchedRows.length > 0 ? '#f8fafc' : '#fef2f2',
              border: `1.5px solid ${matchedRows.length > 0 ? '#cbd5e1' : '#fca5a5'}`,
              borderRadius: '12px',
              padding: '12px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div style={{ fontSize: '0.86rem', fontWeight: 800, color: matchedRows.length > 0 ? '#0f172a' : '#991b1b' }}>
                {matchedRows.length > 0
                  ? `Siap mengekspor ${matchedRows.length} murid`
                  : 'Belum ada data murid yang cocok'}
              </div>
              {matchedRows.length > 0 && (
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
                  Mencakup {distinctMatchedJalurs.length} jalur: {distinctMatchedJalurs.join(', ')}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 22px',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '9px 16px',
              borderRadius: '9px',
              border: '1px solid #cbd5e1',
              background: 'white',
              color: '#475569',
              fontWeight: 700,
              fontSize: '0.84rem',
              cursor: 'pointer',
            }}
          >
            Batal
          </button>

          <button
            type="button"
            disabled={matchedRows.length === 0}
            onClick={handleDownload}
            style={{
              padding: '10px 20px',
              borderRadius: '9px',
              border: 'none',
              background: matchedRows.length > 0 ? 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)' : '#cbd5e1',
              color: 'white',
              fontWeight: 800,
              fontSize: '0.86rem',
              cursor: matchedRows.length > 0 ? 'pointer' : 'not-allowed',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: matchedRows.length > 0 ? '0 3px 10px rgba(21, 128, 61, 0.25)' : 'none',
            }}
          >
            <i className="fas fa-download"></i>
            Unduh Excel ({matchedRows.length} Murid)
          </button>
        </div>
      </div>
    </div>
  );
}
