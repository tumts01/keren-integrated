'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import Swal from 'sweetalert2';
import * as XLSX from 'xlsx';
import styles from './EcoPoin.module.css';
import InlineLoading from '@/components/InlineLoading';

interface StudentDirectoryItem {
  id: number | string;
  nama: string;
  nisn: string;
  nis: string;
  kelas: string;
  foto: string;
  role: string;
  rfidUid: string;
}

interface CatalogItem {
  id: string;
  nama: string;
  hargaPoin: number;
  icon: string;
  deskripsi?: string;
}

interface EcoPoinConfig {
  poinPerBotol: number;
  katalog: CatalogItem[];
}

interface EcoPoinTx {
  id: number;
  tipe: 'setor' | 'tukar';
  siswaId: string;
  rfidUid?: string;
  nama: string;
  kelas: string;
  foto?: string;
  jumlahBotol: number;
  poin: number;
  items?: Array<{ id: string; nama: string; hargaPoin: number; qty: number }>;
  keterangan: string;
  petugas: string;
  tanggal: string;
  jam: string;
  createdAt: string;
}

type ActiveTab = 'setor' | 'koperasi' | 'dashboard' | 'kelola';

const ICON_OPTIONS = [
  { value: 'fa-pen', label: 'Pulpen' },
  { value: 'fa-book', label: 'Buku Tulis' },
  { value: 'fa-pencil-alt', label: 'Pensil' },
  { value: 'fa-eraser', label: 'Penghapus' },
  { value: 'fa-highlighter', label: 'Tipe-X / Stabilo' },
  { value: 'fa-ruler', label: 'Penggaris' },
  { value: 'fa-folder', label: 'Map / Binder' },
  { value: 'fa-shopping-bag', label: 'Totebag / Lainnya' },
  { value: 'fa-gift', label: 'Hadiah / Voucher' },
];

function cleanCode(val: string): string {
  return String(val || '').trim().replace(/^'+/, '').toUpperCase();
}

function stripLeadingZeros(val: string): string {
  return cleanCode(val).replace(/^0+/, '');
}

function getStudentKey(s: StudentDirectoryItem): string {
  return String(s.nisn || s.nis || s.id).trim();
}

function getInitials(name: string): string {
  const parts = String(name || '?').trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0]?.[0] || '?').toUpperCase();
}

function formatShortDate(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
}

