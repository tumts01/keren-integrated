'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Swal from 'sweetalert2';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { estimateApplicantDistance, DistanceInfo } from '@/lib/spmb-distance';
import { getRaporConfigSingle, upsertRaporConfig } from '@/lib/rapor-config-client';

interface ModalPemetaanJadwalTesProps {
  isOpen: boolean;
  onClose: () => void;
  applicants: any[];
  onSaved: () => void;
}

interface SessionDef {
  id: number;
  label: string;
  jamMulai: string;
  jamSelesai: string;
}

interface ExaminerDef {
  id: number;
  nama: string;
  ruang: string;
}

interface MappedApplicant {
  rowNumber: number | string;
  nomorPendaftaran: string;
  namaLengkap: string;
  jalurPendaftaran: string;
  asalSekolah: string;
  alamatLengkap: string;
  alamatSekolahAsal: string;
  nomorWaAyah: string;
  nomorWaIbu: string;
  distance: DistanceInfo;
  sesiIndex: number; // 0-based index into sessions
  examinerIndex: number; // 0-based index into examiners
}

type DistanceMode = 'terdekat' | 'terjauh' | 'abjad';

const CONFIG_STORAGE_KEY = 'spmb_jadwal_tes_config';

const DEFAULT_SESSION_TIMES: Array<[string, string]> = [
  ['07.30', '08.30'],
  ['08.45', '09.45'],
  ['10.00', '11.00'],
  ['11.15', '12.15'],
  ['13.00', '14.00'],
  ['14.15', '15.15'],
  ['15.30', '16.30'],
  ['16.45', '17.45'],
  ['18.00', '19.00'],
  ['19.15', '20.15'],
];

function createSessions(count: number, existing: SessionDef[] = []): SessionDef[] {
  const clamped = Math.max(1, Math.min(10, count));
  return Array.from({ length: clamped }, (_, idx) => {
    if (existing[idx]) return existing[idx];
    const [mulai, selesai] = DEFAULT_SESSION_TIMES[idx] || ['08.00', '09.00'];
    return {
      id: idx + 1,
      label: `Sesi ${idx + 1}`,
      jamMulai: mulai,
      jamSelesai: selesai,
    };
  });
}

function createExaminers(count: number, existing: ExaminerDef[] = []): ExaminerDef[] {
  const clamped = Math.max(1, Math.min(20, count));
  return Array.from({ length: clamped }, (_, idx) => {
    if (existing[idx]) return existing[idx];
    return {
      id: idx + 1,
      nama: '',
      ruang: `Ruang ${idx + 1}`,
    };
  });
}

function formatTanggalTesIndo(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function escHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface ParsedSavedDetail {
  tanggal: string;
  tanggalLabel: string;
  lokasi: string;
  sesi: string;
  sesiIndex: number;
  jam: string;
  penguji: string;
  ruang: string;
}

function parseSavedScheduleDetail(applicant: any): ParsedSavedDetail | null {
  const d = applicant?.detailJadwalTes;
  if (d && typeof d === 'object' && (d.sesi || d.penguji)) {
    const sesiStr = String(d.sesi || '').trim() || `Sesi ${d.sesiIndex || 1}`;
    const numMatch = sesiStr.match(/\d+/);
    const sesiIdx = Number(d.sesiIndex) || (numMatch ? Number(numMatch[0]) : 1);
    return {
      tanggal: String(d.tanggal || '').trim(),
      tanggalLabel: String(d.tanggalLabel || '').trim() || formatTanggalTesIndo(String(d.tanggal || '')),
      lokasi: String(d.lokasi || 'MTs Almaarif 01 Singosari').trim(),
      sesi: sesiStr,
      sesiIndex: sesiIdx,
      jam: String(d.jam || '').trim(),
      penguji: String(d.penguji || 'Penguji 1').trim(),
      ruang: String(d.ruang || '').trim(),
    };
  }

  // Fallback: parsing dari string jadwalTes format "Tanggal | Sesi X (Jam) | Penguji: Nama (Ruang)"
  const raw = String(applicant?.jadwalTes || '').trim();
  if (!raw || !raw.includes('|')) return null;
  const m = raw.match(/^([^|]+)\|\s*([^|(]+?)\s*\(([^)]+)\)\s*\|\s*Penguji:\s*(.+?)(?:\s*\(([^)]+)\))?\s*$/i);
  if (!m) return null;
  const sesiStr = m[2].trim();
  const numMatch = sesiStr.match(/\d+/);
  return {
    tanggal: '',
    tanggalLabel: m[1].trim(),
    lokasi: 'MTs Almaarif 01 Singosari',
    sesi: sesiStr,
    sesiIndex: numMatch ? Number(numMatch[0]) : 1,
    jam: m[3].trim(),
    penguji: m[4].trim(),
    ruang: (m[5] || '').trim(),
  };
}

function parseJamRange(jamStr: string): [string, string] {
  const cleaned = (jamStr || '').replace(/WIB/gi, '').trim();
  const parts = cleaned.split(/\s*[-–]\s*/);
  if (parts.length >= 2) {
    return [parts[0].trim(), parts[1].trim()];
  }
  return [cleaned || '07.30', ''];
}

interface ExportOverridePayload {
  mappedList: MappedApplicant[];
  sessions: SessionDef[];
  examiners: ExaminerDef[];
  tanggalTes: string;
  tanggalLabel?: string;
  lokasiUmum: string;
  jalurs?: string[];
  modeLabel?: string;
}

