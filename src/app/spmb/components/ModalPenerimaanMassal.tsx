'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Swal from 'sweetalert2';
import * as XLSX from 'xlsx';

export type StatusPenerimaan = 'diterima' | 'cadangan' | 'tidak_diterima' | 'proses';
export type TargetSourceMode = 'filter' | 'table_filtered' | 'selected';
type NoteMode = 'set' | 'keep' | 'clear';

interface ModalPenerimaanMassalProps {
  isOpen: boolean;
  onClose: () => void;
  applicants: any[];
  filteredApplicants: any[];
  selectedIds: (string | number)[];
  initialSourceMode?: TargetSourceMode;
  onSaved: () => void;
}

interface PreviewRowOverride {
  included: boolean;
  status: StatusPenerimaan;
  customNote?: string; // undefined means follow global note policy
  isManualStatus?: boolean;
}

const STATUS_META: Record<
  StatusPenerimaan,
  {
    label: string;
    shortLabel: string;
    desc: string;
    icon: string;
    bg: string;
    border: string;
    text: string;
    badgeBg: string;
  }
> = {
  diterima: {
    label: 'Diterima',
    shortLabel: 'Diterima',
    desc: 'Murid lulus seleksi & diarahkan ke daftar ulang',
    icon: 'fa-check-circle',
    bg: '#f0fdf4',
    border: '#16a34a',
    text: '#15803d',
    badgeBg: '#dcfce7',
  },
  cadangan: {
    label: 'Cadangan',
    shortLabel: 'Cadangan',
    desc: 'Masuk daftar tunggu sesuai ketersediaan kuota',
    icon: 'fa-clock',
    bg: '#fffbeb',
    border: '#d97706',
    text: '#b45309',
    badgeBg: '#fef3c7',
  },
  tidak_diterima: {
    label: 'Tidak Diterima',
    shortLabel: 'Tidak Diterima',
    desc: 'Belum memenuhi kriteria / kuota seleksi',
    icon: 'fa-times-circle',
    bg: '#fef2f2',
    border: '#dc2626',
    text: '#b91c1c',
    badgeBg: '#fee2e2',
  },
  proses: {
    label: 'Dalam Proses',
    shortLabel: 'Dalam Proses',
    desc: 'Reset status ke tahap seleksi / menunggu pengumuman',
    icon: 'fa-hourglass-half',
    bg: '#f8fafc',
    border: '#64748b',
    text: '#475569',
    badgeBg: '#f1f5f9',
  },
};

const NOTE_TEMPLATES: Record<StatusPenerimaan, string[]> = {
  diterima: [
    'Selamat! Ananda dinyatakan DITERIMA sebagai calon murid baru MTs Almaarif 01 Singosari. Silakan melanjutkan proses daftar ulang sesuai jadwal madrasah.',
    'Alhamdulillah, ananda lulus seleksi jalur ini. Mohon segera menyelesaikan administrasi daftar ulang melalui Portal Murid atau datang langsung ke madrasah.',
  ],
  cadangan: [
    'Ananda masuk dalam daftar CADANGAN. Panitia SPMB akan segera menghubungi orang tua/wali apabila tersedia kuota penerimaan.',
    'Status ananda saat ini CADANGAN sambil menunggu kelengkapan verifikasi/konfirmasi daftar ulang peserta tahap utama.',
  ],
  tidak_diterima: [
    'Mohon maaf, ananda belum dapat diterima pada jalur seleksi ini karena keterbatasan kuota. Terima kasih telah berpartisipasi dalam SPMB MTs Almaarif 01 Singosari.',
    'Belum memenuhi kuota jalur saat ini. Silakan berkonsultasi dengan Panitia SPMB untuk informasi jalur pendaftaran berikutnya.',
  ],
  proses: [
    'Status penerimaan dikembalikan ke tahap Dalam Proses untuk peninjauan ulang panitia.',
  ],
};

function normalizeStatus(raw: any): StatusPenerimaan {
  const s = String(raw || 'proses').trim().toLowerCase();
  if (s === 'diterima' || s === 'cadangan' || s === 'tidak_diterima' || s === 'proses') {
    return s;
  }
  return 'proses';
}