export default function EcoPoinPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('setor');
  const [loading, setLoading] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [currentPetugas, setCurrentPetugas] = useState('Petugas Eco-Poin');

  // Master & Data states
  const [students, setStudents] = useState<StudentDirectoryItem[]>([]);
  const [config, setConfig] = useState<EcoPoinConfig>({
    poinPerBotol: 2,
    katalog: [],
  });
  const [transactions, setTransactions] = useState<EcoPoinTx[]>([]);

  // Tab 1: Pos Setor & Scan RFID
  const [jumlahBotol, setJumlahBotol] = useState<number>(2);
  const [setorRfidInput, setSetorRfidInput] = useState('');
  const [setorManualSearch, setSetorManualSearch] = useState('');
  const [setorProcessing, setSetorProcessing] = useState(false);
  const [lastSetorBanner, setLastSetorBanner] = useState<{
    nama: string;
    kelas: string;
    foto: string;
    jumlahBotol: number;
    poinDidapat: number;
    saldoTerbaru: number;
    jam: string;
    txId: number;
  } | null>(null);
  const [scanErrorMsg, setScanErrorMsg] = useState('');
  const [showBottlePopup, setShowBottlePopup] = useState(false);
  const bottlePopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setorInputRef = useRef<HTMLInputElement | null>(null);

  // Tab 2: Koperasi & Tukar Poin
  const [kopRfidInput, setKopRfidInput] = useState('');
  const [kopManualSearch, setKopManualSearch] = useState('');
  const [selectedKopStudent, setSelectedKopStudent] = useState<StudentDirectoryItem | null>(null);
  const [cartQty, setCartQty] = useState<Record<string, number>>({});
  const [redeemProcessing, setRedeemProcessing] = useState(false);
  const [lastRedeemBanner, setLastRedeemBanner] = useState<{
    nama: string;
    kelas: string;
    itemsText: string;
    totalBiaya: number;
    sisaPoin: number;
    jam: string;
  } | null>(null);
  const kopInputRef = useRef<HTMLInputElement | null>(null);

  // Tab 4: Kelola Data
  const [editPoinPerBotol, setEditPoinPerBotol] = useState<number>(2);
  const [editKatalog, setEditKatalog] = useState<CatalogItem[]>([]);
  const [savingConfig, setSavingConfig] = useState(false);
  const [txSearch, setTxSearch] = useState('');
  const [txFilterTipe, setTxFilterTipe] = useState<'semua' | 'setor' | 'tukar'>('semua');

  // Web Audio API Crisp Beep ("BIP!" untuk adegan scan & konfirmasi)
  const playBeep = useCallback(
    (kind: 'scan_ok' | 'redeem_ok' | 'error') => {
      if (!soundEnabled || typeof window === 'undefined') return;
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;

        const playTone = (freq: number, start: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.2) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(gainVal, start);
          gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(start + duration);
        };

        if (kind === 'scan_ok') {
          playTone(1046.5, now, 0.11, 'sine', 0.24);
          playTone(1567.98, now + 0.11, 0.18, 'sine', 0.26);
        } else if (kind === 'redeem_ok') {
          playTone(659.25, now, 0.1, 'triangle', 0.22);
          playTone(880, now + 0.1, 0.1, 'triangle', 0.22);
          playTone(1318.5, now + 0.2, 0.22, 'triangle', 0.25);
        } else {
          playTone(240, now, 0.16, 'sawtooth', 0.16);
          playTone(180, now + 0.16, 0.2, 'sawtooth', 0.16);
        }

        setTimeout(() => {
          ctx.close().catch(() => {});
        }, 650);
      } catch {}
    },
    [soundEnabled]
  );

  // Load user & initial data
  const fetchEcoData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await fetch('/api/eco-poin', { cache: 'no-store' });
      const json = await res.json();
      if (json.success) {
        setConfig(json.config);
        setEditPoinPerBotol(json.config.poinPerBotol || 2);
        setEditKatalog(json.config.katalog || []);
        setTransactions(json.transactions || []);
      }
    } catch (err) {
      console.error('Failed loading Eco-Poin:', err);
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('keren_user_data');
      if (raw) {
        const u = JSON.parse(raw);
        if (u?.nama) setCurrentPetugas(u.nama);
      }
    } catch {}

    const init = async () => {
      setLoading(true);
      try {
        const [dirRes, ecoRes] = await Promise.all([
          fetch('/api/presensi-gate?directory=full', { cache: 'no-store' }),
          fetch('/api/eco-poin', { cache: 'no-store' }),
        ]);

        const dirJson = await dirRes.json();
        if (dirJson.success && Array.isArray(dirJson.directory)) {
          const onlyStudents = dirJson.directory
            .filter((d: any) => d.role === 'SISWA' && d.nama)
            .sort((a: any, b: any) => String(a.nama).localeCompare(String(b.nama), 'id'));
          setStudents(onlyStudents);
        }

        const ecoJson = await ecoRes.json();
        if (ecoJson.success) {
          setConfig(ecoJson.config);
          setEditPoinPerBotol(ecoJson.config.poinPerBotol || 2);
          setEditKatalog(ecoJson.config.katalog || []);
          setTransactions(ecoJson.transactions || []);
        }
      } catch (err) {
        console.error('Init Eco-Poin error:', err);
      } finally {
        setLoading(false);
      }
    };

    void init();
  }, []);

  // Auto-focus RFID input when switching tabs
  useEffect(() => {
    if (loading) return;
    if (activeTab === 'setor') {
      setTimeout(() => setorInputRef.current?.focus(), 80);
    } else if (activeTab === 'koperasi') {
      setTimeout(() => kopInputRef.current?.focus(), 80);
    }
  }, [activeTab, loading]);

  // Compute student balances, total bottles, and leaderboard
  const studentStatsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        siswaId: string;
        nama: string;
        kelas: string;
        foto: string;
        rfidUid: string;
        saldoPoin: number;
        totalPoinMasuk: number;
        totalPoinTukar: number;
        totalBotol: number;
        txCount: number;
      }
    >();

    for (const tx of transactions) {
      const key = String(tx.siswaId || '').trim();
      if (!key) continue;
      if (!map.has(key)) {
        map.set(key, {
          siswaId: key,
          nama: tx.nama || '-',
          kelas: tx.kelas || '-',
          foto: tx.foto || '',
          rfidUid: tx.rfidUid || '',
          saldoPoin: 0,
          totalPoinMasuk: 0,
          totalPoinTukar: 0,
          totalBotol: 0,
          txCount: 0,
        });
      }
      const entry = map.get(key)!;
      const p = Number(tx.poin || 0);
      entry.saldoPoin += p;
      if (tx.tipe === 'setor' || p > 0) {
        entry.totalPoinMasuk += Math.max(0, p);
        entry.totalBotol += Number(tx.jumlahBotol || 0);
      } else {
        entry.totalPoinTukar += Math.abs(p);
      }
      entry.txCount += 1;
      if (!entry.foto && tx.foto) entry.foto = tx.foto;
    }

    return map;
  }, [transactions]);

  const leaderboard = useMemo(() => {
    return Array.from(studentStatsMap.values()).sort((a, b) => {
      if (b.saldoPoin !== a.saldoPoin) return b.saldoPoin - a.saldoPoin;
      if (b.totalBotol !== a.totalBotol) return b.totalBotol - a.totalBotol;
      return a.nama.localeCompare(b.nama, 'id');
    });
  }, [studentStatsMap]);

  const topStudentId = leaderboard.length > 0 && leaderboard[0].saldoPoin > 0 ? leaderboard[0].siswaId : null;

  // Global KPI stats
  const summaryStats = useMemo(() => {
    const todayWib = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    let totalBotol = 0;
    let botolHariIni = 0;
    let totalPoinMasuk = 0;
    let totalPoinDitukar = 0;
    let totalTukarCount = 0;
    const perDateMap = new Map<string, number>();
    const perKelasMap = new Map<string, number>();

    for (const tx of transactions) {
      if (tx.tipe === 'setor') {
        const b = Number(tx.jumlahBotol || 0);
        totalBotol += b;
        totalPoinMasuk += Math.max(0, Number(tx.poin || 0));
        if (tx.tanggal === todayWib) botolHariIni += b;
        if (tx.tanggal) {
          perDateMap.set(tx.tanggal, (perDateMap.get(tx.tanggal) || 0) + b);
        }
        const kls = (tx.kelas || 'Lainnya').trim();
        perKelasMap.set(kls, (perKelasMap.get(kls) || 0) + b);
      } else if (tx.tipe === 'tukar') {
        totalPoinDitukar += Math.abs(Number(tx.poin || 0));
        totalTukarCount += 1;
      }
    }

    const dailySeries = Array.from(perDateMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-10)
      .map(([tanggal, botol]) => ({ tanggal, label: formatShortDate(tanggal), botol }));

    const kelasSeries = Array.from(perKelasMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([kelas, botol]) => ({ kelas, botol }));

    // Estimasi berat 1 botol PET 600ml ≈ 22 gram = 0.022 kg
    const estimasiKg = (totalBotol * 0.022).toFixed(2);

    return {
      totalBotol,
      botolHariIni,
      totalPoinMasuk,
      totalPoinDitukar,
      totalTukarCount,
      totalPartisipan: studentStatsMap.size,
      estimasiKg,
      dailySeries,
      kelasSeries,
    };
  }, [transactions, studentStatsMap]);

  const rfidMappedCount = useMemo(
    () => students.filter((s) => Boolean(s.rfidUid && s.rfidUid.trim())).length,
    [students]
  );

  // Fast RFID / NISN / NIS lookup
  const findStudentByCode = useCallback(
    (rawCode: string): StudentDirectoryItem | null => {
      const code = cleanCode(rawCode);
      const stripped = stripLeadingZeros(rawCode);
      if (!code) return null;

      return (
        students.find((s) => {
          const r = cleanCode(s.rfidUid);
          const rStrip = stripLeadingZeros(s.rfidUid);
          const nisn = cleanCode(s.nisn);
          const nis = cleanCode(s.nis);
          return (
            (r && (r === code || (stripped && rStrip === stripped))) ||
            (nisn && (nisn === code || (stripped && stripLeadingZeros(nisn) === stripped))) ||
            (nis && nis === code)
          );
        }) || null
      );
    },
    [students]
  );

  // Execute Setor Botol
  const submitSetorForStudent = async (student: StudentDirectoryItem) => {
    if (setorProcessing) return;
    setSetorProcessing(true);
    setScanErrorMsg('');

    try {
      const siswaId = getStudentKey(student);
      const res = await fetch('/api/eco-poin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'setor',
          siswaId,
          rfidUid: student.rfidUid || '',
          nama: student.nama,
          kelas: student.kelas,
          foto: student.foto || '',
          jumlahBotol,
          petugas: currentPetugas,
        }),
      });
      const json = await res.json();

      if (json.success && json.transaction) {
        playBeep('scan_ok');
        setTransactions((prev) => [json.transaction, ...prev]);
        setLastSetorBanner({
          nama: student.nama,
          kelas: student.kelas,
          foto: student.foto || '',
          jumlahBotol,
          poinDidapat: json.poinDidapat,
          saldoTerbaru: json.saldoTerbaru,
          jam: json.transaction.jam || '',
          txId: json.transaction.id,
        });
        setShowBottlePopup(true);
        if (bottlePopupTimerRef.current) clearTimeout(bottlePopupTimerRef.current);
        bottlePopupTimerRef.current = setTimeout(() => {
          setShowBottlePopup(false);
          setTimeout(() => setorInputRef.current?.focus(), 60);
        }, 4800);
      } else {
        playBeep('error');
        setScanErrorMsg(json.error || 'Gagal mencatat setoran botol.');
      }
    } catch (err: any) {
      playBeep('error');
      setScanErrorMsg('Gagal menghubungi server: ' + (err?.message || ''));
    } finally {
      setSetorProcessing(false);
      setSetorRfidInput('');
      setTimeout(() => setorInputRef.current?.focus(), 60);
    }
  };

  const handleSetorRfidSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = setorRfidInput.trim();
    if (!raw) return;

    const matched = findStudentByCode(raw);
    if (!matched) {
      playBeep('error');
      setScanErrorMsg(
        `Kartu RFID "${raw}" belum terdaftar pada siswa. Pastikan kartu sudah di-mapping di Presensi Gerbang atau pilih siswa manual di bawah.`
      );
      setSetorRfidInput('');
      setTimeout(() => setorInputRef.current?.focus(), 60);
      return;
    }

    await submitSetorForStudent(matched);
  };

  // Manual search suggestions (Tab 1 & Tab 2)
  const setorManualMatches = useMemo(() => {
    const q = setorManualSearch.trim().toLowerCase();
    if (q.length < 2) return [];
    return students
      .filter(
        (s) =>
          s.nama.toLowerCase().includes(q) ||
          s.kelas.toLowerCase().includes(q) ||
          s.nisn.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [students, setorManualSearch]);

  const kopManualMatches = useMemo(() => {
    const q = kopManualSearch.trim().toLowerCase();
    if (q.length < 2) return [];
    return students
      .filter(
        (s) =>
          s.nama.toLowerCase().includes(q) ||
          s.kelas.toLowerCase().includes(q) ||
          s.nisn.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [students, kopManualSearch]);

  // Tab 2: Select student via RFID
  const handleKopRfidSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = kopRfidInput.trim();
    if (!raw) return;
    const matched = findStudentByCode(raw);
    if (!matched) {
      playBeep('error');
      Swal.fire({
        icon: 'warning',
        title: 'Kartu Belum Terdaftar',
        text: `Kartu RFID "${raw}" tidak ditemukan di data siswa.`,
        confirmButtonColor: '#059669',
      });
    } else {
      playBeep('scan_ok');
      setSelectedKopStudent(matched);
      setCartQty({});
      setLastRedeemBanner(null);
    }
    setKopRfidInput('');
  };

  const selectedKopStats = useMemo(() => {
    if (!selectedKopStudent) return null;
    const key = getStudentKey(selectedKopStudent);
    const stat = studentStatsMap.get(key);
    const rankIdx = leaderboard.findIndex((x) => x.siswaId === key);
    return {
      siswaId: key,
      saldoPoin: stat?.saldoPoin || 0,
      totalBotol: stat?.totalBotol || 0,
      rank: rankIdx >= 0 ? rankIdx + 1 : null,
      isTop1: topStudentId !== null && topStudentId === key,
    };
  }, [selectedKopStudent, studentStatsMap, leaderboard, topStudentId]);

  const selectedCartItems = useMemo(() => {
    return config.katalog
      .map((item) => ({
        ...item,
        qty: cartQty[item.id] || 0,
      }))
      .filter((item) => item.qty > 0);
  }, [config.katalog, cartQty]);

  const totalCartPoin = useMemo(
    () => selectedCartItems.reduce((sum, it) => sum + it.hargaPoin * it.qty, 0),
    [selectedCartItems]
  );

  const handleConfirmRedeem = async () => {
    if (!selectedKopStudent || !selectedKopStats) return;
    if (selectedCartItems.length === 0) {
      Swal.fire('Pilih Barang', 'Pilih minimal 1 alat tulis yang ingin ditukarkan.', 'info');
      return;
    }
    if (totalCartPoin > selectedKopStats.saldoPoin) {
      playBeep('error');
      Swal.fire(
        'Poin Tidak Cukup',
        `Saldo poin ${selectedKopStudent.nama} (${selectedKopStats.saldoPoin} poin) kurang dari total penukaran (${totalCartPoin} poin).`,
        'warning'
      );
      return;
    }

    setRedeemProcessing(true);
    try {
      const res = await fetch('/api/eco-poin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'tukar',
          siswaId: selectedKopStats.siswaId,
          rfidUid: selectedKopStudent.rfidUid || '',
          nama: selectedKopStudent.nama,
          kelas: selectedKopStudent.kelas,
          foto: selectedKopStudent.foto || '',
          items: selectedCartItems.map((it) => ({
            id: it.id,
            nama: it.nama,
            hargaPoin: it.hargaPoin,
            qty: it.qty,
          })),
          petugas: currentPetugas,
        }),
      });
      const json = await res.json();
      if (json.success && json.transaction) {
        playBeep('redeem_ok');
        setTransactions((prev) => [json.transaction, ...prev]);
        setLastRedeemBanner({
          nama: selectedKopStudent.nama,
          kelas: selectedKopStudent.kelas,
          itemsText: selectedCartItems.map((it) => `${it.qty}x ${it.nama}`).join(', '),
          totalBiaya: json.totalBiayaPoin,
          sisaPoin: json.sisaPoin,
          jam: json.transaction.jam || '',
        });
        setCartQty({});
      } else {
        playBeep('error');
        Swal.fire('Gagal', json.error || 'Gagal memproses penukaran.', 'error');
      }
    } catch (err: any) {
      playBeep('error');
      Swal.fire('Error', 'Gagal menghubungi server: ' + (err?.message || ''), 'error');
    } finally {
      setRedeemProcessing(false);
    }
  };

  // Tab 4: Save config
  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const res = await fetch('/api/eco-poin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_config',
          poinPerBotol: editPoinPerBotol,
          katalog: editKatalog,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setConfig(json.config);
        setEditKatalog(json.config.katalog);
        setEditPoinPerBotol(json.config.poinPerBotol);
        Swal.fire({
          icon: 'success',
          title: 'Pengaturan Tersimpan',
          text: 'Aturan poin per botol & katalog koperasi berhasil diperbarui.',
          timer: 1600,
          showConfirmButton: false,
        });
      } else {
        Swal.fire('Gagal', json.error || 'Gagal menyimpan pengaturan.', 'error');
      }
    } catch {
      Swal.fire('Error', 'Gagal menghubungi server.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDeleteTx = async (tx: EcoPoinTx) => {
    const confirm = await Swal.fire({
      title: 'Hapus Transaksi?',
      text: `Hapus transaksi ${tx.tipe === 'setor' ? 'Setor' : 'Tukar'} atas nama ${tx.nama} (${tx.poin > 0 ? '+' : ''}${tx.poin} poin)?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      confirmButtonText: 'Ya, Hapus',
      cancelButtonText: 'Batal',
    });
    if (!confirm.isConfirmed) return;

    try {
      const res = await fetch(`/api/eco-poin?id=${tx.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        setTransactions((prev) => prev.filter((t) => t.id !== tx.id));
        if (lastSetorBanner?.txId === tx.id) setLastSetorBanner(null);
      } else {
        Swal.fire('Gagal', json.error || 'Gagal menghapus transaksi.', 'error');
      }
    } catch {
      Swal.fire('Error', 'Gagal menghubungi server.', 'error');
    }
  };

  const handleEditTx = async (tx: EcoPoinTx) => {
    const { value: formVal } = await Swal.fire({
      title: `Edit Transaksi — ${tx.nama}`,
      html: `
        <div style="text-align:left; font-size:13px; display:flex; flex-direction:column; gap:10px;">
          ${
            tx.tipe === 'setor'
              ? `<div>
                  <label style="font-weight:700; display:block; margin-bottom:4px;">Jumlah Botol:</label>
                  <input id="eco-edit-botol" type="number" min="1" value="${tx.jumlahBotol}" class="swal2-input" style="margin:0; width:100%; box-sizing:border-box;" />
                </div>`
              : ''
          }
          <div>
            <label style="font-weight:700; display:block; margin-bottom:4px;">Poin (${tx.tipe === 'setor' ? 'positif' : 'negatif untuk tukar'}):</label>
            <input id="eco-edit-poin" type="number" value="${tx.poin}" class="swal2-input" style="margin:0; width:100%; box-sizing:border-box;" />
          </div>
          <div>
            <label style="font-weight:700; display:block; margin-bottom:4px;">Keterangan:</label>
            <input id="eco-edit-ket" type="text" value="${(tx.keterangan || '').replace(/"/g, '&quot;')}" class="swal2-input" style="margin:0; width:100%; box-sizing:border-box;" />
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'Simpan',
      cancelButtonText: 'Batal',
      confirmButtonColor: '#059669',
      preConfirm: () => {
        const botolEl = document.getElementById('eco-edit-botol') as HTMLInputElement | null;
        const poinEl = document.getElementById('eco-edit-poin') as HTMLInputElement | null;
        const ketEl = document.getElementById('eco-edit-ket') as HTMLInputElement | null;
        return {
          jumlahBotol: botolEl ? Number(botolEl.value) : tx.jumlahBotol,
          poin: poinEl ? Number(poinEl.value) : tx.poin,
          keterangan: ketEl ? ketEl.value : tx.keterangan,
        };
      },
    });

    if (!formVal) return;

    try {
      const res = await fetch('/api/eco-poin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'edit_tx',
          id: tx.id,
          ...formVal,
        }),
      });
      const json = await res.json();
      if (json.success && json.transaction) {
        setTransactions((prev) =>
          prev.map((t) => (t.id === tx.id ? json.transaction : t))
        );
        Swal.fire({ icon: 'success', title: 'Diperbarui', timer: 1200, showConfirmButton: false });
      } else {
        Swal.fire('Gagal', json.error || 'Gagal mengedit transaksi.', 'error');
      }
    } catch {
      Swal.fire('Error', 'Gagal menghubungi server.', 'error');
    }
  };

  const handleResetAllTransactions = async () => {
    const confirm = await Swal.fire({
      title: 'Kosongkan Semua Transaksi Eco-Poin?',
      html: 'Seluruh riwayat setoran botol dan penukaran poin akan dihapus (pengaturan katalog tetap aman). Cocok digunakan untuk <b>reset sebelum / sesudah syuting</b>.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      confirmButtonText: 'Ya, Kosongkan Semua',
      cancelButtonText: 'Batal',
    });
    if (!confirm.isConfirmed) return;

    try {
      const res = await fetch('/api/eco-poin?reset=all', { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        setTransactions([]);
        setLastSetorBanner(null);
        setLastRedeemBanner(null);
        setSelectedKopStudent(null);
        Swal.fire({ icon: 'success', title: 'Data Dikosongkan', text: 'Semua saldo siswa kembali ke 0 poin.', timer: 1600, showConfirmButton: false });
      } else {
        Swal.fire('Gagal', json.error || 'Gagal mengosongkan data.', 'error');
      }
    } catch {
      Swal.fire('Error', 'Gagal menghubungi server.', 'error');
    }
  };

  const handleExportExcel = () => {
    if (transactions.length === 0) {
      Swal.fire('Kosong', 'Belum ada transaksi untuk diekspor.', 'info');
      return;
    }

    const txRows = transactions.map((t, idx) => ({
      No: idx + 1,
      Tanggal: t.tanggal,
      Jam: t.jam,
      Tipe: t.tipe === 'setor' ? 'Setor Botol' : 'Tukar Koperasi',
      'Nama Siswa': t.nama,
      Kelas: t.kelas,
      'Jumlah Botol': t.jumlahBotol || 0,
      Poin: t.poin,
      Keterangan: t.keterangan,
      Petugas: t.petugas,
    }));

    const lbRows = leaderboard.map((l, idx) => ({
      Peringkat: idx + 1,
      'Nama Siswa': l.nama,
      Kelas: l.kelas,
      'Total Botol': l.totalBotol,
      'Total Poin Masuk': l.totalPoinMasuk,
      'Poin Ditukar': l.totalPoinTukar,
      'Saldo Poin Saat Ini': l.saldoPoin,
    }));

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.json_to_sheet(txRows);
    ws1['!cols'] = [{ wch: 5 }, { wch: 13 }, { wch: 10 }, { wch: 16 }, { wch: 28 }, { wch: 9 }, { wch: 13 }, { wch: 10 }, { wch: 36 }, { wch: 22 }];
    const ws2 = XLSX.utils.json_to_sheet(lbRows);
    ws2['!cols'] = [{ wch: 10 }, { wch: 28 }, { wch: 9 }, { wch: 13 }, { wch: 16 }, { wch: 14 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws1, 'Riwayat Transaksi');
    XLSX.utils.book_append_sheet(wb, ws2, 'Rekap Saldo Siswa');
    XLSX.writeFile(wb, `Rekap_Eco_Poin_Madrasah_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const filteredTxList = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return transactions.filter((t) => {
      if (txFilterTipe !== 'semua' && t.tipe !== txFilterTipe) return false;
      if (q) {
        return (
          String(t.nama || '').toLowerCase().includes(q) ||
          String(t.kelas || '').toLowerCase().includes(q) ||
          String(t.keterangan || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [transactions, txSearch, txFilterTipe]);

  // Cheapest item price for motivational hint on Pos Setor
  const cheapestItem = useMemo(() => {
    if (config.katalog.length === 0) return null;
    return [...config.katalog].sort((a, b) => a.hargaPoin - b.hargaPoin)[0];
  }, [config.katalog]);

  const maxDailyBotol = Math.max(1, ...summaryStats.dailySeries.map((d) => d.botol));
  const maxKelasBotol = Math.max(1, ...summaryStats.kelasSeries.map((k) => k.botol));

  return (
    <div className={styles.container}>
      {/* Hero Header */}
      <div className={styles.heroHeader}>
        <div className={styles.heroTitleRow}>
          <div className={styles.heroIcon}>
            <i className="fas fa-recycle"></i>
          </div>
          <div>
            <h1 className={styles.heroTitle}>Eco-Poin Madrasah</h1>
            <p className={styles.heroSubtitle}>
              Bank Sampah Digital Berbasis RFID Kartu Pelajar · Botol Jadi Poin · MTs Almaarif 01 Singosari
            </p>
          </div>
        </div>
        <div className={styles.heroRight}>
          <div className={styles.rfidPill} title="Jumlah kartu siswa yang sudah terhubung RFID">
            <span className={styles.liveDot}></span>
            <span>RFID Siap ({rfidMappedCount} Kartu)</span>
          </div>
          <button
            type="button"
            className={styles.soundBtn}
            onClick={() => setSoundEnabled((v) => !v)}
          >
            <i className={`fas ${soundEnabled ? 'fa-volume-up' : 'fa-volume-mute'}`}></i>
            <span>{soundEnabled ? 'Suara BIP! Aktif' : 'Suara Nonaktif'}</span>
          </button>
          <button
            type="button"
            className={styles.soundBtn}
            onClick={() => fetchEcoData(false)}
            title="Segarkan data terbaru"
          >
            <i className="fas fa-sync-alt"></i>
          </button>
        </div>
      </div>

      {/* 4 Main Tabs */}
      <div className={styles.tabsBar}>
        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === 'setor' ? styles.tabBtnActive : ''}`}
          onClick={() => setActiveTab('setor')}
        >
          <i className="fas fa-wifi"></i>
          <span>1. Pos Setor &amp; Scan RFID</span>
        </button>

        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === 'koperasi' ? styles.tabBtnActive : ''}`}
          onClick={() => setActiveTab('koperasi')}
        >
          <i className="fas fa-store"></i>
          <span>2. Koperasi &amp; Tukar Poin</span>
        </button>

        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === 'dashboard' ? styles.tabBtnActive : ''}`}
          onClick={() => setActiveTab('dashboard')}
        >
          <i className="fas fa-chart-line"></i>
          <span>3. Dashboard &amp; Grafik Live</span>
        </button>

        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === 'kelola' ? styles.tabBtnActive : ''}`}
          onClick={() => setActiveTab('kelola')}
        >
          <i className="fas fa-sliders-h"></i>
          <span>4. Kelola Data</span>
        </button>
      </div>

      {loading ? (
        <div className={styles.card}>
          <InlineLoading message="Memuat direktori kartu RFID & data Eco-Poin..." />
        </div>
      ) : (
        <>
          {/* ================= TAB 1: POS SETOR & SCAN RFID ================= */}
          {activeTab === 'setor' && (
            <div className={styles.splitGrid}>
              {/* Left Control Panel */}
              <div className={styles.card}>
                <h2 className={styles.cardTitle}>
                  <i className="fas fa-bottle-water" style={{ color: '#059669' }}></i>
                  Input Setoran Botol Plastik
                </h2>

                {/* Step 1: Jumlah Botol */}
                <div className={styles.bottleBox}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#065f46', textTransform: 'uppercase' }}>
                    Langkah 1 · Jumlah Botol Bersih (1 Botol = {config.poinPerBotol} Poin)
                  </div>
                  <div className={styles.bottleStepper}>
                    <button
                      type="button"
                      className={styles.stepBtn}
                      onClick={() => setJumlahBotol((v) => Math.max(1, v - 1))}
                    >
                      −
                    </button>
                    <div className={styles.bottleNumberWrap}>
                      <div className={styles.bottleNumber}>{jumlahBotol}</div>
                      <div className={styles.bottlePointPreview}>
                        Botol = <b>+{jumlahBotol * config.poinPerBotol} Poin</b>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={styles.stepBtn}
                      onClick={() => setJumlahBotol((v) => Math.min(200, v + 1))}
                    >
                      +
                    </button>
                  </div>
                  <div className={styles.quickPills}>
                    {[1, 2, 3, 5, 10].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`${styles.quickPill} ${jumlahBotol === n ? styles.quickPillActive : ''}`}
                        onClick={() => {
                          setJumlahBotol(n);
                          setorInputRef.current?.focus();
                        }}
                      >
                        {n} Botol (+{n * config.poinPerBotol})
                      </button>
                    ))}
                  </div>
                </div>

                {/* Step 2: Tap RFID */}
                <form onSubmit={handleSetorRfidSubmit} className={styles.rfidScanBox}>
                  <div style={{ fontSize: '1.8rem', color: '#059669', marginBottom: '4px' }}>
                    <i className="fas fa-id-card"></i>
                  </div>
                  <div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#065f46' }}>
                    Langkah 2 · Tempelkan Kartu Pelajar (RFID)
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '2px' }}>
                    Arahkan kursor ke kotak ini lalu tap kartu pada RFID Reader
                  </div>
                  <input
                    ref={setorInputRef}
                    type="text"
                    className={styles.rfidInput}
                    value={setorRfidInput}
                    onChange={(e) => setSetorRfidInput(e.target.value)}
                    placeholder={setorProcessing ? 'Memproses...' : 'Siap Tap Kartu RFID / Ketik NISN + Enter'}
                    disabled={setorProcessing}
                    autoComplete="off"
                  />
                  {scanErrorMsg && (
                    <div
                      style={{
                        marginTop: '10px',
                        padding: '8px 12px',
                        borderRadius: '10px',
                        background: '#fee2e2',
                        color: '#b91c1c',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        textAlign: 'left',
                      }}
                    >
                      <i className="fas fa-exclamation-circle" style={{ marginRight: '6px' }}></i>
                      {scanErrorMsg}
                    </div>
                  )}
                </form>

                {/* Cadangan: Pilih Siswa Manual */}
                <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '14px' }}>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#64748b', marginBottom: '6px' }}>
                    <i className="fas fa-search" style={{ marginRight: '5px' }}></i>
                    Pilih Siswa Manual (Cadangan jika kartu belum terdaftar):
                  </label>
                  <input
                    type="text"
                    value={setorManualSearch}
                    onChange={(e) => setSetorManualSearch(e.target.value)}
                    placeholder="Ketik minimal 2 huruf nama / kelas siswa..."
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '10px',
                      border: '1.5px solid #cbd5e1',
                      fontSize: '0.86rem',
                      boxSizing: 'border-box',
                    }}
                  />
                  {setorManualMatches.length > 0 && (
                    <div
                      style={{
                        marginTop: '8px',
                        border: '1px solid #e2e8f0',
                        borderRadius: '10px',
                        overflow: 'hidden',
                        maxHeight: '220px',
                        overflowY: 'auto',
                      }}
                    >
                      {setorManualMatches.map((st) => {
                        const bal = studentStatsMap.get(getStudentKey(st))?.saldoPoin || 0;
                        return (
                          <button
                            key={`${st.id}-${st.nisn}`}
                            type="button"
                            disabled={setorProcessing}
                            onClick={() => {
                              setSetorManualSearch('');
                              void submitSetorForStudent(st);
                            }}
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '9px 12px',
                              border: 'none',
                              borderBottom: '1px solid #f1f5f9',
                              background: '#ffffff',
                              cursor: 'pointer',
                              textAlign: 'left',
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0f172a' }}>{st.nama}</div>
                              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                                Kelas {st.kelas} · Saldo: <b>{bal} Poin</b>
                              </div>
                            </div>
                            <span
                              style={{
                                background: '#ecfdf5',
                                color: '#047857',
                                padding: '4px 10px',
                                borderRadius: '999px',
                                fontSize: '0.75rem',
                                fontWeight: 800,
                              }}
                            >
                              +{jumlahBotol * config.poinPerBotol} Poin
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Cinematic Display Panel */}
              <div>
                {lastSetorBanner ? (
                  <div key={lastSetorBanner.txId} className={styles.scanResultHero}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                      <span
                        style={{
                          background: 'rgba(255,255,255,0.2)',
                          padding: '4px 12px',
                          borderRadius: '999px',
                          fontSize: '0.78rem',
                          fontWeight: 800,
                          letterSpacing: '0.04em',
                        }}
                      >
                        <i className="fas fa-check-circle" style={{ marginRight: '6px' }}></i>
                        SETORAN BERHASIL DICATAT · {lastSetorBanner.jam} WIB
                      </span>
                      <button
                        type="button"
                        onClick={() => setLastSetorBanner(null)}
                        style={{
                          background: 'rgba(255,255,255,0.16)',
                          border: 'none',
                          color: 'white',
                          borderRadius: '8px',
                          padding: '4px 10px',
                          fontSize: '0.76rem',
                          cursor: 'pointer',
                        }}
                      >
                        Tutup
                      </button>
                    </div>

                    <div className={styles.scanResultTop}>
                      <div className={styles.scanAvatar}>
                        {lastSetorBanner.foto ? (
                          <img
                            src={lastSetorBanner.foto}
                            alt={lastSetorBanner.nama}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          getInitials(lastSetorBanner.nama)
                        )}
                      </div>
                      <div style={{ flex: 1, minWidth: '180px' }}>
                        <div style={{ fontSize: '1.55rem', fontWeight: 900, lineHeight: 1.15 }}>
                          {lastSetorBanner.nama}
                        </div>
                        <div style={{ fontSize: '0.95rem', opacity: 0.92, marginTop: '4px', fontWeight: 600 }}>
                          Kelas {lastSetorBanner.kelas} · Menyetor {lastSetorBanner.jumlahBotol} Botol Plastik
                        </div>
                      </div>
                      <div className={styles.scanPlusBadge}>
                        +{lastSetorBanner.poinDidapat} POIN
                      </div>
                    </div>

                    {/* Bar Close-Up Sesuai Naskah Film */}
                    <div className={styles.scanTickerBar}>
                      <span>{lastSetorBanner.nama.toUpperCase()}</span>
                      <span>—</span>
                      <span style={{ color: '#fde047' }}>+{lastSetorBanner.poinDidapat} POIN</span>
                      <span style={{ opacity: 0.55 }}>|</span>
                      <span style={{ color: '#bbf7d0' }}>TOTAL POIN: {lastSetorBanner.saldoTerbaru}</span>
                    </div>

                    {cheapestItem && (
                      <div style={{ marginTop: '12px', textAlign: 'center', fontSize: '0.86rem', opacity: 0.95 }}>
                        {lastSetorBanner.saldoTerbaru >= cheapestItem.hargaPoin ? (
                          <span>
                            🎉 Poin sudah cukup untuk ditukar <b>{cheapestItem.nama} ({cheapestItem.hargaPoin} Poin)</b> di Koperasi Madrasah!
                          </span>
                        ) : (
                          <span>
                            Kumpulkan <b>{cheapestItem.hargaPoin - lastSetorBanner.saldoTerbaru} poin lagi</b> untuk tukar <b>{cheapestItem.nama}</b> di Koperasi!
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className={styles.idleHero}>
                    <div style={{ fontSize: '3rem', color: '#10b981', marginBottom: '10px' }}>
                      <i className="fas fa-recycle"></i>
                    </div>
                    <h2 style={{ margin: '0 0 6px', fontSize: '1.35rem', fontWeight: 900, color: '#065f46' }}>
                      Pos Eco-Poin Siap Menerima Setoran!
                    </h2>
                    <p style={{ margin: '0 auto 18px', maxWidth: '460px', fontSize: '0.9rem', color: '#047857' }}>
                      Atur jumlah botol di panel kiri, lalu tempelkan <b>Kartu Pelajar RFID</b> siswa. Poin otomatis tercatat dalam hitungan detik.
                    </p>
                    <div style={{ display: 'inline-flex', gap: '14px', flexWrap: 'wrap', justifyContent: 'center' }}>
                      <div style={{ background: '#ffffff', padding: '10px 18px', borderRadius: '12px', border: '1px solid #a7f3d0' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>BOTOL HARI INI</div>
                        <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#059669' }}>{summaryStats.botolHariIni} Botol</div>
                      </div>
                      <div style={{ background: '#ffffff', padding: '10px 18px', borderRadius: '12px', border: '1px solid #a7f3d0' }}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>TOTAL MADRASAH</div>
                        <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#065f46' }}>{summaryStats.totalBotol} Botol</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Live Recent Deposits */}
                <div className={styles.card}>
                  <h3 className={styles.cardTitle}>
                    <i className="fas fa-clock" style={{ color: '#059669' }}></i>
                    Setoran Terbaru Hari Ini &amp; Terakhir
                  </h3>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Waktu</th>
                          <th>Nama Siswa</th>
                          <th>Kelas</th>
                          <th style={{ textAlign: 'center' }}>Botol</th>
                          <th style={{ textAlign: 'center' }}>Poin</th>
                          <th style={{ textAlign: 'center' }}>Saldo</th>
                          <th style={{ textAlign: 'center', width: '50px' }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {transactions.filter((t) => t.tipe === 'setor').slice(0, 7).length === 0 ? (
                          <tr>
                            <td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: '#94a3b8' }}>
                              Belum ada setoran botol tercatat. Tap kartu pelajar RFID untuk memulai!
                            </td>
                          </tr>
                        ) : (
                          transactions
                            .filter((t) => t.tipe === 'setor')
                            .slice(0, 7)
                            .map((tx) => {
                              const curSaldo = studentStatsMap.get(String(tx.siswaId))?.saldoPoin || 0;
                              return (
                                <tr key={tx.id}>
                                  <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem', color: '#64748b' }}>
                                    <div>{formatShortDate(tx.tanggal)}</div>
                                    <div style={{ fontWeight: 700 }}>{tx.jam}</div>
                                  </td>
                                  <td style={{ fontWeight: 700 }}>{tx.nama}</td>
                                  <td>{tx.kelas}</td>
                                  <td style={{ textAlign: 'center', fontWeight: 700 }}>{tx.jumlahBotol}</td>
                                  <td style={{ textAlign: 'center' }}>
                                    <span style={{ background: '#dcfce7', color: '#15803d', padding: '3px 9px', borderRadius: '999px', fontWeight: 800, fontSize: '0.78rem' }}>
                                      +{tx.poin}
                                    </span>
                                  </td>
                                  <td style={{ textAlign: 'center', fontWeight: 800, color: '#065f46' }}>
                                    {curSaldo}
                                  </td>
                                  <td style={{ textAlign: 'center' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteTx(tx)}
                                      style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '4px' }}
                                      title="Batalkan / hapus setoran ini"
                                    >
                                      <i className="fas fa-trash-alt"></i>
                                    </button>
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
            </div>
          )}

          {/* ================= TAB 2: KOPERASI & TUKAR POIN ================= */}
          {activeTab === 'koperasi' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {/* Scan / Search Student Bar */}
              <div className={styles.card}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', alignItems: 'end' }}>
                  <form onSubmit={handleKopRfidSubmit}>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: '#065f46', marginBottom: '6px' }}>
                      <i className="fas fa-id-card" style={{ marginRight: '6px' }}></i>
                      Tap Kartu Pelajar (RFID) untuk Cek Poin Koperasi
                    </label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        ref={kopInputRef}
                        type="text"
                        value={kopRfidInput}
                        onChange={(e) => setKopRfidInput(e.target.value)}
                        placeholder="Tempelkan kartu RFID / ketik NISN + Enter..."
                        style={{
                          flex: 1,
                          padding: '10px 14px',
                          borderRadius: '10px',
                          border: '2px solid #10b981',
                          fontSize: '0.92rem',
                          fontWeight: 700,
                          outline: 'none',
                        }}
                      />
                      <button
                        type="submit"
                        style={{
                          padding: '10px 18px',
                          borderRadius: '10px',
                          border: 'none',
                          background: '#059669',
                          color: 'white',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Cek Poin
                      </button>
                    </div>
                  </form>

                  <div style={{ position: 'relative' }}>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#475569', marginBottom: '6px' }}>
                      <i className="fas fa-search" style={{ marginRight: '6px' }}></i>
                      Atau Cari Nama Siswa Manual
                    </label>
                    <input
                      type="text"
                      value={kopManualSearch}
                      onChange={(e) => setKopManualSearch(e.target.value)}
                      placeholder="Ketik nama siswa..."
                      style={{
                        width: '100%',
                        padding: '10px 14px',
                        borderRadius: '10px',
                        border: '1.5px solid #cbd5e1',
                        fontSize: '0.9rem',
                        boxSizing: 'border-box',
                      }}
                    />
                    {kopManualMatches.length > 0 && (
                      <div
                        style={{
                          position: 'absolute',
                          top: '100%',
                          left: 0,
                          right: 0,
                          zIndex: 30,
                          background: '#ffffff',
                          border: '1.5px solid #cbd5e1',
                          borderRadius: '10px',
                          marginTop: '4px',
                          boxShadow: '0 12px 24px rgba(15, 23, 42, 0.14)',
                          maxHeight: '240px',
                          overflowY: 'auto',
                        }}
                      >
                        {kopManualMatches.map((st) => {
                          const bal = studentStatsMap.get(getStudentKey(st))?.saldoPoin || 0;
                          return (
                            <button
                              key={`${st.id}-${st.nisn}`}
                              type="button"
                              onClick={() => {
                                setSelectedKopStudent(st);
                                setKopManualSearch('');
                                setCartQty({});
                                setLastRedeemBanner(null);
                              }}
                              style={{
                                width: '100%',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '9px 12px',
                                border: 'none',
                                borderBottom: '1px solid #f1f5f9',
                                background: '#ffffff',
                                cursor: 'pointer',
                                textAlign: 'left',
                              }}
                            >
                              <div>
                                <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>{st.nama}</div>
                                <div style={{ fontSize: '0.74rem', color: '#64748b' }}>Kelas {st.kelas}</div>
                              </div>
                              <span style={{ background: '#ecfdf5', color: '#047857', padding: '3px 9px', borderRadius: '999px', fontSize: '0.76rem', fontWeight: 800 }}>
                                {bal} Poin
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Redeem Success Banner (Adegan 5 Close-Up!) */}
              {lastRedeemBanner && (
                <div
                  style={{
                    background: 'linear-gradient(135deg, #065f46 0%, #059669 100%)',
                    color: '#ffffff',
                    borderRadius: '18px',
                    padding: '22px 26px',
                    boxShadow: '0 14px 30px -8px rgba(5, 150, 105, 0.42)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '14px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 800, opacity: 0.9, letterSpacing: '0.04em' }}>
                      ✅ PENUKARAN KOPERASI BERHASIL · {lastRedeemBanner.jam} WIB
                    </div>
                    <div style={{ fontSize: '1.3rem', fontWeight: 900, marginTop: '4px' }}>
                      {lastRedeemBanner.nama} ({lastRedeemBanner.kelas})
                    </div>
                    <div style={{ fontSize: '0.92rem', opacity: 0.95, marginTop: '3px' }}>
                      Item Ditukar: <b>{lastRedeemBanner.itemsText}</b> (−{lastRedeemBanner.totalBiaya} Poin)
                    </div>
                  </div>
                  <div
                    style={{
                      background: '#fef08a',
                      color: '#854d0e',
                      padding: '12px 22px',
                      borderRadius: '14px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '0.72rem', fontWeight: 800 }}>SISA POIN SEKARANG</div>
                    <div style={{ fontSize: '1.75rem', fontWeight: 900, lineHeight: 1.1 }}>
                      {lastRedeemBanner.sisaPoin} POIN
                    </div>
                  </div>
                </div>
              )}

              {selectedKopStudent && selectedKopStats ? (
                <>
                  {/* Student Wallet Banner */}
                  <div
                    style={{
                      background: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)',
                      border: '2px solid #86efac',
                      borderRadius: '18px',
                      padding: '20px 24px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '16px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                      <div
                        style={{
                          width: '64px',
                          height: '64px',
                          borderRadius: '16px',
                          background: '#059669',
                          color: 'white',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1.5rem',
                          fontWeight: 900,
                          overflow: 'hidden',
                          flexShrink: 0,
                        }}
                      >
                        {selectedKopStudent.foto ? (
                          <img src={selectedKopStudent.foto} alt={selectedKopStudent.nama} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          getInitials(selectedKopStudent.nama)
                        )}
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900, color: '#064e3b' }}>
                            {selectedKopStudent.nama}
                          </h3>
                          {selectedKopStats.isTop1 && (
                            <span style={{ background: '#fef08a', color: '#854d0e', padding: '3px 10px', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 800 }}>
                              🏆 Poin Tertinggi Minggu Ini
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.86rem', color: '#047857', marginTop: '3px', fontWeight: 600 }}>
                          Kelas {selectedKopStudent.kelas} · Total Setor: {selectedKopStats.totalBotol} Botol Plastik
                          {selectedKopStats.rank ? ` · Peringkat #${selectedKopStats.rank}` : ''}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#047857', textTransform: 'uppercase' }}>
                          Saldo Poin Tersedia
                        </div>
                        <div style={{ fontSize: '2.1rem', fontWeight: 900, color: '#065f46', lineHeight: 1.05 }}>
                          {selectedKopStats.saldoPoin} <span style={{ fontSize: '1rem' }}>POIN</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Catalog & Checkout Grid */}
                  <div className={styles.splitGrid} style={{ gridTemplateColumns: '1fr 340px' }}>
                    <div className={styles.card}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
                        <h3 className={styles.cardTitle} style={{ margin: 0 }}>
                          <i className="fas fa-shopping-basket" style={{ color: '#059669' }}></i>
                          Pilih Alat Tulis Koperasi untuk Ditukar
                        </h3>
                        <span
                          style={{
                            background: '#ecfdf5',
                            color: '#065f46',
                            border: '1px solid #a7f3d0',
                            padding: '4px 12px',
                            borderRadius: '999px',
                            fontSize: '0.78rem',
                            fontWeight: 800,
                          }}
                        >
                          Sisa Poin Bisa Dipakai: {Math.max(0, selectedKopStats.saldoPoin - totalCartPoin)} Poin
                        </span>
                      </div>
                      <div className={styles.catalogGrid}>
                        {config.katalog.map((item) => {
                          const qty = cartQty[item.id] || 0;
                          const remainingPoin = selectedKopStats.saldoPoin - totalCartPoin;
                          const canAffordOneMore = remainingPoin >= item.hargaPoin;
                          const isUnavailable = qty === 0 && !canAffordOneMore;

                          return (
                            <div
                              key={item.id}
                              className={`${styles.catalogCard} ${qty > 0 ? styles.catalogCardSelected : ''}`}
                              style={
                                isUnavailable
                                  ? { opacity: 0.52, background: '#f8fafc', borderColor: '#e2e8f0' }
                                  : undefined
                              }
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <div
                                  style={{
                                    width: '42px',
                                    height: '42px',
                                    borderRadius: '12px',
                                    background: qty > 0 ? '#059669' : isUnavailable ? '#e2e8f0' : '#ecfdf5',
                                    color: qty > 0 ? '#ffffff' : isUnavailable ? '#94a3b8' : '#059669',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: '1.15rem',
                                  }}
                                >
                                  <i className={`fas ${item.icon || 'fa-gift'}`}></i>
                                </div>
                                <span
                                  style={{
                                    background: isUnavailable ? '#f1f5f9' : '#fef3c7',
                                    color: isUnavailable ? '#64748b' : '#92400e',
                                    padding: '4px 10px',
                                    borderRadius: '999px',
                                    fontSize: '0.8rem',
                                    fontWeight: 800,
                                  }}
                                >
                                  {item.hargaPoin} Poin
                                </span>
                              </div>
                              <div>
                                <div style={{ fontWeight: 800, fontSize: '0.96rem', color: isUnavailable ? '#64748b' : '#0f172a' }}>
                                  {item.nama}
                                </div>
                                {item.deskripsi && (
                                  <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '2px' }}>{item.deskripsi}</div>
                                )}
                                {isUnavailable && (
                                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#dc2626', marginTop: '4px' }}>
                                    <i className="fas fa-lock" style={{ marginRight: '4px' }}></i>
                                    Sisa poin tidak cukup
                                  </div>
                                )}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: '6px' }}>
                                <button
                                  type="button"
                                  disabled={qty === 0}
                                  onClick={() =>
                                    setCartQty((prev) => ({
                                      ...prev,
                                      [item.id]: Math.max(0, (prev[item.id] || 0) - 1),
                                    }))
                                  }
                                  style={{
                                    width: '34px',
                                    height: '34px',
                                    borderRadius: '8px',
                                    border: '1.5px solid #cbd5e1',
                                    background: '#ffffff',
                                    fontWeight: 800,
                                    cursor: qty === 0 ? 'not-allowed' : 'pointer',
                                    opacity: qty === 0 ? 0.45 : 1,
                                  }}
                                >
                                  −
                                </button>
                                <span style={{ fontWeight: 900, fontSize: '1.05rem', color: isUnavailable ? '#94a3b8' : '#065f46' }}>{qty}</span>
                                <button
                                  type="button"
                                  disabled={!canAffordOneMore}
                                  title={canAffordOneMore ? `Tambah ${item.nama}` : `Sisa poin (${remainingPoin}) tidak mencukupi`}
                                  onClick={() => {
                                    if (!canAffordOneMore) return;
                                    setCartQty((prev) => ({
                                      ...prev,
                                      [item.id]: (prev[item.id] || 0) + 1,
                                    }));
                                  }}
                                  style={{
                                    width: '34px',
                                    height: '34px',
                                    borderRadius: '8px',
                                    border: 'none',
                                    background: canAffordOneMore ? '#059669' : '#cbd5e1',
                                    color: canAffordOneMore ? '#ffffff' : '#64748b',
                                    fontWeight: 800,
                                    cursor: canAffordOneMore ? 'pointer' : 'not-allowed',
                                  }}
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Checkout Summary */}
                    <div className={styles.card}>
                      <h3 className={styles.cardTitle}>
                        <i className="fas fa-receipt" style={{ color: '#059669' }}></i>
                        Ringkasan Penukaran
                      </h3>
                      {selectedCartItems.length === 0 ? (
                        <div style={{ padding: '20px 10px', textAlign: 'center', color: '#94a3b8', fontSize: '0.86rem' }}>
                          Klik tombol <b>+</b> pada alat tulis di sebelah kiri untuk menambahkan ke keranjang penukaran.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' }}>
                          {selectedCartItems.map((it) => (
                            <div
                              key={it.id}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                fontSize: '0.86rem',
                                paddingBottom: '8px',
                                borderBottom: '1px dashed #e2e8f0',
                              }}
                            >
                              <span>
                                <b>{it.qty}×</b> {it.nama}
                              </span>
                              <span style={{ fontWeight: 800, color: '#047857' }}>
                                {it.hargaPoin * it.qty} Poin
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div style={{ background: '#f8fafc', borderRadius: '12px', padding: '12px 14px', marginBottom: '14px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', color: '#475569', marginBottom: '6px' }}>
                          <span>Saldo Saat Ini</span>
                          <b>{selectedKopStats.saldoPoin} Poin</b>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', color: '#0f172a', marginBottom: '6px' }}>
                          <span>Total Penukaran</span>
                          <b style={{ color: '#d97706' }}>−{totalCartPoin} Poin</b>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: '0.96rem',
                            fontWeight: 900,
                            paddingTop: '8px',
                            borderTop: '1px solid #cbd5e1',
                            color: selectedKopStats.saldoPoin - totalCartPoin < 0 ? '#dc2626' : '#065f46',
                          }}
                        >
                          <span>Sisa Poin</span>
                          <span>{selectedKopStats.saldoPoin - totalCartPoin} Poin</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={
                          redeemProcessing ||
                          selectedCartItems.length === 0 ||
                          totalCartPoin > selectedKopStats.saldoPoin
                        }
                        onClick={handleConfirmRedeem}
                        style={{
                          width: '100%',
                          padding: '13px',
                          borderRadius: '12px',
                          border: 'none',
                          background:
                            redeemProcessing ||
                            selectedCartItems.length === 0 ||
                            totalCartPoin > selectedKopStats.saldoPoin
                              ? '#cbd5e1'
                              : 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                          color: '#ffffff',
                          fontWeight: 800,
                          fontSize: '0.95rem',
                          cursor:
                            redeemProcessing ||
                            selectedCartItems.length === 0 ||
                            totalCartPoin > selectedKopStats.saldoPoin
                              ? 'not-allowed'
                              : 'pointer',
                        }}
                      >
                        {redeemProcessing ? (
                          <>
                            <i className="fas fa-spinner fa-spin" style={{ marginRight: '8px' }}></i>
                            Memproses...
                          </>
                        ) : (
                          <>
                            <i className="fas fa-check-circle" style={{ marginRight: '8px' }}></i>
                            Konfirmasi Penukaran
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className={styles.card} style={{ textAlign: 'center', padding: '42px 24px', color: '#64748b' }}>
                  <i className="fas fa-store" style={{ fontSize: '2.8rem', color: '#10b981', marginBottom: '12px' }}></i>
                  <h3 style={{ margin: '0 0 6px', color: '#0f172a' }}>Koperasi Penukaran Eco-Poin</h3>
                  <p style={{ margin: 0, fontSize: '0.9rem' }}>
                    Tempelkan kartu pelajar RFID siswa atau cari nama siswa di atas untuk mengecek saldo poin dan melayani penukaran alat tulis.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 3: DASHBOARD & GRAFIK LIVE ================= */}
          {activeTab === 'dashboard' && (
            <div>
              {/* 4 KPI Cards */}
              <div className={styles.kpiGrid}>
                <div className={styles.kpiCard}>
                  <div className={styles.kpiIcon} style={{ background: '#dcfce7', color: '#15803d' }}>
                    <i className="fas fa-recycle"></i>
                  </div>
                  <div>
                    <div className={styles.kpiValue}>{summaryStats.totalBotol}</div>
                    <div className={styles.kpiLabel}>Total Botol Terkumpul (~{summaryStats.estimasiKg} kg)</div>
                  </div>
                </div>

                <div className={styles.kpiCard}>
                  <div className={styles.kpiIcon} style={{ background: '#fef3c7', color: '#d97706' }}>
                    <i className="fas fa-star"></i>
                  </div>
                  <div>
                    <div className={styles.kpiValue}>{summaryStats.totalPoinMasuk}</div>
                    <div className={styles.kpiLabel}>Total Eco-Poin Diterbitkan</div>
                  </div>
                </div>

                <div className={styles.kpiCard}>
                  <div className={styles.kpiIcon} style={{ background: '#e0f2fe', color: '#0284c7' }}>
                    <i className="fas fa-store"></i>
                  </div>
                  <div>
                    <div className={styles.kpiValue}>{summaryStats.totalPoinDitukar}</div>
                    <div className={styles.kpiLabel}>Poin Ditukar ({summaryStats.totalTukarCount} Transaksi)</div>
                  </div>
                </div>

                <div className={styles.kpiCard}>
                  <div className={styles.kpiIcon} style={{ background: '#ede9fe', color: '#7c3aed' }}>
                    <i className="fas fa-users"></i>
                  </div>
                  <div>
                    <div className={styles.kpiValue}>{summaryStats.totalPartisipan}</div>
                    <div className={styles.kpiLabel}>Siswa Aktif Berpartisipasi</div>
                  </div>
                </div>
              </div>

              {/* Charts Row */}
              <div className={styles.chartsGrid}>
                {/* Daily Growth Bar Chart */}
                <div className={styles.card}>
                  <h3 className={styles.cardTitle}>
                    <i className="fas fa-chart-bar" style={{ color: '#059669' }}></i>
                    Grafik Pertumbuhan Botol Plastik per Hari
                  </h3>
                  {summaryStats.dailySeries.length === 0 ? (
                    <div style={{ padding: '48px 16px', textAlign: 'center', color: '#94a3b8' }}>
                      Belum ada data setoran botol untuk ditampilkan pada grafik.
                    </div>
                  ) : (
                    <div className={styles.barChartArea}>
                      {summaryStats.dailySeries.map((d) => {
                        const pct = Math.max(10, Math.round((d.botol / maxDailyBotol) * 100));
                        return (
                          <div key={d.tanggal} className={styles.barCol}>
                            <div className={styles.barVal}>{d.botol}</div>
                            <div className={styles.barFill} style={{ height: `${pct}%` }} title={`${d.tanggal}: ${d.botol} botol`} />
                            <div className={styles.barLabel}>{d.label}</div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Top Classes */}
                <div className={styles.card}>
                  <h3 className={styles.cardTitle}>
                    <i className="fas fa-school" style={{ color: '#0284c7' }}></i>
                    Kelas Paling Aktif Mengumpulkan Botol
                  </h3>
                  {summaryStats.kelasSeries.length === 0 ? (
                    <div style={{ padding: '48px 16px', textAlign: 'center', color: '#94a3b8' }}>
                      Belum ada data per kelas.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {summaryStats.kelasSeries.map((k) => {
                        const pct = Math.round((k.botol / maxKelasBotol) * 100);
                        return (
                          <div key={k.kelas}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 700, marginBottom: '4px' }}>
                              <span>Kelas {k.kelas}</span>
                              <span style={{ color: '#059669' }}>{k.botol} Botol</span>
                            </div>
                            <div style={{ height: '10px', background: '#f1f5f9', borderRadius: '999px', overflow: 'hidden' }}>
                              <div
                                style={{
                                  width: `${pct}%`,
                                  height: '100%',
                                  background: 'linear-gradient(90deg, #10b981, #047857)',
                                  borderRadius: '999px',
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Leaderboard */}
              <div className={styles.card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
                  <h3 className={styles.cardTitle} style={{ margin: 0 }}>
                    <i className="fas fa-trophy" style={{ color: '#eab308' }}></i>
                    Papan Peringkat Eco-Poin Siswa
                  </h3>
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    style={{
                      padding: '8px 14px',
                      borderRadius: '9px',
                      border: 'none',
                      background: '#15803d',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <i className="fas fa-file-excel"></i> Export Excel
                  </button>
                </div>

                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th style={{ width: '60px', textAlign: 'center' }}>Rank</th>
                        <th>Nama Siswa</th>
                        <th>Kelas</th>
                        <th style={{ textAlign: 'center' }}>Total Botol</th>
                        <th style={{ textAlign: 'center' }}>Total Poin Masuk</th>
                        <th style={{ textAlign: 'center' }}>Poin Ditukar</th>
                        <th style={{ textAlign: 'center' }}>Saldo Poin</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leaderboard.length === 0 ? (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: '#94a3b8' }}>
                            Belum ada data peringkat. Mulai scan kartu RFID di Tab Pos Setor!
                          </td>
                        </tr>
                      ) : (
                        leaderboard.slice(0, 20).map((row, idx) => (
                          <tr key={row.siswaId}>
                            <td style={{ textAlign: 'center', fontWeight: 900, fontSize: '0.95rem' }}>
                              {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                            </td>
                            <td style={{ fontWeight: 700 }}>{row.nama}</td>
                            <td>{row.kelas}</td>
                            <td style={{ textAlign: 'center', fontWeight: 700 }}>{row.totalBotol} Botol</td>
                            <td style={{ textAlign: 'center', color: '#059669', fontWeight: 700 }}>+{row.totalPoinMasuk}</td>
                            <td style={{ textAlign: 'center', color: '#d97706', fontWeight: 700 }}>
                              {row.totalPoinTukar > 0 ? `−${row.totalPoinTukar}` : '0'}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span
                                style={{
                                  background: '#dcfce7',
                                  color: '#065f46',
                                  padding: '4px 12px',
                                  borderRadius: '999px',
                                  fontWeight: 900,
                                }}
                              >
                                {row.saldoPoin} Poin
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB 4: KELOLA DATA ================= */}
          {activeTab === 'kelola' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Pengaturan Poin & Katalog Koperasi */}
              <div className={styles.card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
                  <h3 className={styles.cardTitle} style={{ margin: 0 }}>
                    <i className="fas fa-cog" style={{ color: '#059669' }}></i>
                    Pengaturan Poin Botol &amp; Katalog Koperasi
                  </h3>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <Link
                      href="/presensi-gate"
                      style={{
                        padding: '8px 14px',
                        borderRadius: '9px',
                        border: '1.5px solid #cbd5e1',
                        background: '#f8fafc',
                        color: '#334155',
                        fontWeight: 700,
                        fontSize: '0.82rem',
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <i className="fas fa-id-card"></i> Kelola Mapping Kartu RFID
                    </Link>
                    <button
                      type="button"
                      disabled={savingConfig}
                      onClick={handleSaveConfig}
                      style={{
                        padding: '8px 18px',
                        borderRadius: '9px',
                        border: 'none',
                        background: '#059669',
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: '0.84rem',
                        cursor: savingConfig ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan'}
                    </button>
                  </div>
                </div>

                {/* Poin per Botol */}
                <div style={{ marginBottom: '18px', padding: '14px', background: '#f0fdf4', borderRadius: '12px', border: '1px solid #a7f3d0', display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                  <label style={{ fontWeight: 800, fontSize: '0.88rem', color: '#065f46' }}>
                    Nilai Poin per 1 Botol Plastik:
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={editPoinPerBotol}
                    onChange={(e) => setEditPoinPerBotol(Math.max(1, Number(e.target.value) || 1))}
                    style={{
                      width: '90px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: '1.5px solid #10b981',
                      fontWeight: 800,
                      fontSize: '0.95rem',
                    }}
                  />
                  <span style={{ fontSize: '0.82rem', color: '#047857' }}>
                    (Contoh: 2 botol = +{2 * editPoinPerBotol} poin)
                  </span>
                </div>

                {/* Katalog Editor */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#1e293b' }}>
                    Daftar Barang Tukar Poin di Koperasi ({editKatalog.length} Item)
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditKatalog((prev) => [
                        ...prev,
                        { id: `item_${Date.now()}`, nama: '', hargaPoin: 10, icon: 'fa-gift', deskripsi: '' },
                      ])
                    }
                    style={{
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: '1.5px solid #10b981',
                      background: '#ecfdf5',
                      color: '#047857',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                    }}
                  >
                    + Tambah Item Koperasi
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {editKatalog.map((item, idx) => (
                    <div
                      key={item.id}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1.3fr 110px 140px 1.4fr 42px',
                        gap: '8px',
                        alignItems: 'center',
                        background: '#f8fafc',
                        padding: '10px',
                        borderRadius: '10px',
                        border: '1px solid #e2e8f0',
                      }}
                    >
                      <input
                        type="text"
                        value={item.nama}
                        placeholder="Nama alat tulis..."
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditKatalog((prev) => prev.map((x, i) => (i === idx ? { ...x, nama: val } : x)));
                        }}
                        style={{ padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.84rem', fontWeight: 600 }}
                      />
                      <input
                        type="number"
                        min={1}
                        value={item.hargaPoin}
                        title="Harga Poin"
                        onChange={(e) => {
                          const val = Math.max(1, Number(e.target.value) || 1);
                          setEditKatalog((prev) => prev.map((x, i) => (i === idx ? { ...x, hargaPoin: val } : x)));
                        }}
                        style={{ padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.84rem', fontWeight: 700 }}
                      />
                      <select
                        value={item.icon}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditKatalog((prev) => prev.map((x, i) => (i === idx ? { ...x, icon: val } : x)));
                        }}
                        style={{ padding: '7px 8px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.82rem', background: 'white' }}
                      >
                        {ICON_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={item.deskripsi || ''}
                        placeholder="Deskripsi singkat (opsional)..."
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditKatalog((prev) => prev.map((x, i) => (i === idx ? { ...x, deskripsi: val } : x)));
                        }}
                        style={{ padding: '7px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
                      />
                      <button
                        type="button"
                        onClick={() => setEditKatalog((prev) => prev.filter((_, i) => i !== idx))}
                        style={{
                          padding: '7px',
                          borderRadius: '7px',
                          border: 'none',
                          background: '#fee2e2',
                          color: '#dc2626',
                          cursor: 'pointer',
                        }}
                        title="Hapus item"
                      >
                        <i className="fas fa-trash"></i>
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Riwayat Transaksi Lengkap */}
              <div className={styles.card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
                  <h3 className={styles.cardTitle} style={{ margin: 0 }}>
                    <i className="fas fa-history" style={{ color: '#059669' }}></i>
                    Kelola Riwayat Transaksi ({filteredTxList.length})
                  </h3>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      type="text"
                      value={txSearch}
                      onChange={(e) => setTxSearch(e.target.value)}
                      placeholder="Cari nama / kelas / ket..."
                      style={{ padding: '7px 12px', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.84rem' }}
                    />
                    <select
                      value={txFilterTipe}
                      onChange={(e) => setTxFilterTipe(e.target.value as any)}
                      style={{ padding: '7px 10px', borderRadius: '8px', border: '1.5px solid #cbd5e1', fontSize: '0.84rem', background: 'white' }}
                    >
                      <option value="semua">Semua Transaksi</option>
                      <option value="setor">Hanya Setor Botol</option>
                      <option value="tukar">Hanya Tukar Koperasi</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleExportExcel}
                      style={{ padding: '7px 14px', borderRadius: '8px', border: 'none', background: '#15803d', color: 'white', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}
                    >
                      <i className="fas fa-file-excel" style={{ marginRight: '5px' }}></i> Export Excel
                    </button>
                    <button
                      type="button"
                      onClick={handleResetAllTransactions}
                      style={{ padding: '7px 14px', borderRadius: '8px', border: 'none', background: '#dc2626', color: 'white', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}
                    >
                      <i className="fas fa-trash-restore" style={{ marginRight: '5px' }}></i> Reset Semua Transaksi
                    </button>
                  </div>
                </div>

                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Tanggal &amp; Jam</th>
                        <th>Tipe</th>
                        <th>Siswa</th>
                        <th>Kelas</th>
                        <th style={{ textAlign: 'center' }}>Botol</th>
                        <th style={{ textAlign: 'center' }}>Poin</th>
                        <th>Keterangan</th>
                        <th style={{ textAlign: 'center', width: '90px' }}>Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTxList.length === 0 ? (
                        <tr>
                          <td colSpan={8} style={{ textAlign: 'center', padding: '28px', color: '#94a3b8' }}>
                            Tidak ada transaksi yang cocok.
                          </td>
                        </tr>
                      ) : (
                        filteredTxList.map((tx) => (
                          <tr key={tx.id}>
                            <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem', color: '#64748b' }}>
                              {tx.tanggal} · <b>{tx.jam}</b>
                            </td>
                            <td>
                              <span
                                style={{
                                  padding: '3px 9px',
                                  borderRadius: '999px',
                                  fontSize: '0.74rem',
                                  fontWeight: 800,
                                  background: tx.tipe === 'setor' ? '#dcfce7' : '#fef3c7',
                                  color: tx.tipe === 'setor' ? '#15803d' : '#b45309',
                                }}
                              >
                                {tx.tipe === 'setor' ? 'Setor' : 'Tukar'}
                              </span>
                            </td>
                            <td style={{ fontWeight: 700 }}>{tx.nama}</td>
                            <td>{tx.kelas}</td>
                            <td style={{ textAlign: 'center' }}>{tx.jumlahBotol || '-'}</td>
                            <td style={{ textAlign: 'center', fontWeight: 800, color: tx.poin >= 0 ? '#15803d' : '#d97706' }}>
                              {tx.poin > 0 ? `+${tx.poin}` : tx.poin}
                            </td>
                            <td style={{ fontSize: '0.82rem', color: '#475569' }}>{tx.keterangan}</td>
                            <td style={{ textAlign: 'center' }}>
                              <div style={{ display: 'inline-flex', gap: '8px' }}>
                                <button
                                  type="button"
                                  onClick={() => handleEditTx(tx)}
                                  style={{ background: 'none', border: 'none', color: '#059669', cursor: 'pointer' }}
                                  title="Edit"
                                >
                                  <i className="fas fa-edit"></i>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTx(tx)}
                                  style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }}
                                  title="Hapus"
                                >
                                  <i className="fas fa-trash"></i>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
      {/* Auto-focus cleanup for bottle popup timer */}
      {showBottlePopup && lastSetorBanner && (
        <div
          className={styles.bottlePopupOverlay}
          onClick={() => {
            setShowBottlePopup(false);
            if (bottlePopupTimerRef.current) clearTimeout(bottlePopupTimerRef.current);
            setTimeout(() => setorInputRef.current?.focus(), 60);
          }}
        >
          <div
            key={lastSetorBanner.txId}
            className={styles.bottlePopupCard}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Animasi Botol Plastik Lucu (Kawaii Eco-Bottle SVG) */}
            <div className={styles.bottleStage}>
              <div className={styles.bottleGlowRing} />
              <span className={`${styles.sparkle} ${styles.sparkle1}`}>✨</span>
              <span className={`${styles.sparkle} ${styles.sparkle2}`}>🌟</span>
              <span className={`${styles.sparkle} ${styles.sparkle3}`}>🍃</span>
              <span className={`${styles.sparkle} ${styles.sparkle4}`}>✨</span>

              <div className={styles.floatingPlusBadge}>
                +{lastSetorBanner.poinDidapat} POIN!
              </div>

              <svg
                className={styles.cuteBottleSvg}
                viewBox="0 0 120 150"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-label="Animasi Botol Eco-Poin"
              >
                {/* Tutup Botol */}
                <rect x="44" y="8" width="32" height="14" rx="5" fill="#047857" stroke="#064e3b" strokeWidth="3" />
                <line x1="51" y1="10" x2="51" y2="20" stroke="#34d399" strokeWidth="2" strokeLinecap="round" />
                <line x1="60" y1="10" x2="60" y2="20" stroke="#34d399" strokeWidth="2" strokeLinecap="round" />
                <line x1="69" y1="10" x2="69" y2="20" stroke="#34d399" strokeWidth="2" strokeLinecap="round" />

                {/* Leher Botol */}
                <rect x="47" y="22" width="26" height="9" rx="3" fill="#a7f3d0" stroke="#065f46" strokeWidth="2.5" />

                {/* Badan Botol */}
                <path
                  d="M46 31 C33 35 26 48 26 62 L26 122 C26 133 34 140 45 140 L75 140 C86 140 94 133 94 122 L94 62 C94 48 87 35 74 31 Z"
                  fill="#d1fae5"
                  stroke="#059669"
                  strokeWidth="3.5"
                />

                {/* Kilau Kaca / Plastik */}
                <path
                  d="M36 56 C35 75 35 98 37 118"
                  stroke="#ffffff"
                  strokeWidth="5"
                  strokeLinecap="round"
                  opacity="0.8"
                />

                {/* Label Hijau Eco di Tengah Botol */}
                <rect x="28" y="64" width="64" height="48" rx="8" fill="#10b981" stroke="#047857" strokeWidth="2.5" />

                {/* Wajah Lucu (Mata Berbinar, Pipi Merona, Senyum Lebar) */}
                <circle cx="47" cy="83" r="4.5" fill="#064e3b" />
                <circle cx="45.5" cy="81.3" r="1.6" fill="#ffffff" />
                <circle cx="73" cy="83" r="4.5" fill="#064e3b" />
                <circle cx="71.5" cy="81.3" r="1.6" fill="#ffffff" />

                {/* Pipi Merona */}
                <ellipse cx="39" cy="91" rx="4.5" ry="2.6" fill="#fda4af" opacity="0.85" />
                <ellipse cx="81" cy="91" rx="4.5" ry="2.6" fill="#fda4af" opacity="0.85" />

                {/* Senyum Bahagia */}
                <path
                  d="M52 92 Q60 101 68 92"
                  stroke="#064e3b"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  fill="none"
                />

                {/* Tangan Lucu Melambai */}
                <path d="M26 84 Q12 72 15 58" stroke="#059669" strokeWidth="4" strokeLinecap="round" fill="none" />
                <circle cx="15" cy="56" r="4" fill="#34d399" stroke="#059669" strokeWidth="2" />
                <path d="M94 84 Q108 72 105 58" stroke="#059669" strokeWidth="4" strokeLinecap="round" fill="none" />
                <circle cx="105" cy="56" r="4" fill="#34d399" stroke="#059669" strokeWidth="2" />

                {/* Daun Eco Kecil di Tutup */}
                <path d="M72 10 Q85 2 88 12 Q78 18 72 10 Z" fill="#22c55e" stroke="#15803d" strokeWidth="2" />
              </svg>
            </div>

            <div className={styles.popupBottleCountPill}>
              <i className="fas fa-recycle"></i>
              <span>Yeay! +{lastSetorBanner.jumlahBotol} Botol Plastik Berhasil Disetor</span>
            </div>

            <h2 className={styles.popupStudentName}>{lastSetorBanner.nama}</h2>
            <div className={styles.popupStudentKelas}>Kelas {lastSetorBanner.kelas}</div>

            <div className={styles.popupTotalBox}>
              <div className={styles.popupTotalLabel}>Total Poin Eco-Poin Sekarang</div>
              <div className={styles.popupTotalNumber}>{lastSetorBanner.saldoTerbaru} POIN</div>
              <div style={{ fontSize: '0.82rem', marginTop: '4px', opacity: 0.92, fontWeight: 700 }}>
                {lastSetorBanner.nama.toUpperCase()} — +{lastSetorBanner.poinDidapat} POIN &nbsp;|&nbsp; TOTAL POIN: {lastSetorBanner.saldoTerbaru}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowBottlePopup(false);
                if (bottlePopupTimerRef.current) clearTimeout(bottlePopupTimerRef.current);
                setTimeout(() => setorInputRef.current?.focus(), 60);
              }}
              style={{
                padding: '9px 26px',
                borderRadius: '999px',
                border: 'none',
                background: '#059669',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: '0.88rem',
                cursor: 'pointer',
              }}
            >
              OK, Lanjut Scan Berikutnya
            </button>

            <div className={styles.popupProgressTrack}>
              <div className={styles.popupProgressFill} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