export default function ModalPemetaanJadwalTes({
  isOpen,
  onClose,
  applicants,
  onSaved,
}: ModalPemetaanJadwalTesProps) {
  const [step, setStep] = useState<'config' | 'preview'>('config');
  const [previewSource, setPreviewSource] = useState<'generated' | 'saved'>('generated');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [selectedSavedDate, setSelectedSavedDate] = useState<string>('all');

  // Step 1: Jalur
  const [selectedJalurs, setSelectedJalurs] = useState<string[]>([]);
  const [onlyUnscheduled, setOnlyUnscheduled] = useState(false);

  // Step 2: Tanggal & Sesi
  const [tanggalTes, setTanggalTes] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().split('T')[0];
  });
  const [lokasiUmum, setLokasiUmum] = useState('MTs Almaarif 01 Singosari');
  const [jumlahSesi, setJumlahSesi] = useState(3);
  const [sessions, setSessions] = useState<SessionDef[]>(() => createSessions(3));

  // Step 3: Penguji
  const [jumlahPenguji, setJumlahPenguji] = useState(4);
  const [examiners, setExaminers] = useState<ExaminerDef[]>(() => createExaminers(4));
  const [guruSuggestions, setGuruSuggestions] = useState<string[]>([]);

  // Step 4: Mode Pembagian Jarak
  const [distanceMode, setDistanceMode] = useState<DistanceMode>('terdekat');

  // Step 5: Hasil Pemetaan
  const [mappedList, setMappedList] = useState<MappedApplicant[]>([]);
  const [filterPreviewSesi, setFilterPreviewSesi] = useState<string>('all');
  const [filterPreviewExaminer, setFilterPreviewExaminer] = useState<string>('all');
  const [searchPreview, setSearchPreview] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Deteksi peserta yang sudah memiliki hasil pemetaan jadwal tes tersimpan di database
  const savedScheduleEntries = useMemo(() => {
    const list: Array<{ applicant: any; detail: ParsedSavedDetail }> = [];
    for (const a of applicants) {
      const detail = parseSavedScheduleDetail(a);
      if (detail) list.push({ applicant: a, detail });
    }
    return list;
  }, [applicants]);

  const savedDateOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const item of savedScheduleEntries) {
      const key = item.detail.tanggal || item.detail.tanggalLabel || 'tanpa-tanggal';
      const label = item.detail.tanggalLabel || formatTanggalTesIndo(item.detail.tanggal) || 'Jadwal Tersimpan';
      const prev = map.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(key, { key, label, count: 1 });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [savedScheduleEntries]);

  // Daftar jalur unik + jumlah pendaftar per jalur
  const jalurStats = useMemo(() => {
    const counts = new Map<string, { total: number; unscheduled: number }>();
    for (const a of applicants) {
      const j = (a.jalurPendaftaran || 'Reguler').trim();
      const prev = counts.get(j) || { total: 0, unscheduled: 0 };
      prev.total += 1;
      if (!a.jadwalTes || !String(a.jadwalTes).trim()) prev.unscheduled += 1;
      counts.set(j, prev);
    }
    return Array.from(counts.entries())
      .map(([jalur, stat]) => ({ jalur, ...stat }))
      .sort((a, b) => b.total - a.total);
  }, [applicants]);

  // Inisialisasi saat modal dibuka
  useEffect(() => {
    if (!isOpen) return;
    setStep('config');
    setPreviewSource('generated');
    setHasUnsavedChanges(false);
    setMappedList([]);
    setFilterPreviewSesi('all');
    setFilterPreviewExaminer('all');
    setSearchPreview('');
    setSelectedSavedDate(savedDateOptions.length === 1 ? savedDateOptions[0].key : 'all');

    // Default pilih semua jalur
    if (jalurStats.length > 0) {
      setSelectedJalurs(prev => (prev.length > 0 ? prev : jalurStats.map(j => j.jalur)));
    }

    // Load daftar guru aktif untuk saran nama penguji
    fetch('/api/guru')
      .then(r => r.json())
      .then(json => {
        if (json.success && Array.isArray(json.data)) {
          const names = json.data
            .filter((g: any) => (g.status || '').toLowerCase().trim() !== 'tidak aktif')
            .map((g: any) => String(g.nama || '').trim())
            .filter(Boolean);
          setGuruSuggestions(Array.from(new Set(names)));
        }
      })
      .catch(() => {});

    // Muat konfigurasi sesi & penguji tersimpan sebelumnya (jika ada)
    getRaporConfigSingle(CONFIG_STORAGE_KEY).then(({ data }) => {
      if (!data?.value) return;
      try {
        const saved = JSON.parse(data.value);
        if (saved.tanggalTes) setTanggalTes(saved.tanggalTes);
        if (saved.lokasiUmum) setLokasiUmum(saved.lokasiUmum);
        if (Array.isArray(saved.sessions) && saved.sessions.length > 0) {
          setJumlahSesi(saved.sessions.length);
          setSessions(saved.sessions);
        }
        if (Array.isArray(saved.examiners) && saved.examiners.length > 0) {
          setJumlahPenguji(saved.examiners.length);
          setExaminers(saved.examiners);
        }
        if (saved.distanceMode) setDistanceMode(saved.distanceMode);
      } catch {}
    });
  }, [isOpen, jalurStats.length]);

  // Target calon siswa sesuai jalur & filter
  const targetApplicants = useMemo(() => {
    const jalurSet = new Set(selectedJalurs.map(j => j.toLowerCase()));
    return applicants.filter(a => {
      const j = (a.jalurPendaftaran || 'Reguler').trim().toLowerCase();
      if (!jalurSet.has(j)) return false;
      if (onlyUnscheduled && a.jadwalTes && String(a.jadwalTes).trim()) return false;
      return true;
    });
  }, [applicants, selectedJalurs, onlyUnscheduled]);

  // Statistik distribusi jarak calon siswa terpilih
  const distancePreviewStats = useMemo(() => {
    const counts: Record<DistanceInfo['zona'], number> = {
      ring1: 0,
      ring2: 0,
      ring3: 0,
      ring4: 0,
      ring5: 0,
      ring6: 0,
      unknown: 0,
    };
    targetApplicants.forEach(a => {
      const info = estimateApplicantDistance(a.alamatLengkap, a.alamatSekolahAsal);
      counts[info.zona] += 1;
    });
    return counts;
  }, [targetApplicants]);

  if (!isOpen) return null;

  const handleToggleJalur = (jalur: string) => {
    setSelectedJalurs(prev =>
      prev.includes(jalur) ? prev.filter(j => j !== jalur) : [...prev, jalur]
    );
  };

  const handleChangeJumlahSesi = (val: number) => {
    const clamped = Math.max(1, Math.min(10, Number(val) || 1));
    setJumlahSesi(clamped);
    setSessions(prev => createSessions(clamped, prev));
  };

  const handleChangeJumlahPenguji = (val: number) => {
    const clamped = Math.max(1, Math.min(20, Number(val) || 1));
    setJumlahPenguji(clamped);
    setExaminers(prev => createExaminers(clamped, prev));
  };

  const formatJamSesi = (s: SessionDef) => {
    const m = (s.jamMulai || '').trim();
    const sel = (s.jamSelesai || '').trim();
    if (m && sel) return `${m} - ${sel} WIB`;
    return m || sel || '-';
  };

  const buildScheduleString = (item: MappedApplicant) => {
    const sesi = sessions[item.sesiIndex] || sessions[0];
    const ex = examiners[item.examinerIndex] || examiners[0];
    const tglLabel = formatTanggalTesIndo(tanggalTes);
    const jamStr = sesi ? formatJamSesi(sesi) : '';
    const pengujiNama = (ex?.nama || `Penguji ${item.examinerIndex + 1}`).trim();
    const ruangStr = (ex?.ruang || '').trim();
    const pengujiPart = ruangStr ? `${pengujiNama} (${ruangStr})` : pengujiNama;
    return `${tglLabel} | ${sesi?.label || `Sesi ${item.sesiIndex + 1}`} (${jamStr}) | Penguji: ${pengujiPart}`;
  };

  // Algoritma Generate Pemetaan Sesi & Penguji Merata + Berbasis Jarak Rumah
  const handleGenerate = () => {
    if (selectedJalurs.length === 0) {
      Swal.fire('Pilih Jalur', 'Mohon pilih minimal 1 jalur pendaftaran terlebih dahulu.', 'warning');
      return;
    }
    if (targetApplicants.length === 0) {
      Swal.fire('Peserta Kosong', 'Tidak ada calon siswa yang sesuai dengan jalur/filter terpilih.', 'info');
      return;
    }
    if (!tanggalTes) {
      Swal.fire('Tanggal Kosong', 'Mohon tentukan tanggal jadwal tes terlebih dahulu.', 'warning');
      return;
    }

    // Pastikan nama penguji minimal terisi fallback jika dibiarkan kosong
    const normalizedExaminers = examiners.map((ex, idx) => ({
      ...ex,
      nama: ex.nama.trim() || `Penguji ${idx + 1}`,
      ruang: ex.ruang.trim() || `Ruang ${idx + 1}`,
    }));
    setExaminers(normalizedExaminers);

    // 1. Hitung estimasi jarak setiap peserta
    const enriched = targetApplicants.map(a => ({
      raw: a,
      distance: estimateApplicantDistance(a.alamatLengkap, a.alamatSekolahAsal),
    }));

    // 2. Urutkan sesuai strategi pembagian
    enriched.sort((a, b) => {
      if (distanceMode === 'terdekat') {
        if (a.distance.distanceKm !== b.distance.distanceKm) {
          return a.distance.distanceKm - b.distance.distanceKm;
        }
      } else if (distanceMode === 'terjauh') {
        // Wilayah belum terdeteksi diletakkan di urutan terakhir agar tidak mengganggu urutan terjauh nyata
        const kmA = a.distance.zona === 'unknown' ? -1 : a.distance.distanceKm;
        const kmB = b.distance.zona === 'unknown' ? -1 : b.distance.distanceKm;
        if (kmA !== kmB) {
          return kmB - kmA;
        }
      } else {
        // Mode abjad / nomor pendaftaran
        const noA = String(a.raw.nomorPendaftaran || '');
        const noB = String(b.raw.nomorPendaftaran || '');
        if (noA !== noB) return noA.localeCompare(noB, 'id', { numeric: true });
      }
      return String(a.raw.namaLengkap || '').localeCompare(String(b.raw.namaLengkap || ''), 'id');
    });

    // 3. Bagi peserta secara MERATA ke jumlah Sesi
    const totalN = enriched.length;
    const S = sessions.length;
    const E = normalizedExaminers.length;
    const basePerSession = Math.floor(totalN / S);
    const remainderSessions = totalN % S;

    const result: MappedApplicant[] = [];
    let cursor = 0;

    for (let sIdx = 0; sIdx < S; sIdx++) {
      const quota = basePerSession + (sIdx < remainderSessions ? 1 : 0);
      const sessionSlice = enriched.slice(cursor, cursor + quota);
      cursor += quota;

      // 4. Di dalam tiap Sesi, bagi MERATA ke seluruh Penguji (round-robin seimbang)
      sessionSlice.forEach((entry, localIdx) => {
        const exIdx = localIdx % E;
        result.push({
          rowNumber: entry.raw.rowNumber,
          nomorPendaftaran: entry.raw.nomorPendaftaran || '-',
          namaLengkap: entry.raw.namaLengkap || '-',
          jalurPendaftaran: entry.raw.jalurPendaftaran || 'Reguler',
          asalSekolah: entry.raw.asalSekolah || '-',
          alamatLengkap: entry.raw.alamatLengkap || '-',
          alamatSekolahAsal: entry.raw.alamatSekolahAsal || '',
          nomorWaAyah: entry.raw.nomorWaAyah || '',
          nomorWaIbu: entry.raw.nomorWaIbu || '',
          distance: entry.distance,
          sesiIndex: sIdx,
          examinerIndex: exIdx,
        });
      });
    }

    // Urutkan tampilan pratinjau: Sesi -> Penguji -> Jarak / Nama
    result.sort((a, b) => {
      if (a.sesiIndex !== b.sesiIndex) return a.sesiIndex - b.sesiIndex;
      if (a.examinerIndex !== b.examinerIndex) return a.examinerIndex - b.examinerIndex;
      return a.namaLengkap.localeCompare(b.namaLengkap, 'id');
    });

    setMappedList(result);
    setPreviewSource('generated');
    setHasUnsavedChanges(true);
    setFilterPreviewSesi('all');
    setFilterPreviewExaminer('all');
    setSearchPreview('');
    setStep('preview');
  };

  // Rekonstruksi pemetaan tersimpan dari database (detail_jadwal_tes / jadwal_tes)
  const buildSavedPayload = (dateKey: string = selectedSavedDate): ExportOverridePayload | null => {
    const filtered = savedScheduleEntries.filter(entry => {
      if (dateKey === 'all') return true;
      const k = entry.detail.tanggal || entry.detail.tanggalLabel || 'tanpa-tanggal';
      return k === dateKey;
    });
    if (filtered.length === 0) return null;

    // 1. Kumpulkan sesi unik (urut sesuai nomor sesi)
    const sesiMap = new Map<string, { order: number; def: SessionDef }>();
    filtered.forEach(({ detail }) => {
      const key = `${detail.sesiIndex}|${detail.sesi.toLowerCase()}`;
      if (!sesiMap.has(key)) {
        const [mulai, selesai] = parseJamRange(detail.jam);
        sesiMap.set(key, {
          order: detail.sesiIndex,
          def: {
            id: detail.sesiIndex,
            label: detail.sesi,
            jamMulai: mulai,
            jamSelesai: selesai,
          },
        });
      }
    });
    const rebuiltSessions = Array.from(sesiMap.values())
      .sort((a, b) => a.order - b.order || a.def.label.localeCompare(b.def.label, 'id', { numeric: true }))
      .map((item, idx) => ({ ...item.def, id: idx + 1 }));

    const sesiKeyToIdx = new Map<string, number>();
    rebuiltSessions.forEach((s, idx) => {
      sesiKeyToIdx.set(s.label.toLowerCase(), idx);
    });

    // 2. Kumpulkan penguji unik (prioritaskan urutan penguji dari konfigurasi terakhir jika cocok)
    const configOrderMap = new Map<string, number>();
    examiners.forEach((ex, idx) => {
      const k = `${ex.nama.trim().toLowerCase()}|${ex.ruang.trim().toLowerCase()}`;
      if (!configOrderMap.has(k)) configOrderMap.set(k, idx);
    });

    const exMap = new Map<string, { order: number; def: ExaminerDef }>();
    filtered.forEach(({ detail }) => {
      const nama = detail.penguji || 'Penguji 1';
      const ruang = detail.ruang || '';
      const key = `${nama.toLowerCase()}|${ruang.toLowerCase()}`;
      if (!exMap.has(key)) {
        const ruangNumMatch = ruang.match(/\d+/);
        const order = configOrderMap.has(key)
          ? configOrderMap.get(key)!
          : (ruangNumMatch ? 100 + Number(ruangNumMatch[0]) : 1000 + exMap.size);
        exMap.set(key, {
          order,
          def: { id: exMap.size + 1, nama, ruang: ruang || `Ruang ${exMap.size + 1}` },
        });
      }
    });
    const rebuiltExaminers = Array.from(exMap.values())
      .sort((a, b) => a.order - b.order || a.def.nama.localeCompare(b.def.nama, 'id'))
      .map((item, idx) => ({ ...item.def, id: idx + 1 }));

    const exKeyToIdx = new Map<string, number>();
    rebuiltExaminers.forEach((ex, idx) => {
      exKeyToIdx.set(`${ex.nama.toLowerCase()}|${ex.ruang.toLowerCase()}`, idx);
      // Fallback lookup tanpa ruang
      if (!exKeyToIdx.has(ex.nama.toLowerCase())) {
        exKeyToIdx.set(ex.nama.toLowerCase(), idx);
      }
    });

    // 3. Petakan peserta ke indeks sesi & penguji
    const rebuiltMapped: MappedApplicant[] = filtered.map(({ applicant, detail }) => {
      const sIdx = sesiKeyToIdx.get(detail.sesi.toLowerCase()) ?? 0;
      const exKey = `${(detail.penguji || 'Penguji 1').toLowerCase()}|${(detail.ruang || '').toLowerCase()}`;
      const eIdx = exKeyToIdx.get(exKey) ?? exKeyToIdx.get((detail.penguji || '').toLowerCase()) ?? 0;
      return {
        rowNumber: applicant.rowNumber,
        nomorPendaftaran: applicant.nomorPendaftaran || '-',
        namaLengkap: applicant.namaLengkap || '-',
        jalurPendaftaran: applicant.jalurPendaftaran || 'Reguler',
        asalSekolah: applicant.asalSekolah || '-',
        alamatLengkap: applicant.alamatLengkap || '-',
        alamatSekolahAsal: applicant.alamatSekolahAsal || '',
        nomorWaAyah: applicant.nomorWaAyah || '',
        nomorWaIbu: applicant.nomorWaIbu || '',
        distance: estimateApplicantDistance(applicant.alamatLengkap, applicant.alamatSekolahAsal),
        sesiIndex: sIdx,
        examinerIndex: eIdx,
      };
    });

    rebuiltMapped.sort((a, b) => {
      if (a.sesiIndex !== b.sesiIndex) return a.sesiIndex - b.sesiIndex;
      if (a.examinerIndex !== b.examinerIndex) return a.examinerIndex - b.examinerIndex;
      return a.namaLengkap.localeCompare(b.namaLengkap, 'id');
    });

    const firstDetail = filtered[0].detail;
    const distinctJalurs = Array.from(new Set(rebuiltMapped.map(m => m.jalurPendaftaran).filter(Boolean)));

    return {
      mappedList: rebuiltMapped,
      sessions: rebuiltSessions,
      examiners: rebuiltExaminers,
      tanggalTes: firstDetail.tanggal || tanggalTes,
      tanggalLabel: firstDetail.tanggalLabel || formatTanggalTesIndo(firstDetail.tanggal || tanggalTes),
      lokasiUmum: firstDetail.lokasi || lokasiUmum || 'MTs Almaarif 01 Singosari',
      jalurs: distinctJalurs,
      modeLabel: 'Hasil Tersimpan di Database',
    };
  };

  const handleLoadSavedSchedule = (
    dateKey: string = selectedSavedDate,
    action: 'view' | 'excel' | 'pdf' | 'print' = 'view'
  ) => {
    const payload = buildSavedPayload(dateKey);
    if (!payload) {
      Swal.fire('Belum Ada Jadwal', 'Belum ada hasil pemetaan jadwal tes yang tersimpan di database.', 'info');
      return;
    }

    if (action === 'excel') {
      handleExportExcel(payload);
      return;
    }
    if (action === 'pdf') {
      handleDownloadPdf(payload);
      return;
    }
    if (action === 'print') {
      handlePrintSchedule(payload);
      return;
    }

    if (payload.tanggalTes) setTanggalTes(payload.tanggalTes);
    if (payload.lokasiUmum) setLokasiUmum(payload.lokasiUmum);
    setJumlahSesi(payload.sessions.length);
    setSessions(payload.sessions);
    setJumlahPenguji(payload.examiners.length);
    setExaminers(payload.examiners);
    setMappedList(payload.mappedList);
    setPreviewSource('saved');
    setHasUnsavedChanges(false);
    setFilterPreviewSesi('all');
    setFilterPreviewExaminer('all');
    setSearchPreview('');
    setStep('preview');
  };

  // Simpan massal ke Database SPMB + simpan template konfigurasi
  const handleSaveToDatabase = async () => {
    if (mappedList.length === 0) return;

    const confirm = await Swal.fire({
      title: 'Terapkan Jadwal Tes Massal?',
      html: `
        <div style="text-align: left; font-size: 0.9rem; line-height: 1.5;">
          Sistem akan memperbarui jadwal tes untuk <strong>${mappedList.length} calon siswa</strong> pada:
          <ul style="margin: 8px 0 0; padding-left: 18px;">
            <li><strong>Tanggal:</strong> ${escHtml(formatTanggalTesIndo(tanggalTes))}</li>
            <li><strong>Jumlah Sesi:</strong> ${sessions.length} Sesi</li>
            <li><strong>Jumlah Penguji:</strong> ${examiners.length} Penguji</li>
          </ul>
          <p style="margin: 10px 0 0; font-size: 0.82rem; color: #64748b;">
            Jadwal baru akan langsung tampil di tabel Rekap Pendaftar dan di Portal SPMB masing-masing wali santri.
          </p>
        </div>
      `,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Ya, Simpan Sekarang',
      cancelButtonText: 'Periksa Lagi',
      confirmButtonColor: '#059669',
    });

    if (!confirm.isConfirmed) return;

    setIsSaving(true);
    try {
      const tglLabel = formatTanggalTesIndo(tanggalTes);
      const assignments = mappedList.map(item => {
        const sesi = sessions[item.sesiIndex] || sessions[0];
        const ex = examiners[item.examinerIndex] || examiners[0];
        return {
          id: item.rowNumber,
          jadwalTes: buildScheduleString(item),
          detailJadwalTes: {
            tanggal: tanggalTes,
            tanggalLabel: tglLabel,
            lokasi: lokasiUmum,
            sesi: sesi?.label || `Sesi ${item.sesiIndex + 1}`,
            sesiIndex: item.sesiIndex + 1,
            jam: sesi ? formatJamSesi(sesi) : '',
            penguji: ex?.nama || `Penguji ${item.examinerIndex + 1}`,
            ruang: ex?.ruang || `Ruang ${item.examinerIndex + 1}`,
            wilayahDeteksi: item.distance.detectedArea,
            estimasiKm: item.distance.distanceKm === 9999 ? null : item.distance.distanceKm,
          },
        };
      });

      const res = await fetch('/api/spmb/jadwal-massal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignments }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Gagal menyimpan pemetaan jadwal tes');
      }

      // Simpan konfigurasi sesi & penguji terakhir agar praktis saat dibuka kembali
      await upsertRaporConfig(
        CONFIG_STORAGE_KEY,
        JSON.stringify({
          tanggalTes,
          lokasiUmum,
          sessions,
          examiners,
          distanceMode,
          updatedAt: new Date().toISOString(),
        })
      );

      setPreviewSource('saved');
      setHasUnsavedChanges(false);
      onSaved();

      const afterSave = await Swal.fire({
        icon: 'success',
        title: 'Jadwal Tes Berhasil Diterapkan!',
        text: `Pemetaan sesi & penguji telah disimpan untuk ${json.updatedCount} calon siswa. Anda bisa langsung download Excel atau cetak daftar hadir penguji sekarang.`,
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonText: 'Download Excel (.xlsx)',
        denyButtonText: 'Cetak Daftar Hadir',
        cancelButtonText: 'Tetap di Halaman Ini',
        confirmButtonColor: '#16a34a',
        denyButtonColor: '#7c3aed',
      });

      if (afterSave.isConfirmed) {
        handleExportExcel();
      } else if (afterSave.isDenied) {
        handlePrintSchedule();
      }
    } catch (err: any) {
      Swal.fire('Gagal Menyimpan', err.message || 'Terjadi kesalahan jaringan', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Export Excel lengkap (Matriks + Semua Peserta + Per Penguji)
  const handleExportExcel = (override?: ExportOverridePayload) => {
    const activeList = override?.mappedList ?? mappedList;
    const activeSessions = override?.sessions ?? sessions;
    const activeExaminers = override?.examiners ?? examiners;
    const activeTanggal = override?.tanggalTes ?? tanggalTes;
    const activeLokasi = override?.lokasiUmum ?? lokasiUmum;
    const activeJalurs = override?.jalurs ?? selectedJalurs;
    const activeModeLabel =
      override?.modeLabel ??
      (distanceMode === 'terdekat'
        ? 'Terdekat -> Terjauh'
        : distanceMode === 'terjauh'
          ? 'Terjauh -> Terdekat'
          : 'Merata (No. Pendaftaran)');

    if (activeList.length === 0) return;
    const wb = XLSX.utils.book_new();
    const tglLabel = override?.tanggalLabel || formatTanggalTesIndo(activeTanggal);
    const usedNames = new Set<string>();

    const makeUniqueSheet = (raw: string) => {
      const base = raw.replace(/[\\/?*\[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Sheet';
      if (!usedNames.has(base.toLowerCase())) {
        usedNames.add(base.toLowerCase());
        return base;
      }
      for (let n = 2; n < 999; n++) {
        const sfx = ` (${n})`;
        const cand = `${base.slice(0, 31 - sfx.length)}${sfx}`;
        if (!usedNames.has(cand.toLowerCase())) {
          usedNames.add(cand.toLowerCase());
          return cand;
        }
      }
      return base;
    };

    // 1. Sheet Ringkasan Matriks Sesi x Penguji
    const matriksAoa: any[][] = [
      ['MATRIKS PEMETAAN JADWAL TES SPMB'],
      ['MTs ALMAARIF 01 SINGOSARI'],
      [`Tanggal Tes: ${tglLabel} | Lokasi: ${activeLokasi}`],
      [`Jalur: ${activeJalurs.join(', ')} | Sumber/Urutan: ${activeModeLabel}`],
      [],
      ['Sesi', 'Waktu', ...activeExaminers.map(e => `${e.nama} (${e.ruang})`), 'Total Sesi'],
    ];

    activeSessions.forEach((s, sIdx) => {
      const rowCounts = activeExaminers.map((_, eIdx) =>
        activeList.filter(m => m.sesiIndex === sIdx && m.examinerIndex === eIdx).length
      );
      const totalSesi = rowCounts.reduce((a, b) => a + b, 0);
      matriksAoa.push([s.label, formatJamSesi(s), ...rowCounts, totalSesi]);
    });

    const totalPerExaminer = activeExaminers.map((_, eIdx) =>
      activeList.filter(m => m.examinerIndex === eIdx).length
    );
    matriksAoa.push(['TOTAL KESELURUHAN', '', ...totalPerExaminer, activeList.length]);

    const wsMatriks = XLSX.utils.aoa_to_sheet(matriksAoa);
    wsMatriks['!cols'] = [{ wch: 16 }, { wch: 20 }, ...activeExaminers.map(() => ({ wch: 24 })), { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, wsMatriks, makeUniqueSheet('Ringkasan Matriks'));

    // 2. Sheet Semua Peserta
    const allAoa: any[][] = [
      ['DAFTAR LENGKAP PEMETAAN JADWAL TES SPMB'],
      [`Tanggal: ${tglLabel} | Total: ${activeList.length} Calon Siswa`],
      [],
      ['No', 'No. Pendaftaran', 'Nama Calon Siswa', 'Jalur', 'Asal Sekolah', 'Wilayah & Jarak', 'Alamat Lengkap', 'Sesi', 'Jam Tes', 'Penguji', 'Ruang', 'No. WA Ortu'],
      ...activeList.map((m, idx) => {
        const s = activeSessions[m.sesiIndex];
        const ex = activeExaminers[m.examinerIndex];
        return [
          idx + 1,
          m.nomorPendaftaran,
          m.namaLengkap,
          m.jalurPendaftaran,
          m.asalSekolah,
          m.distance.distanceKm === 9999 ? m.distance.detectedArea : `${m.distance.detectedArea} (~${m.distance.distanceKm} km)`,
          m.alamatLengkap,
          s?.label || `Sesi ${m.sesiIndex + 1}`,
          s ? formatJamSesi(s) : '-',
          ex?.nama || `Penguji ${m.examinerIndex + 1}`,
          ex?.ruang || '-',
          m.nomorWaAyah || m.nomorWaIbu || '-',
        ];
      }),
    ];
    const wsAll = XLSX.utils.aoa_to_sheet(allAoa);
    wsAll['!cols'] = [
      { wch: 5 }, { wch: 18 }, { wch: 30 }, { wch: 16 }, { wch: 24 }, { wch: 24 },
      { wch: 38 }, { wch: 10 }, { wch: 18 }, { wch: 26 }, { wch: 12 }, { wch: 16 },
    ];
    XLSX.utils.book_append_sheet(wb, wsAll, makeUniqueSheet('Semua Peserta'));

    // 3. Sheet per Penguji (untuk absensi & lembar tes masing-masing penguji)
    activeExaminers.forEach((ex, eIdx) => {
      const exItems = activeList.filter(m => m.examinerIndex === eIdx);
      const exAoa: any[][] = [
        [`DAFTAR PESERTA TES - PENGUJI: ${ex.nama.toUpperCase()} (${ex.ruang})`],
        [`Tanggal: ${tglLabel} | Total Peserta: ${exItems.length} Siswa`],
        [],
        ['No', 'Sesi', 'Jam Tes', 'No. Pendaftaran', 'Nama Calon Siswa', 'Jalur', 'Asal Sekolah', 'Wilayah', 'Nilai / Catatan', 'Paraf'],
        ...exItems.map((m, idx) => {
          const s = activeSessions[m.sesiIndex];
          return [
            idx + 1,
            s?.label || `Sesi ${m.sesiIndex + 1}`,
            s ? formatJamSesi(s) : '-',
            m.nomorPendaftaran,
            m.namaLengkap,
            m.jalurPendaftaran,
            m.asalSekolah,
            m.distance.detectedArea,
            '',
            '',
          ];
        }),
      ];
      const wsEx = XLSX.utils.aoa_to_sheet(exAoa);
      wsEx['!cols'] = [
        { wch: 5 }, { wch: 10 }, { wch: 18 }, { wch: 18 }, { wch: 30 },
        { wch: 16 }, { wch: 24 }, { wch: 22 }, { wch: 20 }, { wch: 12 },
      ];
      XLSX.utils.book_append_sheet(wb, wsEx, makeUniqueSheet(ex.nama || `Penguji ${eIdx + 1}`));
    });

    const fileDatePart = activeTanggal || 'Tersimpan';
    XLSX.writeFile(wb, `Pemetaan_Jadwal_Tes_SPMB_${fileDatePart}.xlsx`);
  };

  // Download PDF Jadwal Pembagian Sesi (Rapi, Ramah Dibaca di HP & PC)
  const handleDownloadPdf = async (override?: ExportOverridePayload) => {
    const activeList = override?.mappedList ?? mappedList;
    const activeSessions = override?.sessions ?? sessions;
    const activeExaminers = override?.examiners ?? examiners;
    const activeTanggal = override?.tanggalTes ?? tanggalTes;
    const activeLokasi = override?.lokasiUmum ?? lokasiUmum;

    if (activeList.length === 0) return;
    setIsExportingPdf(true);

    try {
      const tglLabel = override?.tanggalLabel || formatTanggalTesIndo(activeTanggal);
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
      const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
      const marginX = 10;
      const contentWidth = pageWidth - marginX * 2; // 277mm

      let currentY = 8;

      // 1. Muat Kop Surat (opsional, fallback otomatis jika gagal)
      try {
        const res = await fetch('/kop_surat_mts.png');
        if (res.ok) {
          const blob = await res.blob();
          const dataUrl: string = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          if (dataUrl) {
            const imgMeta: { w: number; h: number } = await new Promise(resolve => {
              const img = new Image();
              img.onload = () => resolve({ w: img.naturalWidth || 1000, h: img.naturalHeight || 200 });
              img.onerror = () => resolve({ w: 1000, h: 200 });
              img.src = dataUrl;
            });
            const maxW = 165;
            const maxH = 22;
            const ratio = Math.min(maxW / imgMeta.w, maxH / imgMeta.h);
            const drawW = imgMeta.w * ratio;
            const drawH = imgMeta.h * ratio;
            doc.addImage(dataUrl, 'PNG', (pageWidth - drawW) / 2, currentY, drawW, drawH);
            currentY += drawH + 3;
          }
        }
      } catch {
        // Fallback tanpa gambar kop surat
      }

      // 2. Judul Utama
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13.5);
      doc.setTextColor(15, 23, 42);
      doc.text('JADWAL PEMBAGIAN SESI TES SPMB', pageWidth / 2, currentY + 4, { align: 'center' });
      currentY += 7.5;

      // 3. Strip Info Tanggal, Lokasi & Total Siswa
      doc.setFillColor(236, 253, 245); // #ecfdf5
      doc.setDrawColor(167, 243, 208); // #a7f3d0
      doc.setLineWidth(0.35);
      doc.roundedRect(marginX, currentY, contentWidth, 8.5, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(6, 95, 70); // #065f46
      const infoLine = `Hari / Tanggal: ${tglLabel}   •   Lokasi: ${activeLokasi}   •   Total Peserta: ${activeList.length} Calon Siswa`;
      doc.text(infoLine, pageWidth / 2, currentY + 5.6, { align: 'center' });
      currentY += 11;

      // 4. Ringkasan Pill per Sesi (mudah dipindai oleh wali santri)
      const sessionPalettes: Array<{ bg: [number, number, number]; text: [number, number, number]; border: [number, number, number] }> = [
        { bg: [224, 242, 254], text: [3, 105, 161], border: [186, 230, 253] },   // Sky (Sesi 1)
        { bg: [220, 252, 231], text: [21, 128, 61], border: [187, 247, 208] },   // Emerald (Sesi 2)
        { bg: [254, 243, 199], text: [180, 83, 9], border: [253, 230, 138] },    // Amber (Sesi 3)
        { bg: [243, 232, 255], text: [109, 40, 217], border: [233, 213, 255] },  // Purple (Sesi 4)
        { bg: [255, 237, 213], text: [194, 65, 12], border: [254, 215, 170] },   // Orange (Sesi 5)
      ];

      const sesiSummaryTexts = activeSessions.map((s, sIdx) => {
        const cnt = activeList.filter(m => m.sesiIndex === sIdx).length;
        return `${s.label} (${formatJamSesi(s)}): ${cnt} Siswa`;
      });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      const pillPadX = 4;
      const pillGap = 3;
      const pillWidths = sesiSummaryTexts.map(txt => doc.getTextWidth(txt) + pillPadX * 2);
      const totalPillW = pillWidths.reduce((a, b) => a + b, 0) + pillGap * Math.max(0, pillWidths.length - 1);

      if (totalPillW <= contentWidth && sesiSummaryTexts.length > 0) {
        let px = (pageWidth - totalPillW) / 2;
        sesiSummaryTexts.forEach((txt, idx) => {
          const pal = sessionPalettes[idx % sessionPalettes.length];
          const pw = pillWidths[idx];
          doc.setFillColor(...pal.bg);
          doc.setDrawColor(...pal.border);
          doc.setLineWidth(0.3);
          doc.roundedRect(px, currentY, pw, 6.5, 1.8, 1.8, 'FD');
          doc.setTextColor(...pal.text);
          doc.text(txt, px + pw / 2, currentY + 4.4, { align: 'center' });
          px += pw + pillGap;
        });
        currentY += 9;
      }

      // 5. Catatan ramah untuk wali santri
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.6);
      doc.setTextColor(71, 85, 105);
      doc.text(
        'Catatan: Mohon calon siswa hadir 15 menit sebelum jam tes dimulai sesuai pembagian sesi, penguji, dan ruang berikut ini.',
        pageWidth / 2,
        currentY + 2.5,
        { align: 'center' }
      );
      currentY += 5.5;

      // 6. Susun Baris Tabel Dikelompokkan per Sesi -> Ruang/Penguji -> Nama
      const tableBody: any[] = [];
      let runningNo = 1;

      activeSessions.forEach((s, sIdx) => {
        const sItems = activeList
          .filter(m => m.sesiIndex === sIdx)
          .sort((a, b) => {
            if (a.examinerIndex !== b.examinerIndex) return a.examinerIndex - b.examinerIndex;
            return a.namaLengkap.localeCompare(b.namaLengkap, 'id');
          });
        if (sItems.length === 0) return;

        const pal = sessionPalettes[sIdx % sessionPalettes.length];
        const jamStr = formatJamSesi(s);

        // Baris Pemisah Sesi agar sangat mudah dibaca
        tableBody.push([
          {
            content: `${s.label.toUpperCase()}   |   ${jamStr}   •   ${sItems.length} Calon Siswa`,
            colSpan: 9,
            styles: {
              fillColor: pal.bg,
              textColor: pal.text,
              fontStyle: 'bold',
              fontSize: 8.5,
              halign: 'left',
              cellPadding: { top: 2.5, bottom: 2.5, left: 3.5, right: 3 },
            },
          },
        ]);

        sItems.forEach(m => {
          const ex = activeExaminers[m.examinerIndex];
          tableBody.push([
            runningNo++,
            m.nomorPendaftaran || '-',
            m.namaLengkap || '-',
            m.jalurPendaftaran || '-',
            m.asalSekolah || '-',
            {
              content: s.label || `Sesi ${sIdx + 1}`,
              styles: {
                fillColor: pal.bg,
                textColor: pal.text,
                fontStyle: 'bold',
                halign: 'center',
              },
            },
            jamStr,
            ex?.nama || `Penguji ${m.examinerIndex + 1}`,
            ex?.ruang || '-',
          ]);
        });
      });

      // 7. Render AutoTable dengan 9 Kolom Tepat Sesuai Permintaan
      autoTable(doc, {
        startY: currentY,
        margin: { top: 12, bottom: 14, left: marginX, right: marginX },
        head: [['No', 'No. Pendaftar', 'Nama', 'Jalur', 'Asal Sekolah', 'Sesi', 'Jam Tes', 'Penguji', 'Ruang']],
        body: tableBody,
        showHead: 'everyPage',
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 8,
          textColor: [30, 41, 59],
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
          cellPadding: { top: 2.2, bottom: 2.2, left: 2.4, right: 2.4 },
          valign: 'middle',
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: [15, 118, 110], // #0f766e (Teal profesional)
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8.3,
          halign: 'center',
          cellPadding: { top: 2.8, bottom: 2.8, left: 2.4, right: 2.4 },
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252], // #f8fafc
        },
        columnStyles: {
          0: { cellWidth: 10, halign: 'center', textColor: [71, 85, 105] },
          1: { cellWidth: 29, halign: 'center', fontSize: 7.5 },
          2: { cellWidth: 53, halign: 'left', fontStyle: 'bold', textColor: [15, 23, 42] },
          3: { cellWidth: 25, halign: 'center', fontSize: 7.6 },
          4: { cellWidth: 46, halign: 'left' },
          5: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
          6: { cellWidth: 29, halign: 'center', fontSize: 7.6 },
          7: { cellWidth: 47, halign: 'left' },
          8: { cellWidth: 20, halign: 'center', fontStyle: 'bold', textColor: [15, 118, 110] },
        },
      });

      // 8. Footer Halaman Rapi di Setiap Halaman
      const totalPages = doc.getNumberOfPages();
      for (let p = 1; p <= totalPages; p++) {
        doc.setPage(p);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.3);
        doc.line(marginX, pageHeight - 10, pageWidth - marginX, pageHeight - 10);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(
          `MTs Almaarif 01 Singosari  •  Jadwal Pembagian Sesi Tes SPMB (${tglLabel})`,
          marginX,
          pageHeight - 5.5
        );

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(51, 65, 85);
        doc.text(`Halaman ${p} dari ${totalPages}`, pageWidth - marginX, pageHeight - 5.5, { align: 'right' });
      }

      const fileDatePart = activeTanggal || 'Tersimpan';
      doc.save(`Jadwal_Pembagian_Sesi_SPMB_${fileDatePart}.pdf`);
    } catch (err: any) {
      Swal.fire('Gagal Membuat PDF', err?.message || 'Terjadi kesalahan saat membuat file PDF.', 'error');
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Cetak Daftar Hadir & Jadwal per Penguji (A4 Portrait rapi)
  const handlePrintSchedule = (override?: ExportOverridePayload) => {
    const activeList = override?.mappedList ?? mappedList;
    const activeSessions = override?.sessions ?? sessions;
    const activeExaminers = override?.examiners ?? examiners;
    const activeTanggal = override?.tanggalTes ?? tanggalTes;
    const activeLokasi = override?.lokasiUmum ?? lokasiUmum;

    if (activeList.length === 0) return;
    const tglLabel = override?.tanggalLabel || formatTanggalTesIndo(activeTanggal);
    const originUrl = typeof window !== 'undefined' ? window.location.origin : '';

    const sheetsHtml = activeExaminers
      .map((ex, eIdx) => {
        const exItems = activeList.filter(m => m.examinerIndex === eIdx);
        const rowsHtml =
          exItems.length === 0
            ? `<tr><td colspan="8" style="text-align:center; padding: 14px; color:#64748b;">Tidak ada peserta terjadwal.</td></tr>`
            : exItems
                .map((m, idx) => {
                  const s = activeSessions[m.sesiIndex];
                  return `
                    <tr>
                      <td style="text-align:center;">${idx + 1}</td>
                      <td style="text-align:center; font-weight:700;">${escHtml(s?.label || '')}<br/><span style="font-size:7.5pt; font-weight:400;">${escHtml(s ? formatJamSesi(s) : '')}</span></td>
                      <td style="font-family:monospace; font-size:8pt;">${escHtml(m.nomorPendaftaran)}</td>
                      <td style="font-weight:700;">${escHtml(m.namaLengkap)}</td>
                      <td>${escHtml(m.jalurPendaftaran)}</td>
                      <td>${escHtml(m.asalSekolah)}</td>
                      <td style="font-size:8pt;">${escHtml(m.distance.detectedArea)}</td>
                      <td></td>
                    </tr>
                  `;
                })
                .join('');

        return `
          <div class="sheet">
            <img src="${originUrl}/kop_surat_mts.png" alt="Kop Surat" style="width:100%; max-height:72px; object-fit:contain; display:block; margin:0 auto 6px;" />
            <div style="text-align:center; margin-bottom:10px;">
              <div style="font-size:12pt; font-weight:900; text-transform:uppercase;">DAFTAR PESERTA &amp; PRESENSI TES SPMB</div>
              <div style="font-size:9.5pt; font-weight:700;">${escHtml(tglLabel)} &bull; ${escHtml(activeLokasi)}</div>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:9pt; font-weight:700; margin-bottom:8px; background:#f8fafc; padding:6px 10px; border:1px solid #000;">
              <div>Penguji: ${escHtml(ex.nama)} (${escHtml(ex.ruang)})</div>
              <div>Total Peserta: ${exItems.length} Calon Siswa</div>
            </div>
            <table>
              <thead>
                <tr>
                  <th style="width:4%;">No</th>
                  <th style="width:16%;">Sesi &amp; Jam</th>
                  <th style="width:14%;">No. Daftar</th>
                  <th style="width:22%; text-align:left;">Nama Calon Siswa</th>
                  <th style="width:11%;">Jalur</th>
                  <th style="width:14%; text-align:left;">Asal Sekolah</th>
                  <th style="width:11%; text-align:left;">Wilayah</th>
                  <th style="width:8%;">Paraf</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
            <div style="margin-top:22px; display:flex; justify-content:flex-end; font-size:9pt;">
              <div style="text-align:center; min-width:210px;">
                <div>Singosari, ${escHtml(tglLabel)}</div>
                <div style="font-weight:700; margin-top:2px;">Penguji Tes SPMB</div>
                <div style="height:48px;"></div>
                <div style="font-weight:900; text-decoration:underline;">${escHtml(ex.nama)}</div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    const win = window.open('', '_blank', 'width=1024,height=760');
    if (!win) return;
    win.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>Daftar Peserta &amp; Jadwal Tes SPMB - ${escHtml(tglLabel)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 0; color: #000; background: #fff; font-size: 8.5pt; }
    .sheet { page-break-after: always; break-after: page; }
    .sheet:last-child { page-break-after: auto; break-after: auto; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 8pt; }
    th, td { border: 1px solid #000; padding: 4px 5px; word-break: break-word; }
    th { background: #e2e8f0; font-weight: 700; text-align: center; }
    tr { page-break-inside: avoid; }
    thead { display: table-header-group; }
  </style>
</head>
<body>${sheetsHtml}</body>
</html>`);
    win.document.close();
    setTimeout(() => {
      win.focus();
      win.print();
    }, 450);
  };

  // Filtered rows for preview table
  const filteredPreview = mappedList.filter(item => {
    if (filterPreviewSesi !== 'all' && String(item.sesiIndex) !== filterPreviewSesi) return false;
    if (filterPreviewExaminer !== 'all' && String(item.examinerIndex) !== filterPreviewExaminer) return false;
    if (searchPreview.trim()) {
      const q = searchPreview.toLowerCase();
      return (
        item.namaLengkap.toLowerCase().includes(q) ||
        item.nomorPendaftaran.toLowerCase().includes(q) ||
        item.alamatLengkap.toLowerCase().includes(q) ||
        item.distance.detectedArea.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleManualReassign = (rowNumber: number | string, field: 'sesiIndex' | 'examinerIndex', newVal: number) => {
    setHasUnsavedChanges(true);
    setMappedList(prev =>
      prev.map(item =>
        String(item.rowNumber) === String(rowNumber) ? { ...item, [field]: newVal } : item
      )
    );
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: '#ffffff',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '1080px',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.35)',
        }}
      >
        {/* Header Modal */}
        <div
          style={{
            padding: '16px 22px',
            background: 'linear-gradient(135deg, #0e7490 0%, #0369a1 100%)',
            color: '#ffffff',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <i className="fas fa-calendar-check"></i>
              Pemetaan Jadwal Tes &amp; Sesi SPMB Cerdas
            </h2>
            <p style={{ margin: '3px 0 0', fontSize: '0.82rem', opacity: 0.9 }}>
              Bagi calon siswa secara merata ke setiap sesi &amp; penguji dengan prioritas jarak rumah dari MTs Almaarif 01 Singosari
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.18)',
              border: 'none',
              color: '#ffffff',
              width: '34px',
              height: '34px',
              borderRadius: '8px',
              cursor: 'pointer',
              fontSize: '1rem',
            }}
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Step Indicator */}
        <div
          style={{
            display: 'flex',
            gap: '8px',
            padding: '10px 22px',
            background: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => setStep('config')}
              style={{
                padding: '6px 14px',
                borderRadius: '999px',
                border: 'none',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                background: step === 'config' ? '#0284c7' : '#e2e8f0',
                color: step === 'config' ? '#ffffff' : '#475569',
              }}
            >
              1. Pengaturan Jalur, Sesi, Penguji &amp; Jarak
            </button>
            <i className="fas fa-chevron-right" style={{ color: '#94a3b8', fontSize: '0.75rem' }}></i>
            <button
              type="button"
              disabled={mappedList.length === 0 && savedScheduleEntries.length === 0}
              onClick={() => {
                if (mappedList.length > 0) {
                  setStep('preview');
                } else if (savedScheduleEntries.length > 0) {
                  handleLoadSavedSchedule(selectedSavedDate, 'view');
                }
              }}
              style={{
                padding: '6px 14px',
                borderRadius: '999px',
                border: 'none',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: mappedList.length > 0 || savedScheduleEntries.length > 0 ? 'pointer' : 'not-allowed',
                background:
                  step === 'preview'
                    ? '#059669'
                    : savedScheduleEntries.length > 0 && mappedList.length === 0
                      ? '#dcfce7'
                      : '#e2e8f0',
                color:
                  step === 'preview'
                    ? '#ffffff'
                    : savedScheduleEntries.length > 0 && mappedList.length === 0
                      ? '#15803d'
                      : '#64748b',
                opacity: mappedList.length > 0 || savedScheduleEntries.length > 0 ? 1 : 0.65,
              }}
            >
              2. Hasil Pemetaan &amp; Download ({mappedList.length > 0 ? mappedList.length : savedScheduleEntries.length} Siswa)
            </button>
          </div>
          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0369a1', background: '#e0f2fe', padding: '5px 12px', borderRadius: '999px' }}>
            Target Terpilih: {targetApplicants.length} Calon Siswa
          </div>
        </div>

        {/* Body Content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '18px 22px' }}>
          {step === 'config' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {/* BANNER HASIL PEMETAAN TERSIMPAN (UNTUK DOWNLOAD / CETAK / EDIT ULANG) */}
              {savedScheduleEntries.length > 0 && (
                <div
                  style={{
                    border: '2px solid #10b981',
                    borderRadius: '12px',
                    padding: '14px 16px',
                    background: 'linear-gradient(135deg, #ecfdf5 0%, #f0fdf4 100%)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div
                        style={{
                          width: '38px',
                          height: '38px',
                          borderRadius: '10px',
                          background: '#059669',
                          color: '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1rem',
                          flexShrink: 0,
                        }}
                      >
                        <i className="fas fa-check-double"></i>
                      </div>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#065f46' }}>
                          Sudah Ada Pemetaan Jadwal Tes Tersimpan ({savedScheduleEntries.length} Calon Siswa)
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#047857', marginTop: '2px' }}>
                          Anda bisa langsung mengunduh Excel, mencetak daftar hadir penguji, atau meninjau ulang hasil pemetaan tanpa perlu generate ulang.
                        </div>
                      </div>
                    </div>

                    {savedDateOptions.length > 1 && (
                      <select
                        value={selectedSavedDate}
                        onChange={e => setSelectedSavedDate(e.target.value)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: '8px',
                          border: '1.5px solid #34d399',
                          background: '#ffffff',
                          color: '#065f46',
                          fontWeight: 700,
                          fontSize: '0.8rem',
                        }}
                      >
                        <option value="all">Semua Tanggal ({savedScheduleEntries.length} Siswa)</option>
                        {savedDateOptions.map(opt => (
                          <option key={opt.key} value={opt.key}>
                            {opt.label} ({opt.count} Siswa)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => handleLoadSavedSchedule(selectedSavedDate, 'excel')}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '8px',
                        border: 'none',
                        background: '#16a34a',
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: '0.82rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        boxShadow: '0 2px 6px rgba(22, 163, 74, 0.25)',
                      }}
                    >
                      <i className="fas fa-file-excel"></i> Download Excel Hasil Pemetaan
                    </button>
                    <button
                      type="button"
                      disabled={isExportingPdf}
                      onClick={() => handleLoadSavedSchedule(selectedSavedDate, 'pdf')}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '8px',
                        border: 'none',
                        background: isExportingPdf ? '#94a3b8' : '#e11d48',
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: '0.82rem',
                        cursor: isExportingPdf ? 'wait' : 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        boxShadow: '0 2px 6px rgba(225, 29, 72, 0.25)',
                      }}
                    >
                      <i className={isExportingPdf ? 'fas fa-spinner fa-spin' : 'fas fa-file-pdf'}></i>{' '}
                      {isExportingPdf ? 'Menyiapkan PDF...' : 'Download PDF Jadwal Sesi'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadSavedSchedule(selectedSavedDate, 'print')}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '8px',
                        border: 'none',
                        background: '#7c3aed',
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: '0.82rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        boxShadow: '0 2px 6px rgba(124, 58, 237, 0.25)',
                      }}
                    >
                      <i className="fas fa-print"></i> Cetak Daftar Hadir Penguji
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadSavedSchedule(selectedSavedDate, 'view')}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '8px',
                        border: '1.5px solid #059669',
                        background: '#ffffff',
                        color: '#065f46',
                        fontWeight: 800,
                        fontSize: '0.82rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <i className="fas fa-eye"></i> Lihat &amp; Edit Pemetaan Tersimpan
                    </button>
                  </div>
                </div>
              )}

              {/* 1. PILIH BEBERAPA JALUR */}
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px 16px', background: '#ffffff' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a' }}>
                    <span style={{ background: '#0284c7', color: '#fff', borderRadius: '6px', padding: '2px 7px', marginRight: '8px', fontSize: '0.78rem' }}>1</span>
                    Pilih Jalur Pendaftaran (Bisa Pilih Lebih dari 1)
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => setSelectedJalurs(jalurStats.map(j => j.jalur))}
                      style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid #bae6fd', background: '#e0f2fe', color: '#0369a1', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Pilih Semua
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedJalurs([])}
                      style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid #fecaca', background: '#fee2e2', color: '#dc2626', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Reset
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '8px' }}>
                  {jalurStats.map(j => {
                    const checked = selectedJalurs.includes(j.jalur);
                    return (
                      <label
                        key={j.jalur}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          padding: '9px 12px',
                          borderRadius: '9px',
                          border: checked ? '2px solid #0284c7' : '1.5px solid #cbd5e1',
                          background: checked ? '#f0f9ff' : '#f8fafc',
                          cursor: 'pointer',
                          userSelect: 'none',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleJalur(j.jalur)}
                            style={{ width: '16px', height: '16px', accentColor: '#0284c7', cursor: 'pointer' }}
                          />
                          <span style={{ fontWeight: 700, fontSize: '0.84rem', color: '#1e293b' }}>{j.jalur}</span>
                        </div>
                        <span style={{ fontSize: '0.76rem', fontWeight: 700, background: '#ffffff', color: '#0369a1', border: '1px solid #bae6fd', padding: '2px 7px', borderRadius: '999px' }}>
                          {onlyUnscheduled ? j.unscheduled : j.total} siswa
                        </span>
                      </label>
                    );
                  })}
                </div>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '10px', fontSize: '0.82rem', color: '#475569', cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={onlyUnscheduled}
                    onChange={e => setOnlyUnscheduled(e.target.checked)}
                    style={{ width: '15px', height: '15px', accentColor: '#059669' }}
                  />
                  Hanya sertakan calon siswa yang <strong>belum memiliki jadwal tes</strong>
                </label>
              </div>

              {/* 2. TANGGAL TES & JUMLAH SESI + @JAM */}
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px 16px', background: '#ffffff' }}>
                <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a', marginBottom: '12px' }}>
                  <span style={{ background: '#0284c7', color: '#fff', borderRadius: '6px', padding: '2px 7px', marginRight: '8px', fontSize: '0.78rem' }}>2</span>
                  Tanggal Jadwal Tes &amp; Pembagian Sesi (@Jam)
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px', marginBottom: '14px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                      Tanggal Pelaksanaan Tes *
                    </label>
                    <input
                      type="date"
                      value={tanggalTes}
                      onChange={e => setTanggalTes(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.88rem', fontWeight: 600, boxSizing: 'border-box' }}
                    />
                    <small style={{ color: '#0369a1', fontSize: '0.76rem', fontWeight: 600 }}>
                      {formatTanggalTesIndo(tanggalTes)}
                    </small>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                      Jumlah Sesi (1 - 10)
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => handleChangeJumlahSesi(jumlahSesi - 1)}
                        style={{ width: '36px', height: '36px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f1f5f9', fontWeight: 800, cursor: 'pointer' }}
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={jumlahSesi}
                        onChange={e => handleChangeJumlahSesi(parseInt(e.target.value, 10))}
                        style={{ width: '70px', textAlign: 'center', padding: '8px', borderRadius: '8px', border: '1.5px solid #0284c7', fontWeight: 800, fontSize: '0.95rem' }}
                      />
                      <button
                        type="button"
                        onClick={() => handleChangeJumlahSesi(jumlahSesi + 1)}
                        style={{ width: '36px', height: '36px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f1f5f9', fontWeight: 800, cursor: 'pointer' }}
                      >
                        +
                      </button>
                      <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                        (~{jumlahSesi > 0 ? Math.ceil(targetApplicants.length / jumlahSesi) : 0} siswa/sesi)
                      </span>
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                      Lokasi Tes (untuk Cetak/Excel)
                    </label>
                    <input
                      type="text"
                      value={lokasiUmum}
                      onChange={e => setLokasiUmum(e.target.value)}
                      placeholder="MTs Almaarif 01 Singosari"
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.86rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                {/* Daftar @Jam per Sesi */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '8px' }}>
                  {sessions.map((s, idx) => (
                    <div
                      key={s.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                      }}
                    >
                      <input
                        type="text"
                        value={s.label}
                        onChange={e =>
                          setSessions(prev =>
                            prev.map((it, i) => (i === idx ? { ...it, label: e.target.value } : it))
                          )
                        }
                        style={{ width: '74px', padding: '5px 7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '0.82rem', background: '#e0f2fe', color: '#0369a1' }}
                      />
                      <input
                        type="text"
                        value={s.jamMulai}
                        onChange={e =>
                          setSessions(prev =>
                            prev.map((it, i) => (i === idx ? { ...it, jamMulai: e.target.value } : it))
                          )
                        }
                        placeholder="07.30"
                        style={{ width: '72px', padding: '5px 7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem', textAlign: 'center', fontWeight: 600 }}
                      />
                      <span style={{ color: '#64748b', fontWeight: 700 }}>–</span>
                      <input
                        type="text"
                        value={s.jamSelesai}
                        onChange={e =>
                          setSessions(prev =>
                            prev.map((it, i) => (i === idx ? { ...it, jamSelesai: e.target.value } : it))
                          )
                        }
                        placeholder="08.30"
                        style={{ width: '72px', padding: '5px 7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem', textAlign: 'center', fontWeight: 600 }}
                      />
                      <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 700 }}>WIB</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3. JUMLAH PENGUJI BESERTA NAMANYA */}
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px 16px', background: '#ffffff' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a' }}>
                    <span style={{ background: '#0284c7', color: '#fff', borderRadius: '6px', padding: '2px 7px', marginRight: '8px', fontSize: '0.78rem' }}>3</span>
                    Jumlah Penguji &amp; Nama Penguji
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>Jumlah Penguji:</span>
                    <button
                      type="button"
                      onClick={() => handleChangeJumlahPenguji(jumlahPenguji - 1)}
                      style={{ width: '32px', height: '32px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#f1f5f9', fontWeight: 800, cursor: 'pointer' }}
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={jumlahPenguji}
                      onChange={e => handleChangeJumlahPenguji(parseInt(e.target.value, 10))}
                      style={{ width: '60px', textAlign: 'center', padding: '6px', borderRadius: '7px', border: '1.5px solid #7c3aed', fontWeight: 800 }}
                    />
                    <button
                      type="button"
                      onClick={() => handleChangeJumlahPenguji(jumlahPenguji + 1)}
                      style={{ width: '32px', height: '32px', borderRadius: '7px', border: '1px solid #cbd5e1', background: '#f1f5f9', fontWeight: 800, cursor: 'pointer' }}
                    >
                      +
                    </button>
                  </div>
                </div>

                <datalist id="spmb-examiner-guru-list">
                  {guruSuggestions.map(g => (
                    <option key={g} value={g} />
                  ))}
                </datalist>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '8px' }}>
                  {examiners.map((ex, idx) => (
                    <div
                      key={ex.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        background: '#faf5ff',
                        border: '1px solid #e9d5ff',
                      }}
                    >
                      <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#7c3aed', minWidth: '22px' }}>#{idx + 1}</span>
                      <input
                        type="text"
                        list="spmb-examiner-guru-list"
                        value={ex.nama}
                        onChange={e =>
                          setExaminers(prev =>
                            prev.map((it, i) => (i === idx ? { ...it, nama: e.target.value } : it))
                          )
                        }
                        placeholder={`Ketik / pilih nama Penguji ${idx + 1}...`}
                        style={{ flex: 1, padding: '6px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.82rem', background: '#ffffff' }}
                      />
                      <input
                        type="text"
                        value={ex.ruang}
                        onChange={e =>
                          setExaminers(prev =>
                            prev.map((it, i) => (i === idx ? { ...it, ruang: e.target.value } : it))
                          )
                        }
                        placeholder="Ruang"
                        style={{ width: '78px', padding: '6px 7px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.78rem', background: '#ffffff', textAlign: 'center', fontWeight: 600 }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* 4. STRATEGI PEMBAGIAN JARAK RUMAH */}
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px 16px', background: '#ffffff' }}>
                <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a', marginBottom: '10px' }}>
                  <span style={{ background: '#0284c7', color: '#fff', borderRadius: '6px', padding: '2px 7px', marginRight: '8px', fontSize: '0.78rem' }}>4</span>
                  Strategi Pembagian Sesi Berdasarkan Jarak Rumah (Acuan: MTs Almaarif 01 Singosari)
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '10px', marginBottom: '12px' }}>
                  {[
                    {
                      id: 'terdekat' as DistanceMode,
                      icon: 'fa-map-marker-alt',
                      title: 'Terdekat → Terjauh (Rekomendasi)',
                      desc: 'Sesi 1 diisi rumah terdekat (Singosari–Malang Utara), sesi berikutnya makin jauh (Malang Raya → Pasuruan → Luar Kota).',
                      accent: '#059669',
                      bg: '#ecfdf5',
                    },
                    {
                      id: 'terjauh' as DistanceMode,
                      icon: 'fa-route',
                      title: 'Terjauh → Terdekat',
                      desc: 'Sesi 1 diisi calon siswa dari luar kota / terjauh terlebih dahulu, sesi terakhir diisi wilayah Singosari–Malang.',
                      accent: '#d97706',
                      bg: '#fffbeb',
                    },
                    {
                      id: 'abjad' as DistanceMode,
                      icon: 'fa-sort-alpha-down',
                      title: 'Urutan Nomor Pendaftaran / Abjad',
                      desc: 'Pembagian merata ke semua sesi & penguji tanpa mengurutkan berdasarkan jarak alamat rumah.',
                      accent: '#475569',
                      bg: '#f8fafc',
                    },
                  ].map(opt => {
                    const active = distanceMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDistanceMode(opt.id)}
                        style={{
                          textAlign: 'left',
                          padding: '11px 13px',
                          borderRadius: '10px',
                          border: active ? `2px solid ${opt.accent}` : '1.5px solid #cbd5e1',
                          background: active ? opt.bg : '#ffffff',
                          cursor: 'pointer',
                          transition: 'all 0.15s',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '0.85rem', color: active ? opt.accent : '#1e293b', marginBottom: '4px' }}>
                          <i className={`fas ${opt.icon}`}></i>
                          <span>{opt.title}</span>
                        </div>
                        <div style={{ fontSize: '0.76rem', color: '#475569', lineHeight: 1.4 }}>{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>

                {/* Deteksi Ringkasan Sebaran Jarak Peserta Terpilih */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', padding: '10px 12px', background: '#f8fafc', borderRadius: '8px', border: '1px dashed #cbd5e1', fontSize: '0.76rem', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, color: '#334155', marginRight: '4px' }}>Deteksi Jarak Otomatis ({targetApplicants.length} siswa):</span>
                  <span style={{ background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: '999px', fontWeight: 700 }}>
                    Singosari (0-5km): {distancePreviewStats.ring1}
                  </span>
                  <span style={{ background: '#e0f2fe', color: '#0369a1', padding: '2px 8px', borderRadius: '999px', fontWeight: 700 }}>
                    Sekitar Singosari (6-12km): {distancePreviewStats.ring2}
                  </span>
                  <span style={{ background: '#eef2ff', color: '#4338ca', padding: '2px 8px', borderRadius: '999px', fontWeight: 700 }}>
                    Malang Raya (13-30km): {distancePreviewStats.ring3}
                  </span>
                  <span style={{ background: '#fef3c7', color: '#b45309', padding: '2px 8px', borderRadius: '999px', fontWeight: 700 }}>
                    Pasuruan/Malang Sel.: {distancePreviewStats.ring4}
                  </span>
                  <span style={{ background: '#ffedd5', color: '#c2410c', padding: '2px 8px', borderRadius: '999px', fontWeight: 700 }}>
                    Luar Malang Raya: {distancePreviewStats.ring5 + distancePreviewStats.ring6}
                  </span>
                  {distancePreviewStats.unknown > 0 && (
                    <span style={{ background: '#e2e8f0', color: '#475569', padding: '2px 8px', borderRadius: '999px', fontWeight: 700 }}>
                      Lainnya: {distancePreviewStats.unknown}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* STEP 2: PRATINJAU HASIL PEMETAAN */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Status Banner Hasil Pemetaan */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  border: previewSource === 'saved' && !hasUnsavedChanges ? '1.5px solid #10b981' : '1.5px solid #f59e0b',
                  background: previewSource === 'saved' && !hasUnsavedChanges ? '#ecfdf5' : '#fffbeb',
                }}
              >
                <div style={{ fontSize: '0.84rem', fontWeight: 700, color: previewSource === 'saved' && !hasUnsavedChanges ? '#065f46' : '#92400e', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <i className={previewSource === 'saved' && !hasUnsavedChanges ? 'fas fa-check-circle' : 'fas fa-info-circle'}></i>
                  <span>
                    {previewSource === 'saved' && !hasUnsavedChanges
                      ? `Data Pemetaan Tersimpan di Database (${mappedList.length} siswa) • Tanggal: ${formatTanggalTesIndo(tanggalTes)}`
                      : `Pratinjau Pemetaan (${mappedList.length} siswa) • Belum disimpan ke database — klik Simpan & Terapkan di bawah`}
                  </span>
                </div>
                {previewSource === 'saved' && savedDateOptions.length > 1 && (
                  <select
                    value={selectedSavedDate}
                    onChange={e => {
                      const nextKey = e.target.value;
                      setSelectedSavedDate(nextKey);
                      handleLoadSavedSchedule(nextKey, 'view');
                    }}
                    style={{
                      padding: '5px 9px',
                      borderRadius: '7px',
                      border: '1px solid #34d399',
                      background: '#ffffff',
                      color: '#065f46',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                    }}
                  >
                    <option value="all">Semua Tanggal ({savedScheduleEntries.length} Siswa)</option>
                    {savedDateOptions.map(opt => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label} ({opt.count} Siswa)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Ringkasan Matriks Kartu Per Sesi */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '10px' }}>
                {sessions.map((s, sIdx) => {
                  const sItems = mappedList.filter(m => m.sesiIndex === sIdx);
                  const knownKms = sItems.filter(m => m.distance.distanceKm < 9000).map(m => m.distance.distanceKm);
                  const avgKm = knownKms.length > 0 ? (knownKms.reduce((a, b) => a + b, 0) / knownKms.length).toFixed(1) : '-';
                  return (
                    <div
                      key={s.id}
                      style={{
                        border: '1.5px solid #bae6fd',
                        borderRadius: '10px',
                        padding: '10px 12px',
                        background: '#f0f9ff',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                        <strong style={{ color: '#0369a1', fontSize: '0.9rem' }}>{s.label}</strong>
                        <span style={{ background: '#0284c7', color: '#fff', fontSize: '0.74rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px' }}>
                          {sItems.length} Siswa
                        </span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#334155', fontWeight: 600 }}>
                        <i className="far fa-clock"></i> {formatJamSesi(s)}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: '#475569', marginTop: '3px' }}>
                        Rata-rata jarak: <strong>~{avgKm} km</strong>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                        {examiners.map((ex, eIdx) => {
                          const cnt = sItems.filter(m => m.examinerIndex === eIdx).length;
                          return (
                            <span
                              key={ex.id}
                              style={{
                                fontSize: '0.7rem',
                                background: '#ffffff',
                                border: '1px solid #cbd5e1',
                                padding: '2px 6px',
                                borderRadius: '6px',
                                color: '#334155',
                                fontWeight: 600,
                              }}
                            >
                              {ex.nama.split(' ')[0]}: <strong>{cnt}</strong>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Filter Bar Pratinjau */}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', background: '#f8fafc', padding: '10px 12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    type="text"
                    value={searchPreview}
                    onChange={e => setSearchPreview(e.target.value)}
                    placeholder="Cari nama / wilayah..."
                    style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.82rem', minWidth: '180px' }}
                  />
                  <select
                    value={filterPreviewSesi}
                    onChange={e => setFilterPreviewSesi(e.target.value)}
                    style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.82rem', background: '#ffffff' }}
                  >
                    <option value="all">Semua Sesi ({mappedList.length})</option>
                    {sessions.map((s, idx) => (
                      <option key={s.id} value={String(idx)}>
                        {s.label} ({formatJamSesi(s)})
                      </option>
                    ))}
                  </select>
                  <select
                    value={filterPreviewExaminer}
                    onChange={e => setFilterPreviewExaminer(e.target.value)}
                    style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.82rem', background: '#ffffff' }}
                  >
                    <option value="all">Semua Penguji</option>
                    {examiners.map((ex, idx) => (
                      <option key={ex.id} value={String(idx)}>
                        {ex.nama} ({ex.ruang})
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={isExportingPdf}
                    onClick={() => handleDownloadPdf()}
                    style={{ padding: '7px 13px', borderRadius: '7px', border: 'none', background: isExportingPdf ? '#94a3b8' : '#e11d48', color: '#fff', fontWeight: 700, fontSize: '0.8rem', cursor: isExportingPdf ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <i className={isExportingPdf ? 'fas fa-spinner fa-spin' : 'fas fa-file-pdf'}></i>{' '}
                    {isExportingPdf ? 'Menyiapkan PDF...' : 'Download PDF Jadwal Sesi'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportExcel()}
                    style={{ padding: '7px 13px', borderRadius: '7px', border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <i className="fas fa-file-excel"></i> Download Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePrintSchedule()}
                    style={{ padding: '7px 13px', borderRadius: '7px', border: 'none', background: '#7c3aed', color: '#fff', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <i className="fas fa-print"></i> Cetak Daftar Hadir Penguji
                  </button>
                </div>
              </div>

              {/* Tabel Hasil Pemetaan (bisa pindah Sesi/Penguji manual sebelum simpan) */}
              <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9', color: '#334155', textAlign: 'left' }}>
                      <th style={{ padding: '8px 10px', width: '40px', textAlign: 'center' }}>No</th>
                      <th style={{ padding: '8px 10px' }}>Calon Siswa</th>
                      <th style={{ padding: '8px 10px' }}>Jalur</th>
                      <th style={{ padding: '8px 10px' }}>Wilayah &amp; Estimasi Jarak</th>
                      <th style={{ padding: '8px 10px', width: '185px' }}>Sesi &amp; Jam</th>
                      <th style={{ padding: '8px 10px', width: '195px' }}>Penguji &amp; Ruang</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPreview.map((item, idx) => (
                      <tr key={String(item.rowNumber)} style={{ borderTop: '1px solid #f1f5f9', background: idx % 2 === 0 ? '#ffffff' : '#fafafa' }}>
                        <td style={{ padding: '7px 10px', textAlign: 'center', color: '#94a3b8', fontWeight: 700 }}>{idx + 1}</td>
                        <td style={{ padding: '7px 10px' }}>
                          <div style={{ fontWeight: 700, color: '#0f172a' }}>{item.namaLengkap}</div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                            {item.nomorPendaftaran} &bull; {item.asalSekolah}
                          </div>
                        </td>
                        <td style={{ padding: '7px 10px', whiteSpace: 'nowrap' }}>
                          <span style={{ background: '#f1f5f9', color: '#334155', padding: '2px 7px', borderRadius: '6px', fontWeight: 700, fontSize: '0.74rem' }}>
                            {item.jalurPendaftaran}
                          </span>
                        </td>
                        <td style={{ padding: '7px 10px' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              background: item.distance.badgeBg,
                              color: item.distance.badgeColor,
                              padding: '2px 8px',
                              borderRadius: '999px',
                              fontWeight: 700,
                              fontSize: '0.73rem',
                            }}
                          >
                            {item.distance.detectedArea}
                            {item.distance.distanceKm < 9000 ? ` (~${item.distance.distanceKm} km)` : ''}
                          </span>
                          <div
                            style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '2px', maxWidth: '230px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                            title={item.alamatLengkap}
                          >
                            {item.alamatLengkap}
                          </div>
                        </td>
                        <td style={{ padding: '7px 10px' }}>
                          <select
                            value={item.sesiIndex}
                            onChange={e => handleManualReassign(item.rowNumber, 'sesiIndex', Number(e.target.value))}
                            style={{ width: '100%', padding: '5px 7px', borderRadius: '6px', border: '1px solid #bae6fd', background: '#f0f9ff', color: '#0369a1', fontWeight: 700, fontSize: '0.76rem' }}
                          >
                            {sessions.map((s, sIdx) => (
                              <option key={s.id} value={sIdx}>
                                {s.label} ({formatJamSesi(s)})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td style={{ padding: '7px 10px' }}>
                          <select
                            value={item.examinerIndex}
                            onChange={e => handleManualReassign(item.rowNumber, 'examinerIndex', Number(e.target.value))}
                            style={{ width: '100%', padding: '5px 7px', borderRadius: '6px', border: '1px solid #e9d5ff', background: '#faf5ff', color: '#6d28d9', fontWeight: 700, fontSize: '0.76rem' }}
                          >
                            {examiners.map((ex, eIdx) => (
                              <option key={ex.id} value={eIdx}>
                                {ex.nama} ({ex.ruang})
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer Modal */}
        <div
          style={{
            padding: '12px 22px',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          {step === 'config' ? (
            <>
              <button
                type="button"
                onClick={onClose}
                style={{ padding: '9px 16px', borderRadius: '9px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#475569', fontWeight: 700, fontSize: '0.86rem', cursor: 'pointer' }}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={targetApplicants.length === 0}
                style={{
                  padding: '10px 22px',
                  borderRadius: '9px',
                  border: 'none',
                  background: targetApplicants.length === 0 ? '#94a3b8' : 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '0.88rem',
                  cursor: targetApplicants.length === 0 ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  boxShadow: '0 4px 12px rgba(2, 132, 199, 0.3)',
                }}
              >
                <i className="fas fa-magic"></i>
                Generate Pemetaan Jadwal ({targetApplicants.length} Siswa)
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStep('config')}
                disabled={isSaving}
                style={{ padding: '9px 16px', borderRadius: '9px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#334155', fontWeight: 700, fontSize: '0.86rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <i className="fas fa-arrow-left"></i> Ubah Pengaturan
              </button>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => handleDownloadPdf()}
                  style={{
                    padding: '9px 15px',
                    borderRadius: '9px',
                    border: 'none',
                    background: isExportingPdf ? '#94a3b8' : '#e11d48',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: isExportingPdf ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <i className={isExportingPdf ? 'fas fa-spinner fa-spin' : 'fas fa-file-pdf'}></i> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleExportExcel()}
                  style={{
                    padding: '9px 15px',
                    borderRadius: '9px',
                    border: 'none',
                    background: '#16a34a',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <i className="fas fa-file-excel"></i> Download Excel
                </button>
                <button
                  type="button"
                  onClick={handleSaveToDatabase}
                  disabled={isSaving}
                  style={{
                    padding: '10px 20px',
                    borderRadius: '9px',
                    border: 'none',
                    background: isSaving
                      ? '#94a3b8'
                      : previewSource === 'saved' && !hasUnsavedChanges
                        ? '#0284c7'
                        : 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.86rem',
                    cursor: isSaving ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 4px 12px rgba(5, 150, 105, 0.25)',
                  }}
                >
                  {isSaving ? (
                    <>
                      <i className="fas fa-spinner fa-spin"></i> Menyimpan...
                    </>
                  ) : previewSource === 'saved' && !hasUnsavedChanges ? (
                    <>
                      <i className="fas fa-sync-alt"></i> Simpan Ulang ({mappedList.length} Siswa)
                    </>
                  ) : (
                    <>
                      <i className="fas fa-save"></i> Simpan &amp; Terapkan ke {mappedList.length} Siswa
                    </>
                  )}
                </button>
                {previewSource === 'saved' && !hasUnsavedChanges && (
                  <button
                    type="button"
                    onClick={onClose}
                    style={{
                      padding: '9px 15px',
                      borderRadius: '9px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#334155',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                    }}
                  >
                    Tutup
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