export default function ModalPenerimaanMassal({
  isOpen,
  onClose,
  applicants,
  filteredApplicants,
  selectedIds,
  initialSourceMode,
  onSaved,
}: ModalPenerimaanMassalProps) {
  const [step, setStep] = useState<1 | 2>(1);

  // Step 1: Source & Filter states
  const [sourceMode, setSourceMode] = useState<TargetSourceMode>('filter');
  const [selectedJalurs, setSelectedJalurs] = useState<string[]>([]);
  const [allowedCurrentStatuses, setAllowedCurrentStatuses] = useState<StatusPenerimaan[]>(['proses']);
  const [filterKk, setFilterKk] = useState<'semua' | 'valid' | 'menunggu' | 'perbaikan' | 'belum_valid'>('semua');
  const [filterRapor, setFilterRapor] = useState<'semua' | 'valid' | 'menunggu' | 'perbaikan' | 'belum_valid'>('semua');
  const [filterWawancara, setFilterWawancara] = useState<'semua' | 'sudah' | 'belum'>('semua');
  const [filterSesi, setFilterSesi] = useState<string>('semua');
  const [filterPenguji, setFilterPenguji] = useState<string>('semua');

  // Step 1: Target Status & Note policy
  const [targetStatus, setTargetStatus] = useState<StatusPenerimaan>('diterima');
  const [noteMode, setNoteMode] = useState<NoteMode>('set');
  const [globalNote, setGlobalNote] = useState<string>('');

  // Step 2: Per-student preview overrides & table filters
  const [overrides, setOverrides] = useState<Record<string, PreviewRowOverride>>({});
  const [previewSearch, setPreviewSearch] = useState('');
  const [previewFilter, setPreviewFilter] = useState<'semua' | 'ikut' | 'kecuali' | 'manual' | 'berubah'>('semua');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Derive distinct jalurs, sessions, examiners
  const jalurList = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of applicants) {
      const j = (a.jalurPendaftaran || 'Reguler').trim();
      counts.set(j, (counts.get(j) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [applicants]);

  const sesiOptions = useMemo(() => {
    const set = new Set<string>();
    for (const a of applicants) {
      const sesi = a.detailJadwalTes?.sesi;
      if (sesi) set.add(String(sesi));
    }
    return Array.from(set).sort();
  }, [applicants]);

  const pengujiOptions = useMemo(() => {
    const set = new Set<string>();
    for (const a of applicants) {
      const p = a.detailJadwalTes?.penguji;
      if (p) set.add(String(p));
    }
    return Array.from(set).sort();
  }, [applicants]);

  // Reset modal state on open
  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setSaving(false);
    setPreviewSearch('');
    setPreviewFilter('semua');
    setEditingNoteId(null);
    setOverrides({});

    const nextMode: TargetSourceMode =
      initialSourceMode === 'selected' && selectedIds.length > 0
        ? 'selected'
        : initialSourceMode || (selectedIds.length > 0 ? 'selected' : 'filter');

    setSourceMode(nextMode);
    setSelectedJalurs(jalurList.map((j) => j.name));
    setAllowedCurrentStatuses(nextMode === 'selected' ? ['proses', 'diterima', 'cadangan', 'tidak_diterima'] : ['proses']);
    setFilterKk('semua');
    setFilterRapor('semua');
    setFilterWawancara('semua');
    setFilterSesi('semua');
    setFilterPenguji('semua');
    setTargetStatus('diterima');
    setNoteMode('set');
    setGlobalNote('');
  }, [isOpen, initialSourceMode, selectedIds.length, jalurList]);

  // Auto-adjust noteMode when selecting 'proses'
  const handleSelectTargetStatus = (st: StatusPenerimaan) => {
    setTargetStatus(st);
    if (st === 'proses') {
      setNoteMode('clear');
      setGlobalNote('');
    } else if (noteMode === 'clear') {
      setNoteMode('set');
    }
  };

  // Compute matched candidates from Step 1
  const matchedApplicants = useMemo(() => {
    const selectedSet = new Set(selectedIds.map(String));

    let base: any[] = [];
    if (sourceMode === 'selected') {
      base = applicants.filter((a) => selectedSet.has(String(a.rowNumber)));
    } else if (sourceMode === 'table_filtered') {
      base = [...filteredApplicants];
    } else {
      base = [...applicants];
    }

    return base.filter((item) => {
      const currentSt = normalizeStatus(item.statusKelulusan);
      if (allowedCurrentStatuses.length > 0 && !allowedCurrentStatuses.includes(currentSt)) {
        return false;
      }

      if (sourceMode === 'filter') {
        const jalur = (item.jalurPendaftaran || 'Reguler').trim();
        if (selectedJalurs.length > 0 && !selectedJalurs.includes(jalur)) {
          return false;
        }
        if (selectedJalurs.length === 0) {
          return false;
        }

        const kk = String(item.statusVerifikasi || 'menunggu').toLowerCase();
        if (filterKk === 'valid' && kk !== 'valid') return false;
        if (filterKk === 'menunggu' && kk !== 'menunggu') return false;
        if (filterKk === 'perbaikan' && kk !== 'perbaikan') return false;
        if (filterKk === 'belum_valid' && kk === 'valid') return false;

        const rapor = String(item.statusVerifikasiRapor || 'menunggu').toLowerCase();
        if (filterRapor === 'valid' && rapor !== 'valid') return false;
        if (filterRapor === 'menunggu' && rapor !== 'menunggu') return false;
        if (filterRapor === 'perbaikan' && rapor !== 'perbaikan') return false;
        if (filterRapor === 'belum_valid' && rapor === 'valid') return false;

        const hasJadwal = Boolean(item.jadwalTes && String(item.jadwalTes).trim());
        if (filterWawancara === 'sudah' && !hasJadwal) return false;
        if (filterWawancara === 'belum' && hasJadwal) return false;

        if (filterSesi !== 'semua') {
          if (String(item.detailJadwalTes?.sesi || '') !== filterSesi) return false;
        }
        if (filterPenguji !== 'semua') {
          if (String(item.detailJadwalTes?.penguji || '') !== filterPenguji) return false;
        }
      }

      return true;
    });
  }, [
    applicants,
    filteredApplicants,
    selectedIds,
    sourceMode,
    selectedJalurs,
    allowedCurrentStatuses,
    filterKk,
    filterRapor,
    filterWawancara,
    filterSesi,
    filterPenguji,
  ]);

  // Step 1 breakdown of matched students by current status
  const matchedStatusBreakdown = useMemo(() => {
    const counts: Record<StatusPenerimaan, number> = {
      proses: 0,
      diterima: 0,
      cadangan: 0,
      tidak_diterima: 0,
    };
    for (const m of matchedApplicants) {
      counts[normalizeStatus(m.statusKelulusan)]++;
    }
    return counts;
  }, [matchedApplicants]);

  // Build preview rows (Step 2)
  const handleGoToPreview = () => {
    if (matchedApplicants.length === 0) {
      Swal.fire({
        icon: 'warning',
        title: 'Tidak Ada Murid yang Cocok',
        text: 'Silakan sesuaikan filter kriteria atau sumber target agar minimal ada 1 murid yang dipilih.',
        confirmButtonColor: '#059669',
      });
      return;
    }

    const nextOverrides: Record<string, PreviewRowOverride> = {};
    for (const item of matchedApplicants) {
      const key = String(item.rowNumber);
      nextOverrides[key] = {
        included: true,
        status: targetStatus,
        customNote: undefined,
        isManualStatus: false,
      };
    }
    setOverrides(nextOverrides);
    setPreviewSearch('');
    setPreviewFilter('semua');
    setEditingNoteId(null);
    setStep(2);
  };

  // Compute Step 2 live stats
  const previewStats = useMemo(() => {
    const counts: Record<StatusPenerimaan, number> = {
      diterima: 0,
      cadangan: 0,
      tidak_diterima: 0,
      proses: 0,
    };
    let includedCount = 0;
    let excludedCount = 0;
    let manualCount = 0;
    let changedCount = 0;

    for (const item of matchedApplicants) {
      const key = String(item.rowNumber);
      const ov = overrides[key] || { included: true, status: targetStatus };
      const oldSt = normalizeStatus(item.statusKelulusan);
      if (ov.included) {
        includedCount++;
        counts[ov.status]++;
        if (ov.isManualStatus) manualCount++;
        if (ov.status !== oldSt || noteMode === 'clear' || (noteMode === 'set' && globalNote.trim()) || ov.customNote !== undefined) {
          changedCount++;
        }
      } else {
        excludedCount++;
      }
    }

    return { counts, includedCount, excludedCount, manualCount, changedCount };
  }, [matchedApplicants, overrides, targetStatus, noteMode, globalNote]);

  // Filtered rows in Step 2 table
  const visiblePreviewRows = useMemo(() => {
    const q = previewSearch.trim().toLowerCase();
    return matchedApplicants.filter((item) => {
      const key = String(item.rowNumber);
      const ov = overrides[key] || { included: true, status: targetStatus };
      const oldSt = normalizeStatus(item.statusKelulusan);

      if (previewFilter === 'ikut' && !ov.included) return false;
      if (previewFilter === 'kecuali' && ov.included) return false;
      if (previewFilter === 'manual' && !ov.isManualStatus && ov.customNote === undefined) return false;
      if (previewFilter === 'berubah' && (!ov.included || ov.status === oldSt)) return false;

      if (q) {
        const match =
          String(item.namaLengkap || '').toLowerCase().includes(q) ||
          String(item.nomorPendaftaran || '').toLowerCase().includes(q) ||
          String(item.asalSekolah || '').toLowerCase().includes(q) ||
          String(item.jalurPendaftaran || '').toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });
  }, [matchedApplicants, overrides, targetStatus, previewSearch, previewFilter]);

  const toggleJalur = (name: string) => {
    setSelectedJalurs((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const toggleAllowedStatus = (st: StatusPenerimaan) => {
    setAllowedCurrentStatuses((prev) => {
      if (prev.includes(st)) {
        if (prev.length === 1) return prev; // keep at least 1 selected
        return prev.filter((x) => x !== st);
      }
      return [...prev, st];
    });
  };

  const updateRowOverride = (rowKey: string, patch: Partial<PreviewRowOverride>) => {
    setOverrides((prev) => {
      const existing = prev[rowKey] || { included: true, status: targetStatus };
      return {
        ...prev,
        [rowKey]: { ...existing, ...patch },
      };
    });
  };

  const handleToggleAllVisible = (include: boolean) => {
    setOverrides((prev) => {
      const next = { ...prev };
      for (const item of visiblePreviewRows) {
        const key = String(item.rowNumber);
        const cur = next[key] || { included: true, status: targetStatus };
        next[key] = { ...cur, included: include };
      }
      return next;
    });
  };

  const handleResetManualOverrides = () => {
    setOverrides((prev) => {
      const next: Record<string, PreviewRowOverride> = {};
      for (const item of matchedApplicants) {
        const key = String(item.rowNumber);
        next[key] = {
          included: true,
          status: targetStatus,
          customNote: undefined,
          isManualStatus: false,
        };
      }
      return next;
    });
    setEditingNoteId(null);
  };

  const resolveEffectiveNote = (item: any, ov: PreviewRowOverride): { text: string; clearCatatan: boolean } => {
    if (ov.customNote !== undefined) {
      const trimmed = ov.customNote.trim();
      return { text: trimmed, clearCatatan: trimmed === '' };
    }
    if (noteMode === 'clear') {
      return { text: '', clearCatatan: true };
    }
    if (noteMode === 'set') {
      const trimmed = globalNote.trim();
      return { text: trimmed, clearCatatan: false };
    }
    // noteMode === 'keep'
    return { text: '', clearCatatan: false };
  };

  const handleExportExcel = () => {
    const includedRows = matchedApplicants.filter((item) => {
      const ov = overrides[String(item.rowNumber)];
      return ov ? ov.included : true;
    });

    if (includedRows.length === 0) {
      Swal.fire('Kosong', 'Tidak ada murid yang dicentang untuk diekspor.', 'info');
      return;
    }

    const rows = includedRows.map((item, idx) => {
      const ov = overrides[String(item.rowNumber)] || { included: true, status: targetStatus };
      const oldSt = normalizeStatus(item.statusKelulusan);
      const effNote = resolveEffectiveNote(item, ov);
      const displayNote =
        effNote.clearCatatan
          ? '(Dikosongkan)'
          : effNote.text || item.catatanKelulusan || '-';

      return {
        No: idx + 1,
        'No. Pendaftaran': item.nomorPendaftaran || '-',
        'Nama Lengkap': item.namaLengkap || '-',
        Jalur: item.jalurPendaftaran || '-',
        'Asal Sekolah': item.asalSekolah || '-',
        'Verifikasi KK': item.statusVerifikasi || 'menunggu',
        'Verifikasi Rapor': item.statusVerifikasiRapor || 'menunggu',
        'Jadwal Wawancara': item.jadwalTes || 'Belum Dijadwalkan',
        'Status Lama': STATUS_META[oldSt].label,
        'Status Baru': STATUS_META[ov.status].label,
        'Catatan Penerimaan': displayNote,
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 20 },
      { wch: 28 },
      { wch: 18 },
      { wch: 26 },
      { wch: 14 },
      { wch: 16 },
      { wch: 32 },
      { wch: 16 },
      { wch: 16 },
      { wch: 45 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Keputusan Penerimaan');
    const dateStamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `Daftar_Status_Penerimaan_SPMB_${dateStamp}.xlsx`);
  };

  const handleSaveToDatabase = async () => {
    const assignments: Array<{
      id: string | number;
      statusKelulusan: StatusPenerimaan;
      catatan?: string;
      clearCatatan?: boolean;
    }> = [];

    for (const item of matchedApplicants) {
      const key = String(item.rowNumber);
      const ov = overrides[key];
      if (!ov || !ov.included) continue;

      const effNote = resolveEffectiveNote(item, ov);
      assignments.push({
        id: item.rowNumber,
        statusKelulusan: ov.status,
        ...(effNote.clearCatatan
          ? { clearCatatan: true }
          : effNote.text
          ? { catatan: effNote.text }
          : {}),
      });
    }

    if (assignments.length === 0) {
      Swal.fire('Tidak Ada Murid Dipilih', 'Centang minimal 1 murid untuk diperbarui statusnya.', 'warning');
      return;
    }

    const summaryLines: string[] = [];
    if (previewStats.counts.diterima > 0) summaryLines.push(`🟢 <b>${previewStats.counts.diterima}</b> Diterima`);
    if (previewStats.counts.cadangan > 0) summaryLines.push(`🟡 <b>${previewStats.counts.cadangan}</b> Cadangan`);
    if (previewStats.counts.tidak_diterima > 0) summaryLines.push(`🔴 <b>${previewStats.counts.tidak_diterima}</b> Tidak Diterima`);
    if (previewStats.counts.proses > 0) summaryLines.push(`⚪ <b>${previewStats.counts.proses}</b> Dalam Proses`);

    const confirm = await Swal.fire({
      title: `Terapkan ke ${assignments.length} Murid?`,
      html: `
        <div style="text-align: left; font-size: 13.5px; color: #334155; line-height: 1.6;">
          <p style="margin: 0 0 10px 0;">Perubahan berikut akan langsung tampil di <b>Portal Murid SPMB</b>:</p>
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 4px;">
            ${summaryLines.map((l) => `<div>${l}</div>`).join('')}
            ${previewStats.excludedCount > 0 ? `<div style="color: #64748b; font-size: 12.5px; margin-top: 4px; padding-top: 6px; border-top: 1px dashed #cbd5e1;">⏭️ ${previewStats.excludedCount} murid dikecualikan (tidak diubah)</div>` : ''}
          </div>
        </div>
      `,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Ya, Terapkan Sekarang',
      cancelButtonText: 'Cek Lagi',
      confirmButtonColor: '#059669',
      cancelButtonColor: '#94a3b8',
    });

    if (!confirm.isConfirmed) return;

    setSaving(true);
    try {
      const res = await fetch('/api/spmb/kelulusan-massal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignments }),
      });
      const resJson = await res.json();

      if (resJson.success) {
        await Swal.fire({
          icon: 'success',
          title: 'Status Penerimaan Diperbarui!',
          html: `
            <div style="font-size: 13.5px; color: #334155;">
              Berhasil memperbarui status penerimaan untuk <b>${resJson.updatedCount} murid</b>.
              ${resJson.failedCount > 0 ? `<br/><span style="color: #dc2626;">(${resJson.failedCount} gagal disimpan)</span>` : ''}
            </div>
          `,
          confirmButtonColor: '#059669',
        });
        onSaved();
        onClose();
      } else {
        Swal.fire('Gagal', resJson.error || 'Gagal memperbarui status penerimaan', 'error');
      }
    } catch (err: any) {
      Swal.fire('Error', 'Gagal menghubungi server: ' + (err?.message || ''), 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const alreadyDecidedMatched =
    matchedStatusBreakdown.diterima +
    matchedStatusBreakdown.cadangan +
    matchedStatusBreakdown.tidak_diterima;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1050,
        background: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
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
          maxWidth: '1080px',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.35)',
        }}
      >
        {/* Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #065f46 0%, #059669 60%, #10b981 100%)',
            color: 'white',
            padding: '18px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '12px',
                background: 'rgba(255,255,255,0.18)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.25rem',
                flexShrink: 0,
              }}
            >
              <i className="fas fa-user-graduate"></i>
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
                Konfigurasi Status Penerimaan Massal
              </h2>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.82rem', opacity: 0.9 }}>
                Filter multi-kriteria, pratinjau daftar murid, penyesuaian satuan, dan sinkron langsung ke Portal Murid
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
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              cursor: 'pointer',
              fontSize: '1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
            title="Tutup"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Step Indicator Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 24px',
            background: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            flexWrap: 'wrap',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={() => setStep(1)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '7px 14px',
              borderRadius: '999px',
              border: '1.5px solid',
              borderColor: step === 1 ? '#059669' : '#cbd5e1',
              background: step === 1 ? '#ecfdf5' : 'white',
              color: step === 1 ? '#065f46' : '#64748b',
              fontWeight: 700,
              fontSize: '0.82rem',
              cursor: 'pointer',
            }}
          >
            <span
              style={{
                width: '20px',
                height: '20px',
                borderRadius: '50%',
                background: step === 1 ? '#059669' : '#94a3b8',
                color: 'white',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.72rem',
              }}
            >
              1
            </span>
            Filter Target & Status
          </button>

          <i className="fas fa-chevron-right" style={{ fontSize: '0.72rem', color: '#94a3b8' }}></i>

          <button
            type="button"
            onClick={() => {
              if (step === 1) handleGoToPreview();
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '7px 14px',
              borderRadius: '999px',
              border: '1.5px solid',
              borderColor: step === 2 ? '#059669' : '#cbd5e1',
              background: step === 2 ? '#ecfdf5' : 'white',
              color: step === 2 ? '#065f46' : '#64748b',
              fontWeight: 700,
              fontSize: '0.82rem',
              cursor: 'pointer',
            }}
          >
            <span
              style={{
                width: '20px',
                height: '20px',
                borderRadius: '50%',
                background: step === 2 ? '#059669' : '#94a3b8',
                color: 'white',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.72rem',
              }}
            >
              2
            </span>
            Pratinjau & Penyesuaian Satuan ({matchedApplicants.length} Murid)
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px', background: '#ffffff' }}>
          {step === 1 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* 1. Sumber Target Murid */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px' }}>
                <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <i className="fas fa-bullseye" style={{ color: '#059669' }}></i>
                  1. Sumber Target Murid
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setSourceMode('filter')}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '11px',
                      border: `2px solid ${sourceMode === 'filter' ? '#059669' : '#e2e8f0'}`,
                      background: sourceMode === 'filter' ? '#ecfdf5' : 'white',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '0.86rem', color: sourceMode === 'filter' ? '#065f46' : '#1e293b' }}>
                      <i className="fas fa-sliders-h" style={{ marginRight: '6px' }}></i>
                      Filter Kriteria Cerdas
                    </div>
                    <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '3px' }}>
                      Pilih banyak jalur, syarat berkas & sesi wawancara ({applicants.length} total murid)
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSourceMode('table_filtered')}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '11px',
                      border: `2px solid ${sourceMode === 'table_filtered' ? '#059669' : '#e2e8f0'}`,
                      background: sourceMode === 'table_filtered' ? '#ecfdf5' : 'white',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '0.86rem', color: sourceMode === 'table_filtered' ? '#065f46' : '#1e293b' }}>
                      <i className="fas fa-filter" style={{ marginRight: '6px' }}></i>
                      Sesuai Filter Tabel Rekap
                    </div>
                    <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '3px' }}>
                      Ikuti hasil filter aktif di halaman rekap ({filteredApplicants.length} murid)
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={() => setSourceMode('selected')}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '11px',
                      border: `2px solid ${sourceMode === 'selected' ? '#059669' : '#e2e8f0'}`,
                      background: selectedIds.length === 0 ? '#f1f5f9' : sourceMode === 'selected' ? '#ecfdf5' : 'white',
                      opacity: selectedIds.length === 0 ? 0.6 : 1,
                      cursor: selectedIds.length === 0 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '0.86rem', color: sourceMode === 'selected' ? '#065f46' : '#1e293b' }}>
                      <i className="fas fa-check-square" style={{ marginRight: '6px' }}></i>
                      Murid Tercentang ({selectedIds.length})
                    </div>
                    <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '3px' }}>
                      {selectedIds.length > 0
                        ? `Hanya ${selectedIds.length} murid yang dicentang di tabel`
                        : 'Belum ada murid yang dicentang di tabel'}
                    </div>
                  </button>
                </div>
              </div>

              {/* 2. Kriteria Penyaringan */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <i className="fas fa-funnel-dollar" style={{ color: '#0284c7' }}></i>
                  2. Filter & Perlindungan Status Saat Ini
                </div>

                {/* Multi-select Jalur (when sourceMode === 'filter') */}
                {sourceMode === 'filter' && (
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
                        Jalur Pendaftaran (Bisa Pilih Lebih Dari Satu):
                      </label>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => setSelectedJalurs(jalurList.map((j) => j.name))}
                          style={{ background: 'none', border: 'none', color: '#059669', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}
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
                      {jalurList.map((j) => {
                        const active = selectedJalurs.includes(j.name);
                        return (
                          <button
                            key={j.name}
                            type="button"
                            onClick={() => toggleJalur(j.name)}
                            style={{
                              padding: '6px 12px',
                              borderRadius: '999px',
                              border: `1.5px solid ${active ? '#059669' : '#cbd5e1'}`,
                              background: active ? '#ecfdf5' : '#f8fafc',
                              color: active ? '#065f46' : '#475569',
                              fontSize: '0.8rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                            }}
                          >
                            <i className={`fas ${active ? 'fa-check-circle' : 'fa-circle'}`} style={{ fontSize: '0.75rem', opacity: active ? 1 : 0.35 }}></i>
                            {j.name}
                            <span
                              style={{
                                background: active ? '#059669' : '#e2e8f0',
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
                )}

                {/* Status Saat Ini (Multi-select) */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
                      Hanya Sertakan Murid dengan Status Saat Ini:
                    </label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => setAllowedCurrentStatuses(['proses'])}
                        style={{ background: 'none', border: 'none', color: '#059669', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                      >
                        Hanya Dalam Proses
                      </button>
                      <span style={{ color: '#cbd5e1' }}>|</span>
                      <button
                        type="button"
                        onClick={() => setAllowedCurrentStatuses(['proses', 'diterima', 'cadangan', 'tidak_diterima'])}
                        style={{ background: 'none', border: 'none', color: '#0284c7', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                      >
                        Semua Status
                      </button>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {(['proses', 'diterima', 'cadangan', 'tidak_diterima'] as StatusPenerimaan[]).map((st) => {
                      const meta = STATUS_META[st];
                      const active = allowedCurrentStatuses.includes(st);
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => toggleAllowedStatus(st)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '9px',
                            border: `1.5px solid ${active ? meta.border : '#cbd5e1'}`,
                            background: active ? meta.bg : '#ffffff',
                            color: active ? meta.text : '#64748b',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                          }}
                        >
                          <i className={`fas ${active ? 'fa-check-square' : 'fa-square'}`} style={{ opacity: active ? 1 : 0.35 }}></i>
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Kelengkapan Syarat & Jadwal Wawancara (when sourceMode === 'filter') */}
                {sourceMode === 'filter' && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.77rem', fontWeight: 700, color: '#475569', marginBottom: '5px' }}>
                        Syarat Verifikasi KK
                      </label>
                      <select
                        value={filterKk}
                        onChange={(e) => setFilterKk(e.target.value as any)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', background: 'white' }}
                      >
                        <option value="semua">Semua Status KK</option>
                        <option value="valid">✅ Sudah Valid</option>
                        <option value="menunggu">⏳ Menunggu Verifikasi</option>
                        <option value="perbaikan">⚠️ Perlu Perbaikan</option>
                        <option value="belum_valid">Belum Valid (Menunggu/Perbaikan)</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.77rem', fontWeight: 700, color: '#475569', marginBottom: '5px' }}>
                        Syarat Verifikasi Rapor
                      </label>
                      <select
                        value={filterRapor}
                        onChange={(e) => setFilterRapor(e.target.value as any)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', background: 'white' }}
                      >
                        <option value="semua">Semua Status Rapor</option>
                        <option value="valid">✅ Sudah Valid</option>
                        <option value="menunggu">⏳ Menunggu Verifikasi</option>
                        <option value="perbaikan">⚠️ Perlu Perbaikan</option>
                        <option value="belum_valid">Belum Valid (Menunggu/Perbaikan)</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.77rem', fontWeight: 700, color: '#475569', marginBottom: '5px' }}>
                        Status Jadwal Wawancara
                      </label>
                      <select
                        value={filterWawancara}
                        onChange={(e) => setFilterWawancara(e.target.value as any)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', background: 'white' }}
                      >
                        <option value="semua">Semua Murid</option>
                        <option value="sudah">📅 Sudah Punya Jadwal</option>
                        <option value="belum">⚪ Belum Dijadwalkan</option>
                      </select>
                    </div>

                    {sesiOptions.length > 0 && (
                      <div>
                        <label style={{ display: 'block', fontSize: '0.77rem', fontWeight: 700, color: '#475569', marginBottom: '5px' }}>
                          Filter Sesi Wawancara
                        </label>
                        <select
                          value={filterSesi}
                          onChange={(e) => setFilterSesi(e.target.value)}
                          style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', background: 'white' }}
                        >
                          <option value="semua">Semua Sesi</option>
                          {sesiOptions.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </div>
                    )}

                    {pengujiOptions.length > 0 && (
                      <div>
                        <label style={{ display: 'block', fontSize: '0.77rem', fontWeight: 700, color: '#475569', marginBottom: '5px' }}>
                          Filter Pewawancara / Penguji
                        </label>
                        <select
                          value={filterPenguji}
                          onChange={(e) => setFilterPenguji(e.target.value)}
                          style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.82rem', background: 'white' }}
                        >
                          <option value="semua">Semua Penguji</option>
                          {pengujiOptions.map((p) => (
                            <option key={p} value={p}>{p}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 3. Pilih Status Penerimaan Baru */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px' }}>
                <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <i className="fas fa-award" style={{ color: '#d97706' }}></i>
                  3. Status Penerimaan Default yang Diterapkan
                  <span style={{ fontSize: '0.74rem', fontWeight: 600, color: '#64748b' }}>
                    (Bisa diubah satuan per murid di Langkah 2)
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                  {(['diterima', 'cadangan', 'tidak_diterima', 'proses'] as StatusPenerimaan[]).map((st) => {
                    const meta = STATUS_META[st];
                    const active = targetStatus === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleSelectTargetStatus(st)}
                        style={{
                          textAlign: 'left',
                          padding: '12px 14px',
                          borderRadius: '12px',
                          border: `2px solid ${active ? meta.border : '#e2e8f0'}`,
                          background: active ? meta.bg : '#ffffff',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                          <span style={{ fontWeight: 800, fontSize: '0.88rem', color: active ? meta.text : '#1e293b', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <i className={`fas ${meta.icon}`} style={{ color: meta.border }}></i>
                            {meta.label}
                          </span>
                          {active && <i className="fas fa-check-circle" style={{ color: meta.border }}></i>}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: '#64748b', lineHeight: 1.4 }}>{meta.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4. Catatan Penerimaan */}
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <i className="fas fa-comment-alt" style={{ color: '#059669' }}></i>
                    4. Catatan Penerimaan (Ditampilkan di Portal Murid)
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {(
                      [
                        { id: 'set', label: 'Tulis / Perbarui Catatan' },
                        { id: 'keep', label: 'Pertahankan Catatan Lama' },
                        { id: 'clear', label: 'Kosongkan Catatan' },
                      ] as Array<{ id: NoteMode; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setNoteMode(opt.id)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '8px',
                          border: `1.5px solid ${noteMode === opt.id ? '#059669' : '#cbd5e1'}`,
                          background: noteMode === opt.id ? '#ecfdf5' : 'white',
                          color: noteMode === opt.id ? '#065f46' : '#475569',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {noteMode === 'set' && (
                  <>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                      {NOTE_TEMPLATES[targetStatus].map((tpl, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setGlobalNote(tpl)}
                          style={{
                            padding: '5px 10px',
                            borderRadius: '999px',
                            border: '1px solid #a7f3d0',
                            background: '#f0fdf4',
                            color: '#065f46',
                            fontSize: '0.74rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          <i className="fas fa-magic" style={{ marginRight: '5px' }}></i>
                          Template {idx + 1}: {tpl.slice(0, 48)}...
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={2}
                      value={globalNote}
                      onChange={(e) => setGlobalNote(e.target.value)}
                      placeholder="Kosongkan jika tidak ingin menambah catatan baru, atau klik template di atas..."
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        border: '1.5px solid #cbd5e1',
                        fontSize: '0.84rem',
                        fontFamily: 'inherit',
                        resize: 'vertical',
                        boxSizing: 'border-box',
                      }}
                    />
                  </>
                )}

                {noteMode === 'keep' && (
                  <div style={{ fontSize: '0.8rem', color: '#475569', background: '#f8fafc', padding: '10px 12px', borderRadius: '8px', border: '1px dashed #cbd5e1' }}>
                    Catatan penerimaan sebelumnya milik masing-masing murid akan tetap dipertahankan tanpa diubah.
                  </div>
                )}

                {noteMode === 'clear' && (
                  <div style={{ fontSize: '0.8rem', color: '#991b1b', background: '#fef2f2', padding: '10px 12px', borderRadius: '8px', border: '1px dashed #fca5a5' }}>
                    Semua catatan penerimaan sebelumnya pada murid terpilih akan dikosongkan.
                  </div>
                )}
              </div>

              {/* Live Summary Banner */}
              <div
                style={{
                  background: matchedApplicants.length > 0 ? '#ecfdf5' : '#fef2f2',
                  border: `1.5px solid ${matchedApplicants.length > 0 ? '#6ee7b7' : '#fca5a5'}`,
                  borderRadius: '14px',
                  padding: '14px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.92rem', fontWeight: 800, color: matchedApplicants.length > 0 ? '#065f46' : '#991b1b' }}>
                    {matchedApplicants.length > 0
                      ? `Ditemukan ${matchedApplicants.length} murid sesuai kriteria`
                      : 'Belum ada murid yang cocok dengan kombinasi filter ini'}
                  </div>
                  {matchedApplicants.length > 0 && (
                    <div style={{ fontSize: '0.78rem', color: '#047857', marginTop: '3px' }}>
                      Status saat ini: Dalam Proses ({matchedStatusBreakdown.proses}) · Diterima ({matchedStatusBreakdown.diterima}) · Cadangan ({matchedStatusBreakdown.cadangan}) · Tidak Diterima ({matchedStatusBreakdown.tidak_diterima})
                      {alreadyDecidedMatched > 0 && (
                        <span style={{ display: 'inline-block', marginLeft: '8px', color: '#b45309', fontWeight: 700 }}>
                          ⚠️ {alreadyDecidedMatched} murid sudah memiliki keputusan sebelumnya
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* STEP 2: Pratinjau & Penyesuaian Satuan */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Summary Metric Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
                {(['diterima', 'cadangan', 'tidak_diterima', 'proses'] as StatusPenerimaan[]).map((st) => {
                  const meta = STATUS_META[st];
                  return (
                    <div
                      key={st}
                      style={{
                        background: meta.bg,
                        border: `1px solid ${meta.border}55`,
                        borderRadius: '12px',
                        padding: '11px 14px',
                      }}
                    >
                      <div style={{ fontSize: '0.74rem', fontWeight: 700, color: meta.text }}>{meta.label}</div>
                      <div style={{ fontSize: '1.35rem', fontWeight: 800, color: meta.text, marginTop: '2px' }}>
                        {previewStats.counts[st]}
                        <span style={{ fontSize: '0.72rem', fontWeight: 600, marginLeft: '4px' }}>murid</span>
                      </div>
                    </div>
                  );
                })}
                <div
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    borderRadius: '12px',
                    padding: '11px 14px',
                  }}
                >
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>Dikecualikan (Skip)</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#64748b', marginTop: '2px' }}>
                    {previewStats.excludedCount}
                    <span style={{ fontSize: '0.72rem', fontWeight: 600, marginLeft: '4px' }}>murid</span>
                  </div>
                </div>
              </div>

              {/* Search, Filter & Quick Actions */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flex: 1, minWidth: '240px' }}>
                  <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: '300px' }}>
                    <i
                      className="fas fa-search"
                      style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8', fontSize: '0.8rem' }}
                    ></i>
                    <input
                      type="text"
                      value={previewSearch}
                      onChange={(e) => setPreviewSearch(e.target.value)}
                      placeholder="Cari nama / no. reg / sekolah..."
                      style={{
                        width: '100%',
                        padding: '8px 10px 8px 32px',
                        borderRadius: '9px',
                        border: '1.5px solid #cbd5e1',
                        fontSize: '0.82rem',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                    {(
                      [
                        { id: 'semua', label: `Semua (${matchedApplicants.length})` },
                        { id: 'ikut', label: `Diproses (${previewStats.includedCount})` },
                        { id: 'kecuali', label: `Skip (${previewStats.excludedCount})` },
                        { id: 'manual', label: `Manual (${previewStats.manualCount})` },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setPreviewFilter(f.id)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: '8px',
                          border: `1px solid ${previewFilter === f.id ? '#059669' : '#cbd5e1'}`,
                          background: previewFilter === f.id ? '#ecfdf5' : 'white',
                          color: previewFilter === f.id ? '#065f46' : '#475569',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => handleToggleAllVisible(true)}
                    style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: 'white', color: '#334155', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Centang Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleAllVisible(false)}
                    style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: 'white', color: '#64748b', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Lepas Semua
                  </button>
                  {previewStats.manualCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetManualOverrides}
                      style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #fde68a', background: '#fffbeb', color: '#b45309', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Reset Manual
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: '1px solid #16a34a',
                      background: '#f0fdf4',
                      color: '#15803d',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                    }}
                  >
                    <i className="fas fa-file-excel"></i> Unduh Excel
                  </button>
                </div>
              </div>

              <div style={{ fontSize: '0.78rem', color: '#475569', background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '9px', padding: '8px 12px' }}>
                <i className="fas fa-lightbulb" style={{ color: '#0284c7', marginRight: '6px' }}></i>
                <b>Tips Fleksibel:</b> Anda bisa menghapus centang murid yang ingin dilewati, atau mengganti status murid tertentu (misalnya ubah beberapa murid menjadi <b>Cadangan</b> / <b>Tidak Diterima</b>) langsung di tabel ini dalam satu kali simpan.
              </div>

              {/* Preview Table */}
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden' }}>
                <div style={{ overflowX: 'auto', maxHeight: '46vh', overflowY: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1.5px solid #e2e8f0', position: 'sticky', top: 0, zIndex: 2 }}>
                        <th style={{ padding: '10px 8px', textAlign: 'center', width: '38px' }}>Ikut</th>
                        <th style={{ padding: '10px 8px', textAlign: 'left', width: '38px' }}>No</th>
                        <th style={{ padding: '10px 10px', textAlign: 'left', minWidth: '190px' }}>Calon Murid</th>
                        <th style={{ padding: '10px 8px', textAlign: 'left', minWidth: '105px' }}>Jalur</th>
                        <th style={{ padding: '10px 8px', textAlign: 'left', minWidth: '145px' }}>Berkas & Wawancara</th>
                        <th style={{ padding: '10px 8px', textAlign: 'left', minWidth: '110px' }}>Status Lama</th>
                        <th style={{ padding: '10px 8px', textAlign: 'left', minWidth: '175px' }}>Status Baru (Bisa Diubah)</th>
                        <th style={{ padding: '10px 8px', textAlign: 'left', minWidth: '170px' }}>Catatan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visiblePreviewRows.length === 0 ? (
                        <tr>
                          <td colSpan={8} style={{ padding: '28px', textAlign: 'center', color: '#94a3b8' }}>
                            Tidak ada murid yang cocok dengan pencarian di pratinjau.
                          </td>
                        </tr>
                      ) : (
                        visiblePreviewRows.map((item, idx) => {
                          const key = String(item.rowNumber);
                          const ov = overrides[key] || { included: true, status: targetStatus };
                          const oldSt = normalizeStatus(item.statusKelulusan);
                          const oldMeta = STATUS_META[oldSt];
                          const newMeta = STATUS_META[ov.status];
                          const effNote = resolveEffectiveNote(item, ov);
                          const isEditingThisNote = editingNoteId === key;

                          return (
                            <tr
                              key={key}
                              style={{
                                borderBottom: '1px solid #f1f5f9',
                                background: !ov.included ? '#f8fafc' : ov.isManualStatus ? '#fffbeb' : '#ffffff',
                                opacity: ov.included ? 1 : 0.55,
                              }}
                            >
                              <td style={{ padding: '9px 8px', textAlign: 'center' }}>
                                <input
                                  type="checkbox"
                                  checked={ov.included}
                                  onChange={(e) => updateRowOverride(key, { included: e.target.checked })}
                                  style={{ width: '16px', height: '16px', accentColor: '#059669', cursor: 'pointer' }}
                                />
                              </td>
                              <td style={{ padding: '9px 8px', color: '#64748b', fontWeight: 600 }}>{idx + 1}</td>
                              <td style={{ padding: '9px 10px' }}>
                                <div style={{ fontWeight: 700, color: '#0f172a' }}>{item.namaLengkap}</div>
                                <div style={{ fontSize: '0.73rem', color: '#64748b' }}>
                                  <span style={{ color: '#047857', fontWeight: 700 }}>{item.nomorPendaftaran}</span>
                                  {item.asalSekolah ? ` · ${item.asalSekolah}` : ''}
                                </div>
                              </td>
                              <td style={{ padding: '9px 8px' }}>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    padding: '2px 8px',
                                    borderRadius: '6px',
                                    background: '#f1f5f9',
                                    color: '#334155',
                                    fontWeight: 700,
                                    fontSize: '0.73rem',
                                  }}
                                >
                                  {item.jalurPendaftaran || 'Reguler'}
                                </span>
                              </td>
                              <td style={{ padding: '9px 8px' }}>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', fontSize: '0.7rem', fontWeight: 700 }}>
                                  <span
                                    style={{
                                      padding: '2px 6px',
                                      borderRadius: '5px',
                                      background: item.statusVerifikasi === 'valid' ? '#dcfce7' : item.statusVerifikasi === 'perbaikan' ? '#fee2e2' : '#fef3c7',
                                      color: item.statusVerifikasi === 'valid' ? '#15803d' : item.statusVerifikasi === 'perbaikan' ? '#b91c1c' : '#b45309',
                                    }}
                                  >
                                    KK: {item.statusVerifikasi === 'valid' ? 'Valid' : item.statusVerifikasi === 'perbaikan' ? 'Perbaikan' : 'Tunggu'}
                                  </span>
                                  <span
                                    style={{
                                      padding: '2px 6px',
                                      borderRadius: '5px',
                                      background: item.statusVerifikasiRapor === 'valid' ? '#dcfce7' : item.statusVerifikasiRapor === 'perbaikan' ? '#fee2e2' : '#fef3c7',
                                      color: item.statusVerifikasiRapor === 'valid' ? '#15803d' : item.statusVerifikasiRapor === 'perbaikan' ? '#b91c1c' : '#b45309',
                                    }}
                                  >
                                    Rapor: {item.statusVerifikasiRapor === 'valid' ? 'Valid' : item.statusVerifikasiRapor === 'perbaikan' ? 'Perbaikan' : 'Tunggu'}
                                  </span>
                                </div>
                                <div style={{ fontSize: '0.7rem', color: item.jadwalTes ? '#0369a1' : '#94a3b8', marginTop: '3px' }}>
                                  {item.detailJadwalTes?.sesi
                                    ? `${item.detailJadwalTes.sesi}${item.detailJadwalTes.penguji ? ` · ${item.detailJadwalTes.penguji}` : ''}`
                                    : item.jadwalTes
                                    ? 'Sudah dijadwalkan'
                                    : 'Belum dijadwalkan'}
                                </div>
                              </td>
                              <td style={{ padding: '9px 8px' }}>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    padding: '3px 8px',
                                    borderRadius: '6px',
                                    background: oldMeta.badgeBg,
                                    color: oldMeta.text,
                                    fontWeight: 700,
                                    fontSize: '0.73rem',
                                  }}
                                >
                                  {oldMeta.shortLabel}
                                </span>
                              </td>
                              <td style={{ padding: '9px 8px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <select
                                    disabled={!ov.included}
                                    value={ov.status}
                                    onChange={(e) => {
                                      const val = e.target.value as StatusPenerimaan;
                                      updateRowOverride(key, {
                                        status: val,
                                        isManualStatus: val !== targetStatus,
                                      });
                                    }}
                                    style={{
                                      padding: '5px 8px',
                                      borderRadius: '7px',
                                      border: `1.5px solid ${newMeta.border}`,
                                      background: newMeta.bg,
                                      color: newMeta.text,
                                      fontWeight: 700,
                                      fontSize: '0.76rem',
                                      cursor: ov.included ? 'pointer' : 'not-allowed',
                                    }}
                                  >
                                    <option value="diterima">🟢 Diterima</option>
                                    <option value="cadangan">🟡 Cadangan</option>
                                    <option value="tidak_diterima">🔴 Tidak Diterima</option>
                                    <option value="proses">⚪ Dalam Proses</option>
                                  </select>
                                  {ov.isManualStatus && (
                                    <span
                                      style={{
                                        fontSize: '0.66rem',
                                        fontWeight: 800,
                                        background: '#fef3c7',
                                        color: '#b45309',
                                        padding: '2px 5px',
                                        borderRadius: '4px',
                                      }}
                                    >
                                      Manual
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td style={{ padding: '9px 8px' }}>
                                {isEditingThisNote ? (
                                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                                    <input
                                      type="text"
                                      autoFocus
                                      value={ov.customNote ?? effNote.text}
                                      onChange={(e) => updateRowOverride(key, { customNote: e.target.value })}
                                      placeholder="Catatan khusus murid ini..."
                                      style={{
                                        width: '100%',
                                        padding: '4px 7px',
                                        borderRadius: '6px',
                                        border: '1px solid #059669',
                                        fontSize: '0.74rem',
                                      }}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setEditingNoteId(null)}
                                      style={{ padding: '4px 7px', borderRadius: '6px', border: 'none', background: '#059669', color: 'white', fontSize: '0.72rem', cursor: 'pointer' }}
                                    >
                                      OK
                                    </button>
                                  </div>
                                ) : (
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                                    <span
                                      style={{
                                        fontSize: '0.73rem',
                                        color: effNote.clearCatatan ? '#dc2626' : effNote.text ? '#334155' : '#94a3b8',
                                        fontStyle: effNote.clearCatatan || !effNote.text ? 'italic' : 'normal',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                        maxWidth: '140px',
                                      }}
                                      title={effNote.clearCatatan ? 'Catatan akan dikosongkan' : effNote.text || item.catatanKelulusan || 'Tetap seperti sebelumnya'}
                                    >
                                      {effNote.clearCatatan
                                        ? '(Dikosongkan)'
                                        : effNote.text
                                        ? effNote.text
                                        : item.catatanKelulusan
                                        ? `Tetap: ${item.catatanKelulusan}`
                                        : 'Tanpa catatan'}
                                    </span>
                                    {ov.included && (
                                      <button
                                        type="button"
                                        onClick={() => setEditingNoteId(key)}
                                        style={{
                                          background: '#f1f5f9',
                                          border: '1px solid #cbd5e1',
                                          borderRadius: '5px',
                                          padding: '2px 6px',
                                          fontSize: '0.7rem',
                                          color: '#475569',
                                          cursor: 'pointer',
                                          flexShrink: 0,
                                        }}
                                        title="Ubah catatan khusus murid ini"
                                      >
                                        <i className="fas fa-pen"></i>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 24px',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
            flexShrink: 0,
          }}
        >
          {step === 1 ? (
            <>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '9px 18px',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: 'white',
                  color: '#475569',
                  fontWeight: 700,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                }}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={matchedApplicants.length === 0}
                onClick={handleGoToPreview}
                style={{
                  padding: '10px 22px',
                  borderRadius: '10px',
                  border: 'none',
                  background: matchedApplicants.length > 0 ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : '#cbd5e1',
                  color: 'white',
                  fontWeight: 800,
                  fontSize: '0.88rem',
                  cursor: matchedApplicants.length > 0 ? 'pointer' : 'not-allowed',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  boxShadow: matchedApplicants.length > 0 ? '0 4px 12px rgba(5, 150, 105, 0.25)' : 'none',
                }}
              >
                Lanjut ke Pratinjau ({matchedApplicants.length} Murid)
                <i className="fas fa-arrow-right"></i>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => setStep(1)}
                style={{
                  padding: '9px 16px',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: 'white',
                  color: '#334155',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: saving ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <i className="fas fa-arrow-left"></i> Kembali ke Filter
              </button>

              <button
                type="button"
                disabled={saving || previewStats.includedCount === 0}
                onClick={handleSaveToDatabase}
                style={{
                  padding: '10px 24px',
                  borderRadius: '10px',
                  border: 'none',
                  background:
                    saving || previewStats.includedCount === 0
                      ? '#94a3b8'
                      : 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                  color: 'white',
                  fontWeight: 800,
                  fontSize: '0.88rem',
                  cursor: saving || previewStats.includedCount === 0 ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  boxShadow: saving || previewStats.includedCount === 0 ? 'none' : '0 4px 12px rgba(4, 120, 87, 0.3)',
                }}
              >
                {saving ? (
                  <>
                    <i className="fas fa-spinner fa-spin"></i> Menyimpan...
                  </>
                ) : (
                  <>
                    <i className="fas fa-check-double"></i> Terapkan ke Database ({previewStats.includedCount} Murid)
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
