'use client';

function normalizeCleanName(name: string): string {
  if (!name) return '';
  return name
    .toLowerCase()
    .replace(/^(h\.|hj\.|drs\.|dra\.|dr\.|kh\.)\s+/gi, '')
    .split(',')[0]
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Swal from 'sweetalert2';
import * as XLSX from 'xlsx';
import styles from './presensi.module.css';
import InlineLoading from '@/components/InlineLoading';
import {
  ALL_JAMS,
  GRADE_KEYS,
  GradeKey,
  JamPerTingkat,
  computeUnionJams,
  createDefaultJamPerTingkat,
  expandDateRange,
  extractGradeFromKelas,
  formatClosedJamsText,
  getClosedGrades,
  getEffectiveJamsForKelas,
  getRestrictedGrades,
  hasPerGradeJamDifference,
  normalizeJamPerTingkat
} from '@/lib/jam-config';

const MultiSelectDropdown = ({ options, selected, onChange, placeholder, className }: { options: string[], selected: string[], onChange: (s: string[]) => void, placeholder: string, className?: string }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [wrapperRef]);
  
  const toggle = (opt: string) => {
    if (selected.includes(opt)) {
      onChange(selected.filter(x => x !== opt));
    } else {
      onChange([...selected, opt]);
    }
  };

  const filteredOptions = options.filter(opt => opt.toLowerCase().includes(searchQuery.toLowerCase()));

  return (
    <div ref={wrapperRef} style={{ position: 'relative', width: '100%' }}>
      <div 
        className={className} 
        style={{ minHeight: '38px', cursor: 'pointer', display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}
        onClick={() => setIsOpen(!isOpen)}
      >
        {selected.length === 0 ? <span style={{ color: '#9ca3af' }}>{placeholder}</span> : 
          selected.map(s => (
            <span key={s} style={{ background: '#e0e7ff', color: '#3730a3', padding: '2px 8px', borderRadius: 4, fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center' }}>
              {s}
              <button 
                onClick={(e) => { e.stopPropagation(); toggle(s); }} 
                style={{ background: 'transparent', border: 'none', color: '#4f46e5', marginLeft: 4, cursor: 'pointer', fontSize: '0.9rem', lineHeight: 1 }}
              >
                &times;
              </button>
            </span>
          ))
        }
      </div>
      {isOpen && (
        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'white', border: '1px solid #d1d5db', zIndex: 50, maxHeight: '250px', overflowY: 'auto', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)', borderRadius: '4px', marginTop: '4px', display: 'flex', flexDirection: 'column' }}>
          <div style={{ position: 'sticky', top: 0, background: 'white', padding: '8px', borderBottom: '1px solid #e5e7eb', zIndex: 2 }}>
            <input 
              type="text" 
              placeholder="Cari..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: '100%', padding: '6px 12px', border: '1px solid #d1d5db', borderRadius: '4px', fontSize: '0.85rem' }}
              onClick={(e) => e.stopPropagation()}
            />
          </div>
          {filteredOptions.map(opt => (
            <div 
              key={opt} 
              style={{ padding: '8px 12px', cursor: 'pointer', background: selected.includes(opt) ? '#f3f4f6' : 'white', display: 'flex', alignItems: 'center', fontSize: '0.9rem' }}
              onClick={() => toggle(opt)}
            >
              <input type="checkbox" checked={selected.includes(opt)} readOnly style={{ marginRight: 8, cursor: 'pointer' }} />
              {opt}
            </div>
          ))}
          {filteredOptions.length === 0 && <div style={{ padding: '12px', color: '#9ca3af', fontSize: '0.9rem', textAlign: 'center' }}>Tidak ditemukan</div>}
        </div>
      )}
    </div>
  );
};

export default function PresensiPage() {
  const [activeTab, setActiveTab] = useState<'absen' | 'piket' | 'jurnal' | 'jurnal_piket' | 'rekap_piket' | 'rekap_siswa' | 'rekap_jurnal'>('absen');

  // States for Absen Siswa
  const [tanggal, setTanggal] = useState(new Date().toISOString().split('T')[0]);
  const [selectedKelas, setSelectedKelas] = useState('');
  const [selectedMapel, setSelectedMapel] = useState('');
  const [isMapelDropdownOpen, setIsMapelDropdownOpen] = useState(false);
  const [searchMapel, setSearchMapel] = useState('');
  const [isGuruDropdownOpen, setIsGuruDropdownOpen] = useState(false);
  const [searchGuru, setSearchGuru] = useState('');
  const [selectedJam, setSelectedJam] = useState<number[]>([]);
  const [jamTersedia, setJamTersedia] = useState<number[]>([...ALL_JAMS]);
  const [jamPerTingkat, setJamPerTingkat] = useState<JamPerTingkat>(() => createDefaultJamPerTingkat());
  const [jamConfigLoading, setJamConfigLoading] = useState(false);
  const [showJamConfig, setShowJamConfig] = useState(false);
  const [konfigJamPerTingkat, setKonfigJamPerTingkat] = useState<JamPerTingkat>(() => createDefaultJamPerTingkat());
  const [konfigSelectedGrades, setKonfigSelectedGrades] = useState<GradeKey[]>([...GRADE_KEYS]);
  const [konfigTanggalMulai, setKonfigTanggalMulai] = useState<string>(new Date().toISOString().split('T')[0]);
  const [konfigTanggalSelesai, setKonfigTanggalSelesai] = useState<string>(new Date().toISOString().split('T')[0]);
  const [konfigKeterangan, setKonfigKeterangan] = useState('');
  const [hasJamConfig, setHasJamConfig] = useState(false); // ada config khusus untuk tanggal ini

  const selectedGrade = extractGradeFromKelas(selectedKelas);
  const hasGradeDiff = useMemo(
    () => hasPerGradeJamDifference(jamPerTingkat),
    [jamPerTingkat]
  );
  const waitingForKelas = !selectedKelas && hasGradeDiff;
  const effectiveJamTersedia = useMemo(
    () => (waitingForKelas ? [] : getEffectiveJamsForKelas(selectedKelas, jamTersedia, jamPerTingkat)),
    [waitingForKelas, selectedKelas, jamTersedia, jamPerTingkat]
  );
  const closedGrades = useMemo(
    () => getClosedGrades(jamPerTingkat),
    [jamPerTingkat]
  );
  const restrictedGrades = useMemo(
    () => getRestrictedGrades(jamPerTingkat),
    [jamPerTingkat]
  );
  
  // Dummy/Mock data states for template
  const [kelasList, setKelasList] = useState<any[]>([]);
  const [mapelList, setMapelList] = useState<string[]>([]);
  const [siswaList, setSiswaList] = useState<any[]>([]);
  const [presensi, setPresensi] = useState<Record<string, string>>({}); // { nisn: 'H' | 'S' | 'I' | 'A' }
  const [loadingSiswa, setLoadingSiswa] = useState(false);
  // Cache siswa per kelas agar tidak refetch ulang ke server
  const siswaCache = useRef<Record<string, any[]>>({});
  // Cache SEMUA siswa aktif — fetch sekali, pakai berkali-kali
  const allSiswaRef = useRef<any[]>([]);
  // Semua nama siswa aktif (untuk datalist piket, tidak terbatas kelas)
  const [allSiswaNames, setAllSiswaNames] = useState<string[]>([]);

  const [piketMap, setPiketMap] = useState<Record<string, { status: string; jamKe: string; jams: string[] }>>({});
  // Piket: dynamic rows (1 row = 1 siswa, bisa tambah)
  const [piketRows, setPiketRows] = useState<Array<{ id: string; nama: string; status: string; kelas?: string }>>([
    { id: `row_${Date.now()}`, nama: '', status: 'A', kelas: '' }
  ]);
  const [piketDropdownOpenId, setPiketDropdownOpenId] = useState<string | null>(null);
  const [piketSearchSiswa, setPiketSearchSiswa] = useState('');

  const fetchPiketData = useCallback(async () => {
    if (!tanggal) {
      setPiketMap({});
      return;
    }
    try {
      const res = await fetch(`/api/presensi?tanggal=${tanggal}&_t=${Date.now()}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        const map: Record<string, { status: string; jamKe: string; jams: string[] }> = {};
        json.data.forEach((r: any) => {
          const mapel = (r.mapel || '').trim().toUpperCase();
          if (mapel === 'PIKET') {
            const normName = (r.namaSiswa || '').trim().replace(/\s+/g, ' ').toUpperCase();
            if (normName) {
              const jamKeStr = String(r.jamKe || '').trim();
              const jams = jamKeStr.split(',').map(j => j.trim()).filter(Boolean);
              map[normName] = {
                status: (r.kehadiran || 'S').trim().toUpperCase(),
                jamKe: jamKeStr,
                jams
              };
            }
          }
        });
        setPiketMap(map);
      }
    } catch (err) {
      console.error('Fetch piket error:', err);
    }
  }, [tanggal]);

  useEffect(() => {
    fetchPiketData();
  }, [fetchPiketData, activeTab]);

  // Jurnal: guru yang mengajar
  const [guruList, setGuruList] = useState<string[]>([]);
  const [selectedGuru, setSelectedGuru] = useState('');
  const [isGuruPengganti, setIsGuruPengganti] = useState(false);
  const [guruDigantikan, setGuruDigantikan] = useState('');

  // Jurnal Piket states
  const [jpPetugasPiket, setJpPetugasPiket] = useState<string[]>([]);
  const [jpGuruDispo, setJpGuruDispo] = useState<string[]>([]);
  const [jpEntries, setJpEntries] = useState([
    { guruIzin: '', alasanIzin: '', kelasDitinggalkan: '', materi: '', guruPengganti: '' }
  ]);

  // Rekap Jurnal
  const [rekapJurnalData, setRekapJurnalData] = useState<any[]>([]);
  const [editingJurnal, setEditingJurnal] = useState<any>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editingPiket, setEditingPiket] = useState<any>(null);
  const [isSavingEditPiket, setIsSavingEditPiket] = useState(false);
  const [rekapJurnalLoading, setRekapJurnalLoading] = useState(false);
  const [filterFrom, setFilterFrom] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().split('T')[0];
  });
  const [filterTo, setFilterTo] = useState(() => {
    return new Date().toISOString().split('T')[0];
  });
  const [filterGuruRekap, setFilterGuruRekap] = useState('');
  const [guruListRekap, setGuruListRekap] = useState<string[]>([]);
  const [filterKelasRekap, setFilterKelasRekap] = useState('');
  const [isGuruRekapDropdownOpen, setIsGuruRekapDropdownOpen] = useState(false);
  const [searchGuruRekap, setSearchGuruRekap] = useState('');
  const [kelasListRekap, setKelasListRekap] = useState<string[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentUsername, setCurrentUsername] = useState('');
  const [fixUnknownLoading, setFixUnknownLoading] = useState(false);

  // Rekap Siswa
  const [rekapSiswaData, setRekapSiswaData] = useState<any[]>([]);
  const [rekapSiswaLoading, setRekapSiswaLoading] = useState(false);
  const [rsSubTab, setRsSubTab] = useState<'semua' | 'alpha'>('semua');
  const [rsFilterFrom, setRsFilterFrom] = useState(() => {
    const d = new Date(); 
    d.setDate(d.getDate() - 7);
    return d.toISOString().split('T')[0];
  });
  const [rsFilterTo, setRsFilterTo] = useState(() => {
    return new Date().toISOString().split('T')[0];
  });
  const [rsFilterNama, setRsFilterNama] = useState('');
  const [rsFilterKelas, setRsFilterKelas] = useState('');
  const [rsFilterDomisili, setRsFilterDomisili] = useState(''); const [rsFilterMapel, setRsFilterMapel] = useState('');
  const [editRsId, setEditRsId] = useState<string | null>(null);
  const [editRsStatus, setEditRsStatus] = useState<string>('');
  const [editRsJam, setEditRsJam] = useState<string>(''); const [selectedRs, setSelectedRs] = useState<string[]>([]);

  // Rekap Piket
  const [rekapPiketData, setRekapPiketData] = useState<any[]>([]);
  const [rekapPiketLoading, setRekapPiketLoading] = useState(false);
  const [rpFilterFrom, setRpFilterFrom] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().split('T')[0];
  });
  const [rpFilterTo, setRpFilterTo] = useState(() => {
    return new Date().toISOString().split('T')[0];
  });
  const [showModalRekapTugas, setShowModalRekapTugas] = useState(false);
  const [searchRekapTugas, setSearchRekapTugas] = useState('');
  const [onlyActiveRekapTugas, setOnlyActiveRekapTugas] = useState(true);

  // Load classes and mapel
  useEffect(() => {
    fetch('/api/kelas').then(res => res.json()).then(data => {
      if (data.success) {
        fetchPiketData();
        // Unique kelas list, filter out invalid names like '-' or '7'
        const uniqueKelas = Array.from(new Set(data.data.map((k: any) => k.rombel)))
          .filter((k: any) => k && k.length >= 2 && k !== '-') as string[];
        
        // Sort properly (7A, 7B, 8A, etc.)
        uniqueKelas.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        setKelasList(uniqueKelas);
      }
    }).catch(err => console.error(err));

    fetch('/api/jadwal/mapel').then(res => res.json()).then(data => {
      if (data.success && data.data) {
        setMapelList(data.data.map((m: any) => m.namaMapel));
      }
    }).catch(err => console.error(err));

    // Load daftar guru aktif untuk pilihan guru di jurnal
    fetch('/api/guru').then(res => res.json()).then(data => {
      if (data.success && data.data) {
        const namaGuru = data.data
          .filter((g: any) => (g.status || '').toLowerCase().trim() === 'aktif')
          .map((g: any) => g.nama)
          .filter(Boolean);
        setGuruList(namaGuru);
      }
      // Pre-fill dengan nama user yang login
      const loginName = localStorage.getItem('username') || '';
      setSelectedGuru(loginName);
    }).catch(() => {
      setSelectedGuru(localStorage.getItem('username') || '');
    });

    // Load user role — gunakan NAMA LENGKAP (u.nama) untuk cocok dengan namaGuru di jurnal
    const storedUser = localStorage.getItem('keren_user_data');
    const usernameRaw = localStorage.getItem('username') || '';
    if (storedUser) {
      try {
        const u = JSON.parse(storedUser);
        const role = (u.role || u.role || '').toLowerCase();
        const namaLengkap = u.nama || usernameRaw; 
        setCurrentUsername(namaLengkap);
        setIsAdmin(role === 'admin');
        if (role !== 'admin') setFilterGuruRekap(namaLengkap);
      } catch {
        setCurrentUsername(usernameRaw);
        setFilterGuruRekap(usernameRaw);
      }
    } else {
      setCurrentUsername(usernameRaw);
      setFilterGuruRekap(usernameRaw);
    }
    // Load semua siswa aktif SEKALI — derivasi per kelas dilakukan lokal (tidak fetch ulang)
    fetch('/api/siswa').then(res => res.json()).then(data => {
      if (data.success && data.data) {
        const aktif = data.data.filter((s: any) => s.isLatest && (s.status || '').toLowerCase().trim() === 'aktif');
        allSiswaRef.current = aktif; // simpan semua di ref
        const names = aktif.map((s: any) => s.nama).filter(Boolean).sort();
        setAllSiswaNames(names);
      }
    }).catch(() => {});
  }, []);

  // Fetch jam config setiap kali tanggal berubah
  useEffect(() => {
    if (!tanggal) return;
    setKonfigTanggalMulai(tanggal);
    setKonfigTanggalSelesai(tanggal);
    setJamConfigLoading(true);
    fetch(`/api/jam-config?tanggal=${tanggal}`)
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          const availableJams = Array.isArray(data.jamTersedia) ? data.jamTersedia : [];
          const normalizedPerTingkat = normalizeJamPerTingkat(data.jamPerTingkat, availableJams);
          const isAllFull = GRADE_KEYS.every(
            g => normalizedPerTingkat[g].length === ALL_JAMS.length && ALL_JAMS.every(j => normalizedPerTingkat[g].includes(j))
          );
          setJamTersedia(availableJams);
          setJamPerTingkat(normalizedPerTingkat);
          setHasJamConfig(data.hasConfig !== undefined ? data.hasConfig : !isAllFull);
          setKonfigJamPerTingkat(normalizedPerTingkat);
          setKonfigKeterangan(data.keterangan || '');
        }
      })
      .catch(() => {})
      .finally(() => setJamConfigLoading(false));
  }, [tanggal]);

  // Sinkronkan selectedJam agar tidak menyisakan jam yang tertutup untuk kelas/tanggal terpilih
  useEffect(() => {
    setSelectedJam(prev => {
      const next = prev.filter(j => effectiveJamTersedia.includes(j));
      return next.length === prev.length ? prev : next;
    });
  }, [effectiveJamTersedia]);

  // Auto-load rekap jurnal ketika tab rekap_jurnal dibuka
  useEffect(() => {
    if (activeTab === 'rekap_jurnal' && rekapJurnalData.length === 0 && !rekapJurnalLoading) {
      fetchRekapJurnal();
    }
    if (activeTab === 'rekap_siswa' && rekapSiswaData.length === 0 && !rekapSiswaLoading) {
      fetchRekapSiswa();
    }
    if (activeTab === 'rekap_piket' && rekapPiketData.length === 0 && !rekapPiketLoading) {
      fetchRekapPiket();
    }
  }, [activeTab]);

  const fetchRekapPiket = async (customFrom?: string, customTo?: string) => {
    setRekapPiketLoading(true);
    try {
      const fromVal = customFrom !== undefined ? customFrom : rpFilterFrom;
      const toVal = customTo !== undefined ? customTo : rpFilterTo;
      let url = '/api/jurnal-piket';
      if (fromVal || toVal) {
        const q = new URLSearchParams();
        if (fromVal) q.append('from', fromVal);
        if (toVal) q.append('to', toVal);
        url += '?' + q.toString();
      }
      const res = await fetch(url, { cache: 'no-store' });
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setRekapPiketData(json.data);
        return json.data;
      }
      return [];
    } catch (e) { 
      console.error(e); 
      return [];
    }
    finally { setRekapPiketLoading(false); }
  };

  const fetchRekapSiswa = async () => {
    setRekapSiswaLoading(true);
    try {
      let url = '/api/presensi';
      if (rsFilterFrom || rsFilterTo) {
        const q = new URLSearchParams();
        if (rsFilterFrom) q.append('from', rsFilterFrom);
        if (rsFilterTo) q.append('to', rsFilterTo);
        url += '?' + q.toString();
      }
      const res = await fetch(url, { cache: 'no-store' });
      const json = await res.json();
      if (json.success) {
        setRekapSiswaData(json.data);
      }
    } catch (e) { console.error(e); }
    finally { setRekapSiswaLoading(false); }
  };

  const handlePilihDobel = () => {
    const keys = new Set();
    const toSelect: string[] = [];
    for (const r of rsFiltered) {
      const key = `${r.tanggal}-${r.namaSiswa}`;
      if (keys.has(key)) {
        toSelect.push(r.id);
      } else {
        keys.add(key);
      }
    }
    if (toSelect.length === 0) {
      Swal.fire('Info', 'Tidak ditemukan data presensi yang dobel (nama & tanggal sama) pada tabel saat ini.', 'info');
    } else {
      setSelectedRs(toSelect);
      Swal.fire('Berhasil', `${toSelect.length} baris data dobel berhasil dipilih. Silakan klik tombol 'Hapus (Hadir)' di bar atas untuk membersihkannya.`, 'success');
    }
  };

  const handleMassEdit = async (status: string) => {
    if (selectedRs.length === 0) return;
    
    const isHadir = status === 'DELETE';
    const statusName = status === 'S' ? 'Sakit' : status === 'I' ? 'Izin' : status === 'A' ? 'Alpha' : 'Hadir';
    const confirmMsg = isHadir 
      ? `Jika diubah ke Hadir, ${selectedRs.length} catatan presensi ini akan dihapus. Lanjutkan?`
      : `Yakin ingin mengubah ${selectedRs.length} data menjadi ${statusName}?`;

    const result = await Swal.fire({
      title: 'Konfirmasi Edit Masal',
      text: confirmMsg,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#16a34a',
      cancelButtonColor: '#94a3b8',
      confirmButtonText: 'Ya, Ubah',
      cancelButtonText: 'Batal'
    });

    if (!result.isConfirmed) return;
    
    setRekapSiswaLoading(true);
    try {
      const res = await fetch('/api/presensi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mass_update', ids: selectedRs, status })
      });
      const data = await res.json();
      if (data.success) {
        Swal.fire('Berhasil', 'Presensi berhasil diperbarui', 'success');
        setSelectedRs([]);
        fetchRekapSiswa(); // Refresh data
      } else {
        Swal.fire({ icon: 'error', title: 'Gagal', text: 'Gagal mengupdate: ' + (data.error || 'Terjadi kesalahan') });
      }
    } catch (error: any) {
      Swal.fire({ icon: 'error', title: 'Error', text: error.message });
    } finally {
      setRekapSiswaLoading(false);
    }
  };

  const handleSaveRsEdit = async (id: string) => {
    if (!editRsStatus) return;
    
    const isHadir = editRsStatus === 'H';
    const confirmMsg = isHadir 
      ? 'Jika diubah ke Hadir (H), catatan presensi (S/I/A) ini akan dihapus secara permanen. Lanjutkan?'
      : 'Yakin ingin menyimpan perubahan presensi ini?';

    const result = await Swal.fire({
      title: 'Konfirmasi Simpan',
      text: confirmMsg,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#16a34a',
      cancelButtonColor: '#94a3b8',
      confirmButtonText: 'Ya, Simpan',
      cancelButtonText: 'Batal'
    });

    if (!result.isConfirmed) return;
    
    setRekapSiswaLoading(true);
    try {
      const res = await fetch('/api/presensi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update', id, status: editRsStatus, jamKe: editRsJam })
      });
      const data = await res.json();
      if (data.success) {
        Swal.fire('Berhasil', 'Presensi berhasil diperbarui', 'success');
        setEditRsId(null);
        setEditRsStatus('');
        setEditRsJam('');
        fetchRekapSiswa(); // Refresh data
      } else {
        Swal.fire('Gagal', data.error || 'Gagal memperbarui', 'error');
      }
    } catch (e) {
      Swal.fire('Error', 'Terjadi kesalahan jaringan', 'error');
    } finally {
      setRekapSiswaLoading(false);
    }
  };

  const handleDeleteRs = async (id: string) => {
    const result = await Swal.fire({
      title: 'Konfirmasi Hapus',
      text: 'Yakin ingin menghapus data presensi ini secara permanen?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#94a3b8',
      confirmButtonText: 'Ya, Hapus',
      cancelButtonText: 'Batal'
    });

    if (!result.isConfirmed) return;
    
    setRekapSiswaLoading(true);
    try {
      const res = await fetch('/api/presensi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', id })
      });
      const data = await res.json();
      if (data.success) {
        Swal.fire('Berhasil', 'Presensi berhasil dihapus', 'success');
        fetchRekapSiswa(); // Refresh data
      } else {
        Swal.fire('Gagal', data.error || 'Gagal menghapus', 'error');
      }
    } catch (e) {
      Swal.fire('Error', 'Terjadi kesalahan jaringan', 'error');
    } finally {
      setRekapSiswaLoading(false);
    }
  };

  // Hitung jumlah jam dari field JAM KE (comma-separated: "1,2" = 2 jam)
  const countJamSIA = (jamKe: string) => {
    if (!jamKe) return 1;
    return jamKe.split(',').map(s => s.trim()).filter(Boolean).length;
  };

  const exportSiswaExcel = (filtered: any[]) => {
    const rows = filtered.map((r, i) => ({
      'No': i + 1,
      'Tanggal': r.tanggal || '',
      'Nama Siswa': r.namaSiswa || '',
      'Kelas': r.kelas || '',
      'Domisili': r.domisili || '',
      'Mata Pelajaran': r.mapel || '',
      'Jam Ke': r.jamKe || '',
      'Keterangan': r.kehadiran || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 5 }, { wch: 12 }, { wch: 30 }, { wch: 10 }, { wch: 20 }, { wch: 20 }, { wch: 10 }, { wch: 12 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Presensi Siswa');
    XLSX.writeFile(wb, `Rekap_Presensi_${new Date().toLocaleDateString('id-ID').replace(/\//g, '-')}.xlsx`);
  };

  const exportAlphaExcel = (alphaList: any[]) => {
    const rows = alphaList.map((s, i) => ({
      'No': i + 1,
      'Nama Siswa': s.nama,
      'Kelas': s.kelas,
      'Domisili': s.domisili,
      'Sakit / S (Hari)': Number((s.S / 10).toFixed(1)),
      'Izin / I (Hari)': Number((s.I / 10).toFixed(1)),
      'Alpha / A (Hari)': Number((s.A / 10).toFixed(1)),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 5 }, { wch: 32 }, { wch: 10 }, { wch: 20 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap S-I-A');
    XLSX.writeFile(wb, `Rekap_SIA_${new Date().toLocaleDateString('id-ID').replace(/\//g, '-')}.xlsx`);
  };

  const handleCetakRekapPdfModal = async () => {
    const defaultKelas = rsFilterKelas || '';
    const now = new Date();
    const defaultMonth = (rsFilterFrom ? rsFilterFrom.slice(0, 7) : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);

    const classSource = (kelasList.length > 0 ? kelasList : ['7A', '7B', '7C', '7D', '7E', '7F', '7G', '7H', '7I', '8A', '8B', '8C', '8D', '8E', '8F', '8G', '8H', '8I', '9A', '9B', '9C', '9D', '9E', '9F', '9G', '9H']).slice().sort();

    const checkboxesHtml = classSource.map((k: string) => {
      const isChecked = defaultKelas ? (k === defaultKelas) : true;
      return `
        <label style="display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 6px; cursor: pointer; font-size: 0.82rem; font-weight: 700; color: #1e293b; user-select: none;">
          <input type="checkbox" class="swal-kelas-cb" value="${k}" ${isChecked ? 'checked' : ''} style="cursor: pointer; width: 15px; height: 15px; accent-color: #0284c7;" />
          <span>${k}</span>
        </label>
      `;
    }).join('');

    const { value: formValues } = await Swal.fire({
      title: 'Cetak Rekap Kehadiran Siswa (PDF)',
      width: 580,
      html: `
        <div style="text-align: left; font-size: 0.88rem;">
          <p style="margin: 0 0 12px; color: #64748b; font-size: 0.82rem; line-height: 1.4;">
            Pilih satu atau beberapa kelas sekaligus. Semua kelas terpilih akan digabungkan menjadi <strong>1 dokumen PDF resmi</strong> (setiap kelas tercetak rapi pada 1 lembar A4 Landscape tersendiri).
          </p>
          <div style="margin-bottom: 12px;">
            <label style="display: block; font-weight: 700; margin-bottom: 4px; color: #334155;">Pilih Bulan & Tahun:</label>
            <input id="swal-cetak-bulan" type="month" value="${defaultMonth}" style="width: 100%; padding: 8px 10px; border-radius: 8px; border: 1.5px solid #0284c7; font-size: 0.9rem; box-sizing: border-box; background: #f0f9ff; color: #0369a1; font-weight: 700;" />
          </div>
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <label style="font-weight: 700; color: #334155;">Pilih Kelas (<span id="swal-kelas-count">0</span> terpilih):</label>
              <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                <button type="button" id="swal-btn-all" style="background: #0284c7; color: white; border: none; padding: 2px 7px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Semua</button>
                <button type="button" id="swal-btn-7" style="background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Kls 7</button>
                <button type="button" id="swal-btn-8" style="background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Kls 8</button>
                <button type="button" id="swal-btn-9" style="background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Kls 9</button>
                <button type="button" id="swal-btn-clear" style="background: #fee2e2; color: #dc2626; border: 1px solid #fecaca; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Reset</button>
              </div>
            </div>
            <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; max-height: 190px; overflow-y: auto; padding: 8px; border: 1.5px solid #cbd5e1; border-radius: 8px; background: #f8fafc;">
              ${checkboxesHtml}
            </div>
          </div>
        </div>
      `,
      didOpen: () => {
        const updateCount = () => {
          const checked = document.querySelectorAll('.swal-kelas-cb:checked');
          const counter = document.getElementById('swal-kelas-count');
          if (counter) counter.innerText = String(checked.length);
        };
        updateCount();

        document.querySelectorAll('.swal-kelas-cb').forEach(cb => {
          cb.addEventListener('change', updateCount);
        });

        document.getElementById('swal-btn-all')?.addEventListener('click', () => {
          document.querySelectorAll('.swal-kelas-cb').forEach(cb => ((cb as HTMLInputElement).checked = true));
          updateCount();
        });

        document.getElementById('swal-btn-clear')?.addEventListener('click', () => {
          document.querySelectorAll('.swal-kelas-cb').forEach(cb => ((cb as HTMLInputElement).checked = false));
          updateCount();
        });

        document.getElementById('swal-btn-7')?.addEventListener('click', () => {
          document.querySelectorAll('.swal-kelas-cb').forEach(cb => {
            const input = cb as HTMLInputElement;
            if (input.value.startsWith('7')) input.checked = true;
          });
          updateCount();
        });

        document.getElementById('swal-btn-8')?.addEventListener('click', () => {
          document.querySelectorAll('.swal-kelas-cb').forEach(cb => {
            const input = cb as HTMLInputElement;
            if (input.value.startsWith('8')) input.checked = true;
          });
          updateCount();
        });

        document.getElementById('swal-btn-9')?.addEventListener('click', () => {
          document.querySelectorAll('.swal-kelas-cb').forEach(cb => {
            const input = cb as HTMLInputElement;
            if (input.value.startsWith('9')) input.checked = true;
          });
          updateCount();
        });
      },
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      confirmButtonText: '<i class="fas fa-print" style="margin-right: 6px;"></i> Buka Format Cetak PDF',
      cancelButtonText: 'Batal',
      preConfirm: () => {
        const checked = Array.from(document.querySelectorAll('.swal-kelas-cb:checked')) as HTMLInputElement[];
        const b = (document.getElementById('swal-cetak-bulan') as HTMLInputElement)?.value;
        if (checked.length === 0) {
          Swal.showValidationMessage('Mohon centang minimal 1 kelas!');
          return false;
        }
        if (!b) {
          Swal.showValidationMessage('Mohon tentukan Bulan & Tahun!');
          return false;
        }
        const classes = checked.map(cb => cb.value).join(',');
        return { kelas: classes, bulan: b };
      }
    });

    if (formValues) {
      window.open(`/presensi/cetak-rekap?kelas=${encodeURIComponent(formValues.kelas)}&bulan=${encodeURIComponent(formValues.bulan)}`, '_blank');
    }
  };

  const exportPiketExcel = (filtered: any[]) => {
    const rows = filtered.map((r, i) => ({
      'No': i + 1,
      'Tanggal': r.tanggal || '',
      'Petugas Piket': r.petugasPiket || '',
      'Guru Izin': r.guruIzin || '',
      'Alasan Izin': r.alasanIzin || '',
      'Kelas Ditinggalkan': r.kelasDitinggalkan || '',
      'Materi / Tugas': r.materi || '',
      'Guru Pengganti': r.guruPengganti || '',
      'Guru Dispo': r.guruDispo || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 5 }, { wch: 12 }, { wch: 25 }, { wch: 25 }, { wch: 20 }, { wch: 15 }, { wch: 30 }, { wch: 25 }, { wch: 25 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Piket');
    XLSX.writeFile(wb, `Rekap_Piket_${new Date().toLocaleDateString('id-ID').replace(/\//g, '-')}.xlsx`);
  };

  const calculateRekapTugasPiketDispo = (sourceData: any[]) => {
    const sortedGuruList = [...guruList].sort((a, b) => b.length - a.length);
    const dutyMap = new Map<string, { piketDates: Set<string>, dispoDates: Set<string> }>();

    for (const g of guruList) {
      dutyMap.set(g, { piketDates: new Set<string>(), dispoDates: new Set<string>() });
    }

    for (const r of sourceData) {
      const tanggal = r.tanggal || '';
      if (!tanggal) continue;
      const pStr = (r.petugasPiket || '').trim();
      const dStr = (r.guruDispo || '').trim();

      if (pStr) {
        let matched = false;
        for (const g of sortedGuruList) {
          const normG = normalizeCleanName(g);
          const normP = normalizeCleanName(pStr);
          if (pStr.toLowerCase().includes(g.toLowerCase()) || (normG.length >= 4 && normP.includes(normG))) {
            matched = true;
            if (!dutyMap.has(g)) dutyMap.set(g, { piketDates: new Set(), dispoDates: new Set() });
            dutyMap.get(g)!.piketDates.add(tanggal);
          }
        }
        if (!matched) {
          pStr.split(',').forEach((part: string) => {
            const trimmed = part.trim();
            if (trimmed && trimmed.length > 3) {
              if (!dutyMap.has(trimmed)) dutyMap.set(trimmed, { piketDates: new Set(), dispoDates: new Set() });
              dutyMap.get(trimmed)!.piketDates.add(tanggal);
            }
          });
        }
      }

      if (dStr) {
        let matched = false;
        for (const g of sortedGuruList) {
          const normG = normalizeCleanName(g);
          const normD = normalizeCleanName(dStr);
          if (dStr.toLowerCase().includes(g.toLowerCase()) || (normG.length >= 4 && normD.includes(normG))) {
            matched = true;
            if (!dutyMap.has(g)) dutyMap.set(g, { piketDates: new Set(), dispoDates: new Set() });
            dutyMap.get(g)!.dispoDates.add(tanggal);
          }
        }
        if (!matched) {
          dStr.split(',').forEach((part: string) => {
            const trimmed = part.trim();
            if (trimmed && trimmed.length > 3) {
              if (!dutyMap.has(trimmed)) dutyMap.set(trimmed, { piketDates: new Set(), dispoDates: new Set() });
              dutyMap.get(trimmed)!.dispoDates.add(tanggal);
            }
          });
        }
      }
    }

    const list: {
      nama: string;
      piket: number;
      dispo: number;
      total: number;
      tglPiket: string[];
      tglDispo: string[];
    }[] = [];

    for (const [nama, record] of dutyMap.entries()) {
      const piket = record.piketDates.size;
      const dispo = record.dispoDates.size;
      const total = piket + dispo;
      const tglPiket = Array.from(record.piketDates).sort();
      const tglDispo = Array.from(record.dispoDates).sort();
      list.push({ nama, piket, dispo, total, tglPiket, tglDispo });
    }

    return list.sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      return a.nama.localeCompare(b.nama);
    });
  };

  const exportRekapTugasExcel = (sourceData: any[]) => {
    const list = calculateRekapTugasPiketDispo(sourceData);
    const activeOnly = list.filter(item => item.total > 0);
    const dataToExport = activeOnly.length > 0 ? activeOnly : list;

    const fromLabel = rpFilterFrom ? rpFilterFrom.split('-').reverse().join('-') : 'Awal';
    const toLabel = rpFilterTo ? rpFilterTo.split('-').reverse().join('-') : 'Akhir';

    const title = 'REKAPITULASI JUMLAH TUGAS PIKET & DISPO GURU';
    const subTitle = 'MTs Almaarif 01 Singosari';
    const periode = `Rentang Tanggal: ${fromLabel} s/d ${toLabel}`;
    const generatedAt = `Diunduh pada: ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}`;

    const header = [
      'No',
      'Nama Guru',
      'Jumlah Piket',
      'Jumlah Dispo',
      'Total Bertugas',
      'Rincian Tanggal Piket',
      'Rincian Tanggal Dispo'
    ];

    const rows: any[][] = [
      [title],
      [subTitle],
      [periode],
      [generatedAt],
      [], // baris kosong
      header
    ];

    dataToExport.forEach((item, idx) => {
      rows.push([
        idx + 1,
        item.nama,
        `${item.piket}x`,
        `${item.dispo}x`,
        `${item.total}x`,
        item.tglPiket.map(t => t.split('-').reverse().join('/')).join(', ') || '-',
        item.tglDispo.map(t => t.split('-').reverse().join('/')).join(', ') || '-'
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 38 },
      { wch: 15 },
      { wch: 15 },
      { wch: 15 },
      { wch: 45 },
      { wch: 45 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Piket & Dispo');

    const cleanFrom = rpFilterFrom ? rpFilterFrom.replace(/\//g, '-') : 'Awal';
    const cleanTo = rpFilterTo ? rpFilterTo.replace(/\//g, '-') : 'Akhir';
    XLSX.writeFile(wb, `Rekap_Tugas_Piket_Dispo_${cleanFrom}_sd_${cleanTo}.xlsx`);
  };

  // ── Rekap Piket Edit & Delete Helper ─────────────────────────────────────

  const handleSaveEditPiket = async () => {
    if (!editingPiket) return;
    setIsSavingEditPiket(true);
    try {
      const res = await fetch(`/api/jurnal-piket?id=${editingPiket.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...editingPiket,
          originalTanggal: editingPiket._originalTanggal || editingPiket.tanggal,
        })
      });
      const data = await res.json();
      if (data.success) {
        Swal.fire('Berhasil!', 'Jurnal Piket berhasil diperbarui.', 'success');
        setEditingPiket(null);
        fetchRekapPiket();
      } else {
        Swal.fire('Gagal', data.error, 'error');
      }
    } catch (err) {
      Swal.fire('Error', 'Gagal memperbarui jurnal piket.', 'error');
    } finally {
      setIsSavingEditPiket(false);
    }
  };

  const handleDeletePiket = async (id: string) => {
    const confirm = await Swal.fire({
      title: 'Hapus Jurnal Piket?',
      text: 'Data jurnal piket ini akan dihapus secara permanen.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonText: 'Batal',
      confirmButtonText: 'Ya, Hapus!'
    });
    if (!confirm.isConfirmed) return;

    try {
      const res = await fetch(`/api/jurnal-piket?id=${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        Swal.fire('Terhapus!', 'Data jurnal piket berhasil dihapus.', 'success');
        fetchRekapPiket();
      } else {
        Swal.fire('Gagal', data.error, 'error');
      }
    } catch (err) {
      Swal.fire('Error', 'Gagal menghapus data jurnal piket.', 'error');
    }
  };

  // ── Rekap Jurnal Helper ──────────────────────────────────────────────────

  const handleSaveEditJurnal = async () => {
    if (!editingJurnal) return;
    const normalizedJamKe = String(editingJurnal.jamKe || '')
      .split(',')
      .map((j: string) => j.trim())
      .filter(Boolean)
      .join(',');
    const payload = {
      ...editingJurnal,
      jamKe: normalizedJamKe,
      namaGuru: isAdmin ? editingJurnal.namaGuru : (editingJurnal._originalNamaGuru || editingJurnal.namaGuru || currentUsername)
    };
    if (!payload.tanggal || !payload.kelas || !payload.jamKe || !payload.mapel || !payload.materi || !payload.namaGuru) {
      Swal.fire('Data Belum Lengkap', 'Pastikan Tanggal, Kelas, Jam Ke, Mapel, Nama Guru, dan Materi sudah terisi.', 'warning');
      return;
    }
    setIsSavingEdit(true);
    try {
      const res = await fetch('/api/jurnal', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        Swal.fire('Berhasil!', 'Jurnal berhasil diperbarui.', 'success');
        setEditingJurnal(null);
        fetchRekapJurnal();
      } else {
        Swal.fire('Gagal', data.error, 'error');
      }
    } catch (err) {
      Swal.fire('Error', 'Gagal memperbarui jurnal.', 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteJurnal = async (id: string) => {
    const confirm = await Swal.fire({
      title: 'Hapus Jurnal?',
      text: 'Data jurnal ini akan dihapus secara permanen.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonText: 'Batal',
      confirmButtonText: 'Ya, Hapus!'
    });
    if (!confirm.isConfirmed) return;

    try {
      const res = await fetch(`/api/jurnal?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        Swal.fire('Terhapus!', 'Data jurnal berhasil dihapus.', 'success');
        fetchRekapJurnal();
      } else {
        Swal.fire('Gagal', data.error || 'Terjadi kesalahan.', 'error');
      }
    } catch (err) {
      Swal.fire('Error', 'Gagal menghapus jurnal.', 'error');
    }
  };

  const fetchRekapJurnal = async () => {
    setRekapJurnalLoading(true);
    try {
      let url = '/api/jurnal';
      if (filterFrom || filterTo) {
        const q = new URLSearchParams();
        if (filterFrom) q.append('from', filterFrom);
        if (filterTo) q.append('to', filterTo);
        url += '?' + q.toString();
      }
      const res = await fetch(url, { cache: 'no-store' });
      const json = await res.json();
      if (json.success) {
        setRekapJurnalData(json.data);
        // Normalize: trim + collapse multiple spaces, lalu deduplikasi
        const norm = (s: string) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const getGuruIndex = (name: string) => {
          const target = norm(name);
          const idx = guruList.findIndex(g => {
            const gn = norm(g);
            return gn === target || gn.includes(target) || target.includes(gn);
          });
          return idx !== -1 ? idx : 9999;
        };

        const gurus = Array.from(new Set(
          json.data
            .map((r: any) => (r.namaGuru || '').trim().replace(/\s+/g, ' '))
            .filter(Boolean)
        )) as string[];
        gurus.sort((a, b) => {
          const idxA = getGuruIndex(a);
          const idxB = getGuruIndex(b);
          if (idxA !== idxB) return idxA - idxB;
          return a.localeCompare(b, 'id');
        });
        setGuruListRekap(gurus);

        const kelasList = Array.from(new Set(
          json.data.map((r: any) => (r.kelas || '').trim()).filter(Boolean)
        )) as string[];
        kelasList.sort();
        setKelasListRekap(kelasList);
      }
    } catch (e) { console.error(e); }
    finally { setRekapJurnalLoading(false); }
  };

  const handleExportRincianGuruModal = async (targetGuruParam?: string) => {
    const norm = (s: string) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const getGuruIndex = (name: string) => {
      const target = norm(name);
      const idx = guruList.findIndex(g => {
        const gn = norm(g);
        return gn === target || gn.includes(target) || target.includes(gn);
      });
      return idx !== -1 ? idx : 9999;
    };

    const allGurus = Array.from(new Set([...guruList, ...guruListRekap]))
      .map(g => (g || '').trim().replace(/\s+/g, ' '))
      .filter(Boolean)
      .sort((a, b) => {
        const idxA = getGuruIndex(a);
        const idxB = getGuruIndex(b);
        if (idxA !== idxB) return idxA - idxB;
        return a.localeCompare(b, 'id');
      });

    const defaultGuru = targetGuruParam || (isAdmin ? (filterGuruRekap || '') : currentUsername);
    const now = new Date();
    const defaultFrom = filterFrom || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const defaultTo = filterTo || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const { value: formValues } = await Swal.fire({
      title: 'Export Rincian Jurnal Guru',
      width: 540,
      html: `
        <div style="text-align: left; font-size: 0.88rem;">
          <p style="margin: 0 0 14px; color: #64748b; font-size: 0.82rem; line-height: 1.4;">
            Pilih nama guru dan rentang tanggal untuk mengunduh <strong>rincian jadwal KBM lengkap</strong> (hari, tanggal, jam ke, durasi jam, kelas, mata pelajaran, dan materi pembahasan) dalam format <strong>Excel (.xlsx)</strong>.
          </p>
          <div style="margin-bottom: 12px;">
            <label style="display: block; font-weight: 700; margin-bottom: 4px; color: #334155;">Pilih Guru:</label>
            ${isAdmin ? `
              <input id="swal-rg-guru" list="swal-rg-guru-list" value="${defaultGuru}" placeholder="Ketik atau pilih nama guru..." style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1.5px solid #7c3aed; font-size: 0.9rem; box-sizing: border-box; background: #faf5ff; color: #6b21a8; font-weight: 700;" />
              <datalist id="swal-rg-guru-list">
                ${allGurus.map(g => `<option value="${g}"></option>`).join('')}
              </datalist>
            ` : `
              <input id="swal-rg-guru" type="text" value="${currentUsername}" readonly style="width: 100%; padding: 8px 12px; border-radius: 8px; border: 1.5px solid #cbd5e1; font-size: 0.9rem; box-sizing: border-box; background: #f1f5f9; color: #475569; font-weight: 700; cursor: not-allowed;" />
            `}
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px;">
            <div>
              <label style="display: block; font-weight: 700; margin-bottom: 4px; color: #334155;">Dari Tanggal:</label>
              <input id="swal-rg-from" type="date" value="${defaultFrom}" style="width: 100%; padding: 8px 10px; border-radius: 8px; border: 1.5px solid #cbd5e1; font-size: 0.88rem; box-sizing: border-box;" />
            </div>
            <div>
              <label style="display: block; font-weight: 700; margin-bottom: 4px; color: #334155;">Sampai Tanggal:</label>
              <input id="swal-rg-to" type="date" value="${defaultTo}" style="width: 100%; padding: 8px 10px; border-radius: 8px; border: 1.5px solid #cbd5e1; font-size: 0.88rem; box-sizing: border-box;" />
            </div>
          </div>
          <div style="margin-bottom: 12px;">
            <label style="display: block; font-weight: 700; margin-bottom: 4px; color: #334155;">Kategori Mata Pelajaran:</label>
            <select id="swal-rg-kategori" style="width: 100%; padding: 8px 10px; border-radius: 8px; border: 1.5px solid #cbd5e1; font-size: 0.88rem; box-sizing: border-box; background: white;">
              <option value="semua">Semua Mata Pelajaran (Reguler & Proksus)</option>
              <option value="reguler">Hanya Mapel Reguler (di luar Proksus)</option>
              <option value="proksus">Hanya Program Khusus (Proksus)</option>
            </select>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonColor: '#7c3aed',
      cancelButtonColor: '#94a3b8',
      confirmButtonText: '<i class="fas fa-file-excel" style="margin-right: 6px;"></i> Unduh Excel',
      cancelButtonText: 'Batal',
      preConfirm: () => {
        const g = (document.getElementById('swal-rg-guru') as HTMLInputElement)?.value.trim();
        const f = (document.getElementById('swal-rg-from') as HTMLInputElement)?.value;
        const t = (document.getElementById('swal-rg-to') as HTMLInputElement)?.value;
        const k = (document.getElementById('swal-rg-kategori') as HTMLSelectElement)?.value || 'semua';

        if (!g) {
          Swal.showValidationMessage('Nama guru wajib dipilih atau diisi!');
          return false;
        }
        if (!f || !t) {
          Swal.showValidationMessage('Rentang tanggal (Dari & Sampai) harus ditentukan!');
          return false;
        }
        if (f > t) {
          Swal.showValidationMessage('Tanggal Mulai tidak boleh melewati Tanggal Selesai!');
          return false;
        }
        return { guru: g, from: f, to: t, kategori: k };
      }
    });

    if (!formValues) return;

    const { guru: targetGuru, from: targetFrom, to: targetTo, kategori: targetKategori } = formValues;

    Swal.fire({
      title: 'Menyiapkan Data Excel...',
      html: `Mengambil rincian jurnal untuk <b>${targetGuru}</b>...`,
      allowOutsideClick: false,
      didOpen: () => {
        Swal.showLoading();
      }
    });

    try {
      const res = await fetch(`/api/jurnal?from=${targetFrom}&to=${targetTo}`);
      const json = await res.json();
      if (!json.success || !Array.isArray(json.data)) {
        Swal.fire('Gagal', 'Tidak dapat mengambil data jurnal.', 'error');
        return;
      }

      const norm = (s: string) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const targetNorm = norm(targetGuru);

      let matched = json.data.filter((r: any) => {
        const gNorm = norm(r.namaGuru);
        return gNorm === targetNorm || gNorm.includes(targetNorm) || targetNorm.includes(gNorm);
      });

      if (targetKategori === 'reguler') {
        matched = matched.filter((r: any) => {
          const m = (r.mapel || '').toLowerCase();
          return !m.includes('program khusus') && !m.includes('proksus');
        });
      } else if (targetKategori === 'proksus') {
        matched = matched.filter((r: any) => {
          const m = (r.mapel || '').toLowerCase();
          return m.includes('program khusus') || m.includes('proksus');
        });
      }

      matched.sort((a: any, b: any) => {
        if (a.tanggal !== b.tanggal) return a.tanggal.localeCompare(b.tanggal);
        const jamA = parseInt((a.jamKe || '').split(',')[0], 10) || 0;
        const jamB = parseInt((b.jamKe || '').split(',')[0], 10) || 0;
        return jamA - jamB;
      });

      const countJam = (jamKe: string) => {
        if (!jamKe) return 1;
        return jamKe.split(',').map((s: string) => s.trim()).filter(Boolean).length;
      };

      let totalJamReguler = 0;
      let totalJamProksus = 0;

      matched.forEach((r: any) => {
        const j = countJam(r.jamKe || '');
        const m = (r.mapel || '').toLowerCase();
        if (m.includes('program khusus') || m.includes('proksus')) {
          totalJamProksus += j;
        } else {
          totalJamReguler += j;
        }
      });

      const totalJamSemua = totalJamReguler + totalJamProksus;

      const formatTglIndo = (str: string) => {
        if (!str) return '-';
        try {
          const [yStr, mStr, dStr] = str.split('-');
          if (yStr && mStr && dStr) {
            const d = new Date(parseInt(yStr, 10), parseInt(mStr, 10) - 1, parseInt(dStr, 10));
            return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
          }
          const d = new Date(str);
          return isNaN(d.getTime()) ? str : d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
        } catch {
          return str;
        }
      };

      const periodeText = `${formatTglIndo(targetFrom)} s.d. ${formatTglIndo(targetTo)}`;
      const cetakText = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });

      const aoa: any[][] = [
        ['RINCIAN JURNAL MENGAJAR GURU'],
        ['MTs ALMAARIF 01 SINGOSARI'],
        [`Nama Guru   : ${targetGuru}`],
        [`Periode     : ${periodeText}`],
        [`Kategori    : ${targetKategori === 'reguler' ? 'Hanya Mapel Reguler' : targetKategori === 'proksus' ? 'Hanya Program Khusus' : 'Semua Mapel'}`],
        [`Dicetak     : ${cetakText}`],
        [],
        ['No', 'Hari', 'Tanggal', 'Jam Ke', 'Durasi (Jam)', 'Kelas', 'Mata Pelajaran', 'Materi Pembahasan']
      ];

      if (matched.length === 0) {
        aoa.push(['-', '-', '-', '-', 0, '-', '-', 'Tidak ada data jurnal mengajar pada periode ini']);
      }

      matched.forEach((r: any, idx: number) => {
        let hari = '-';
        let tglFmt = r.tanggal || '-';
        if (r.tanggal) {
          try {
            const [yStr, mStr, dStr] = r.tanggal.split('-');
            if (yStr && mStr && dStr) {
              const d = new Date(parseInt(yStr, 10), parseInt(mStr, 10) - 1, parseInt(dStr, 10));
              hari = d.toLocaleDateString('id-ID', { weekday: 'long' });
              tglFmt = d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' });
            } else {
              const d = new Date(r.tanggal);
              if (!isNaN(d.getTime())) {
                hari = d.toLocaleDateString('id-ID', { weekday: 'long' });
                tglFmt = d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' });
              }
            }
          } catch {}
        }
        const durasi = countJam(r.jamKe || '');
        const mapelText = r.isGuruPengganti
          ? `${r.mapel || '-'} [Inval: Menggantikan ${r.guruDigantikan || 'Guru Lain'}]`
          : (r.mapel || '-');
        aoa.push([
          idx + 1,
          hari,
          tglFmt,
          r.jamKe ? `Jam ${r.jamKe}` : '-',
          durasi,
          r.kelas || '-',
          mapelText,
          r.materi || '-'
        ]);
      });

      aoa.push([]);
      aoa.push(['RINGKASAN JAM MENGAJAR:']);
      aoa.push(['Total Pertemuan / KBM', '', '', '', matched.length, 'entri']);
      if (targetKategori !== 'proksus') {
        aoa.push(['Total Jam Mengajar Reguler', '', '', '', totalJamReguler, 'Jam']);
      }
      if (targetKategori !== 'reguler' && (totalJamProksus > 0 || targetKategori === 'proksus')) {
        aoa.push(['Total Jam Program Khusus (Proksus)', '', '', '', totalJamProksus, 'Jam']);
      }
      aoa.push(['TOTAL KESELURUHAN JAM', '', '', '', totalJamSemua, 'Jam']);

      aoa.push([]);
      aoa.push([]);
      aoa.push(['', '', 'Mengetahui,', '', '', '', '', `Singosari, ${cetakText}`]);
      aoa.push(['', '', 'Kepala Madrasah / Kepala TU,', '', '', '', '', 'Guru Pengajar,']);
      aoa.push([]);
      aoa.push([]);
      aoa.push([]);
      aoa.push(['', '', '( __________________________ )', '', '', '', '', `( ${targetGuru} )`]);

      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [
        { wch: 5 },
        { wch: 10 },
        { wch: 14 },
        { wch: 12 },
        { wch: 14 },
        { wch: 10 },
        { wch: 28 },
        { wch: 65 }
      ];

      const wb = XLSX.utils.book_new();
      const safeSheetName = (targetGuru || 'Guru').replace(/[\\/?*\[\]:]/g, ' ').trim().slice(0, 31);
      XLSX.utils.book_append_sheet(wb, ws, safeSheetName || 'Rincian Jurnal');

      const safeFileName = `Rincian_Jurnal_${targetGuru.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '_')}_${targetFrom}_sd_${targetTo}.xlsx`;
      XLSX.writeFile(wb, safeFileName);
      Swal.close();

      Swal.fire({
        icon: 'success',
        title: 'Berhasil Diexport!',
        html: `File <b>${safeFileName}</b> berhasil diunduh.<br><span style="font-size:0.85rem;color:#64748b;">(${matched.length} KBM, Total ${totalJamSemua} Jam)</span>`,
        timer: 3000,
        showConfirmButton: true,
        confirmButtonColor: '#7c3aed'
      });
    } catch (err: any) {
      Swal.fire('Error', 'Gagal membuat file Excel: ' + err.message, 'error');
    }
  };

  const handleExportRincianJurnalModal = async () => {
    const defaultKelas = filterKelasRekap || '';
    const defaultGuru = isAdmin ? (filterGuruRekap || '') : currentUsername;
    const now = new Date();
    const defaultMonth = (filterFrom ? filterFrom.slice(0, 7) : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);

    const escHtml = (val: string) =>
      String(val || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const classSource = (kelasListRekap.length > 0 ? kelasListRekap : kelasList.length > 0 ? kelasList : ['7A', '7B', '7C', '7D', '7E', '7F', '7G', '7H', '7I', '8A', '8B', '8C', '8D', '8E', '8F', '8G', '8H', '8I', '9A', '9B', '9C', '9D', '9E', '9F', '9G', '9H']).slice().sort();

    const norm = (s: string) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const cleanMasterGurus = guruList.map(g => (g || '').trim().replace(/\s+/g, ' ')).filter(Boolean);
    const guruSource = isAdmin
      ? Array.from(new Set([...cleanMasterGurus, ...guruListRekap.map(g => (g || '').trim().replace(/\s+/g, ' ')).filter(Boolean)]))
          .sort((a, b) => {
            const idxA = cleanMasterGurus.findIndex(g => norm(g) === norm(a));
            const idxB = cleanMasterGurus.findIndex(g => norm(g) === norm(b));
            const rA = idxA !== -1 ? idxA : 9999;
            const rB = idxB !== -1 ? idxB : 9999;
            if (rA !== rB) return rA - rB;
            return a.localeCompare(b, 'id');
          })
      : (currentUsername ? [currentUsername] : []);

    const initialMode: 'kelas' | 'guru' = !isAdmin || (Boolean(filterGuruRekap) && !filterKelasRekap) ? 'guru' : 'kelas';

    const checkboxesHtml = classSource.map((k: string) => {
      const isChecked = defaultKelas ? (k === defaultKelas) : true;
      return `
        <label style="display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 6px; cursor: pointer; font-size: 0.82rem; font-weight: 700; color: #1e293b; user-select: none;">
          <input type="checkbox" class="swal-jurnal-cb" value="${escHtml(k)}" ${isChecked ? 'checked' : ''} style="cursor: pointer; width: 15px; height: 15px; accent-color: #0284c7;" />
          <span>${escHtml(k)}</span>
        </label>
      `;
    }).join('');

    const guruCheckboxesHtml = guruSource.map((g: string) => {
      const isChecked = defaultGuru ? (norm(g) === norm(defaultGuru)) : true;
      return `
        <label class="swal-guru-item" data-name="${escHtml(g.toLowerCase())}" style="display: flex; align-items: center; gap: 8px; padding: 6px 8px; background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 6px; cursor: pointer; font-size: 0.8rem; font-weight: 600; color: #1e293b; user-select: none;">
          <input type="checkbox" class="swal-jurnal-guru-cb" value="${escHtml(g)}" ${isChecked ? 'checked' : ''} ${!isAdmin ? 'disabled' : ''} style="cursor: pointer; width: 15px; height: 15px; accent-color: #7c3aed; flex-shrink: 0;" />
          <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escHtml(g)}</span>
        </label>
      `;
    }).join('');

    const { value: formValues, isDenied } = await Swal.fire({
      title: 'Export Rincian Jurnal Mengajar',
      width: 620,
      html: `
        <div style="text-align: left; font-size: 0.88rem;">
          <p style="margin: 0 0 12px; color: #64748b; font-size: 0.82rem; line-height: 1.4;">
            Pilih mode <strong>Per Kelas</strong> atau <strong>Per Guru</strong> serta bulan untuk mengunduh rincian jadwal KBM harian dalam format <strong>Excel (.xlsx)</strong> atau <strong>Cetak PDF Landscape</strong>.
          </p>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px;">
            <button type="button" id="swal-mode-kelas" style="padding: 9px 12px; border-radius: 8px; border: 2px solid ${initialMode === 'kelas' ? '#0284c7' : '#cbd5e1'}; background: ${initialMode === 'kelas' ? '#e0f2fe' : '#ffffff'}; color: ${initialMode === 'kelas' ? '#0369a1' : '#475569'}; font-weight: 700; font-size: 0.86rem; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
              <i class="fas fa-chalkboard"></i> Per Kelas
            </button>
            <button type="button" id="swal-mode-guru" style="padding: 9px 12px; border-radius: 8px; border: 2px solid ${initialMode === 'guru' ? '#7c3aed' : '#cbd5e1'}; background: ${initialMode === 'guru' ? '#f3e8ff' : '#ffffff'}; color: ${initialMode === 'guru' ? '#6d28d9' : '#475569'}; font-weight: 700; font-size: 0.86rem; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
              <i class="fas fa-chalkboard-teacher"></i> Per Guru
            </button>
            <input type="hidden" id="swal-jurnal-mode" value="${initialMode}" />
          </div>
          <div style="margin-bottom: 12px;">
            <label style="display: block; font-weight: 700; margin-bottom: 4px; color: #334155;">Pilih Bulan & Tahun:</label>
            <input id="swal-jurnal-bulan" type="month" value="${defaultMonth}" style="width: 100%; padding: 8px 10px; border-radius: 8px; border: 1.5px solid #0284c7; font-size: 0.9rem; box-sizing: border-box; background: #f0f9ff; color: #0369a1; font-weight: 700;" />
          </div>
          <div id="swal-panel-kelas" style="display: ${initialMode === 'kelas' ? 'block' : 'none'};">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <label style="font-weight: 700; color: #334155;">Pilih Kelas (<span id="swal-jurnal-count">0</span> terpilih):</label>
              <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                <button type="button" id="swal-j-btn-all" style="background: #0284c7; color: white; border: none; padding: 2px 7px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Semua</button>
                <button type="button" id="swal-j-btn-7" style="background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Kls 7</button>
                <button type="button" id="swal-j-btn-8" style="background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Kls 8</button>
                <button type="button" id="swal-j-btn-9" style="background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Kls 9</button>
                <button type="button" id="swal-j-btn-clear" style="background: #fee2e2; color: #dc2626; border: 1px solid #fecaca; padding: 2px 6px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Reset</button>
              </div>
            </div>
            <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; max-height: 190px; overflow-y: auto; padding: 8px; border: 1.5px solid #cbd5e1; border-radius: 8px; background: #f8fafc;">
              ${checkboxesHtml}
            </div>
          </div>
          <div id="swal-panel-guru" style="display: ${initialMode === 'guru' ? 'block' : 'none'};">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; gap: 6px; flex-wrap: wrap;">
              <label style="font-weight: 700; color: #334155;">Pilih Guru (<span id="swal-jurnal-guru-count">0</span> terpilih):</label>
              ${isAdmin ? `
                <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                  <button type="button" id="swal-jg-btn-all" style="background: #7c3aed; color: white; border: none; padding: 2px 8px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Semua Guru</button>
                  <button type="button" id="swal-jg-btn-clear" style="background: #fee2e2; color: #dc2626; border: 1px solid #fecaca; padding: 2px 7px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Reset</button>
                </div>
              ` : ''}
            </div>
            ${isAdmin ? `
              <input id="swal-jg-search" type="text" placeholder="Cari nama guru..." style="width: 100%; padding: 7px 10px; border-radius: 7px; border: 1.5px solid #cbd5e1; font-size: 0.82rem; box-sizing: border-box; margin-bottom: 6px;" />
            ` : ''}
            <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; max-height: 190px; overflow-y: auto; padding: 8px; border: 1.5px solid #cbd5e1; border-radius: 8px; background: #f8fafc;">
              ${guruCheckboxesHtml}
            </div>
          </div>
        </div>
      `,
      didOpen: () => {
        const modeInput = document.getElementById('swal-jurnal-mode') as HTMLInputElement | null;
        const btnKelas = document.getElementById('swal-mode-kelas') as HTMLButtonElement | null;
        const btnGuru = document.getElementById('swal-mode-guru') as HTMLButtonElement | null;
        const panelKelas = document.getElementById('swal-panel-kelas');
        const panelGuru = document.getElementById('swal-panel-guru');

        const setMode = (m: 'kelas' | 'guru') => {
          if (modeInput) modeInput.value = m;
          if (panelKelas) panelKelas.style.display = m === 'kelas' ? 'block' : 'none';
          if (panelGuru) panelGuru.style.display = m === 'guru' ? 'block' : 'none';
          if (btnKelas) {
            btnKelas.style.borderColor = m === 'kelas' ? '#0284c7' : '#cbd5e1';
            btnKelas.style.background = m === 'kelas' ? '#e0f2fe' : '#ffffff';
            btnKelas.style.color = m === 'kelas' ? '#0369a1' : '#475569';
          }
          if (btnGuru) {
            btnGuru.style.borderColor = m === 'guru' ? '#7c3aed' : '#cbd5e1';
            btnGuru.style.background = m === 'guru' ? '#f3e8ff' : '#ffffff';
            btnGuru.style.color = m === 'guru' ? '#6d28d9' : '#475569';
          }
        };

        btnKelas?.addEventListener('click', () => setMode('kelas'));
        btnGuru?.addEventListener('click', () => setMode('guru'));

        const updateCount = () => {
          const checked = document.querySelectorAll('.swal-jurnal-cb:checked');
          const counter = document.getElementById('swal-jurnal-count');
          if (counter) counter.innerText = String(checked.length);
        };
        const updateGuruCount = () => {
          const checked = document.querySelectorAll('.swal-jurnal-guru-cb:checked');
          const counter = document.getElementById('swal-jurnal-guru-count');
          if (counter) counter.innerText = String(checked.length);
        };
        updateCount();
        updateGuruCount();

        document.querySelectorAll('.swal-jurnal-cb').forEach(cb => {
          cb.addEventListener('change', updateCount);
        });
        document.querySelectorAll('.swal-jurnal-guru-cb').forEach(cb => {
          cb.addEventListener('change', updateGuruCount);
        });

        document.getElementById('swal-j-btn-all')?.addEventListener('click', () => {
          document.querySelectorAll('.swal-jurnal-cb').forEach(cb => ((cb as HTMLInputElement).checked = true));
          updateCount();
        });
        document.getElementById('swal-j-btn-clear')?.addEventListener('click', () => {
          document.querySelectorAll('.swal-jurnal-cb').forEach(cb => ((cb as HTMLInputElement).checked = false));
          updateCount();
        });
        document.getElementById('swal-j-btn-7')?.addEventListener('click', () => {
          document.querySelectorAll('.swal-jurnal-cb').forEach(cb => {
            const input = cb as HTMLInputElement;
            if (input.value.startsWith('7')) input.checked = true;
          });
          updateCount();
        });
        document.getElementById('swal-j-btn-8')?.addEventListener('click', () => {
          document.querySelectorAll('.swal-jurnal-cb').forEach(cb => {
            const input = cb as HTMLInputElement;
            if (input.value.startsWith('8')) input.checked = true;
          });
          updateCount();
        });
        document.getElementById('swal-j-btn-9')?.addEventListener('click', () => {
          document.querySelectorAll('.swal-jurnal-cb').forEach(cb => {
            const input = cb as HTMLInputElement;
            if (input.value.startsWith('9')) input.checked = true;
          });
          updateCount();
        });

        document.getElementById('swal-jg-btn-all')?.addEventListener('click', () => {
          document.querySelectorAll('.swal-jurnal-guru-cb').forEach(cb => ((cb as HTMLInputElement).checked = true));
          updateGuruCount();
        });
        document.getElementById('swal-jg-btn-clear')?.addEventListener('click', () => {
          document.querySelectorAll('.swal-jurnal-guru-cb').forEach(cb => ((cb as HTMLInputElement).checked = false));
          updateGuruCount();
        });
        document.getElementById('swal-jg-search')?.addEventListener('input', (e) => {
          const q = ((e.target as HTMLInputElement).value || '').toLowerCase().trim();
          document.querySelectorAll('.swal-guru-item').forEach(el => {
            const item = el as HTMLElement;
            const nm = item.getAttribute('data-name') || '';
            item.style.display = !q || nm.includes(q) ? 'flex' : 'none';
          });
        });
      },
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonColor: '#16a34a',
      denyButtonColor: '#dc2626',
      confirmButtonText: '<i class="fas fa-file-excel" style="margin-right: 6px;"></i> Export Excel',
      denyButtonText: '<i class="fas fa-file-pdf" style="margin-right: 6px;"></i> Cetak PDF',
      cancelButtonText: 'Batal',
      preConfirm: () => {
        const mode = ((document.getElementById('swal-jurnal-mode') as HTMLInputElement)?.value || 'kelas') as 'kelas' | 'guru';
        const b = (document.getElementById('swal-jurnal-bulan') as HTMLInputElement)?.value;
        if (!b) {
          Swal.showValidationMessage('Mohon tentukan Bulan & Tahun!');
          return false;
        }
        if (mode === 'guru') {
          const checkedGurus = Array.from(document.querySelectorAll('.swal-jurnal-guru-cb:checked')) as HTMLInputElement[];
          if (checkedGurus.length === 0) {
            Swal.showValidationMessage('Mohon centang minimal 1 guru!');
            return false;
          }
          const isAllGurus = isAdmin && checkedGurus.length === guruSource.length && guruSource.length > 1;
          return { mode: 'guru', gurus: checkedGurus.map(cb => cb.value), isAllGurus, bulan: b, action: 'excel' };
        }
        const checked = Array.from(document.querySelectorAll('.swal-jurnal-cb:checked')) as HTMLInputElement[];
        if (checked.length === 0) {
          Swal.showValidationMessage('Mohon centang minimal 1 kelas!');
          return false;
        }
        const classes = checked.map(cb => cb.value).join(',');
        return { mode: 'kelas', kelas: classes, bulan: b, action: 'excel' };
      },
      preDeny: () => {
        const mode = ((document.getElementById('swal-jurnal-mode') as HTMLInputElement)?.value || 'kelas') as 'kelas' | 'guru';
        const b = (document.getElementById('swal-jurnal-bulan') as HTMLInputElement)?.value;
        if (!b) {
          Swal.showValidationMessage('Mohon tentukan Bulan & Tahun!');
          return false;
        }
        if (mode === 'guru') {
          const checkedGurus = Array.from(document.querySelectorAll('.swal-jurnal-guru-cb:checked')) as HTMLInputElement[];
          if (checkedGurus.length === 0) {
            Swal.showValidationMessage('Mohon centang minimal 1 guru!');
            return false;
          }
          const isAllGurus = isAdmin && checkedGurus.length === guruSource.length && guruSource.length > 1;
          return { mode: 'guru', gurus: checkedGurus.map(cb => cb.value), isAllGurus, bulan: b, action: 'pdf' };
        }
        const checked = Array.from(document.querySelectorAll('.swal-jurnal-cb:checked')) as HTMLInputElement[];
        if (checked.length === 0) {
          Swal.showValidationMessage('Mohon centang minimal 1 kelas!');
          return false;
        }
        const classes = checked.map(cb => cb.value).join(',');
        return { mode: 'kelas', kelas: classes, bulan: b, action: 'pdf' };
      }
    });

    const actionData = isDenied ? (formValues || null) : formValues;
    if (!actionData) return;

    const { mode: selectedMode, kelas: targetKelas, gurus: targetGurus, isAllGurus, bulan: targetBulan, action } = actionData;

    if (action === 'pdf') {
      if (selectedMode === 'guru') {
        const guruQuery = isAllGurus ? 'ALL' : (targetGurus as string[]).join('||');
        window.open(`/presensi/cetak-jurnal?mode=guru&guru=${encodeURIComponent(guruQuery)}&bulan=${encodeURIComponent(targetBulan)}`, '_blank');
      } else {
        window.open(`/presensi/cetak-jurnal?mode=kelas&kelas=${encodeURIComponent(targetKelas)}&bulan=${encodeURIComponent(targetBulan)}`, '_blank');
      }
      return;
    }

    if (action === 'excel') {
      Swal.fire({
        title: 'Menyiapkan Data Excel...',
        html: selectedMode === 'guru'
          ? 'Mengambil rincian jurnal mengajar guru terpilih...'
          : 'Mengambil rincian jurnal mengajar kelas terpilih...',
        allowOutsideClick: false,
        didOpen: () => {
          Swal.showLoading();
        }
      });

      try {
        const parts = targetBulan.split('-');
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        const dCount = new Date(y, m, 0).getDate();
        const startDate = `${y}-${String(m).padStart(2, '0')}-01`;
        const endDate = `${y}-${String(m).padStart(2, '0')}-${String(dCount).padStart(2, '0')}`;

        const res = await fetch(`/api/jurnal?from=${startDate}&to=${endDate}`);
        const json = await res.json();
        if (!json.success || !Array.isArray(json.data)) {
          Swal.fire('Gagal', 'Tidak dapat mengambil data jurnal.', 'error');
          return;
        }

        const monthNames = [
          'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
          'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
        ];
        const mName = monthNames[m - 1] || targetBulan;
        const wb = XLSX.utils.book_new();

        if (selectedMode === 'guru') {
          const chosenGurus: string[] = Array.isArray(targetGurus) ? targetGurus : [];
          const countJam = (jamKe: string) => {
            if (!jamKe) return 1;
            return jamKe.split(',').map((s: string) => s.trim()).filter(Boolean).length;
          };

          const matchRecordToGuru = (recGuru: string, target: string) => {
            const rg = norm(recGuru);
            const tg = norm(target);
            if (!rg || !tg) return false;
            if (rg === tg) return true;
            // Hindari cocok parsial jika nama target cocok ke lebih dari 1 guru di daftar
            const candidates = chosenGurus.filter(g => {
              const ng = norm(g);
              return ng === rg || ng.includes(rg) || rg.includes(ng);
            });
            return candidates.length === 1 && norm(candidates[0]) === tg;
          };

          const usedSheetNames = new Set<string>();
          const makeUniqueSheetName = (raw: string) => {
            const base = (raw || 'Guru').replace(/[\\/?*\[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Guru';
            if (!usedSheetNames.has(base.toLowerCase())) {
              usedSheetNames.add(base.toLowerCase());
              return base;
            }
            for (let n = 2; n < 999; n++) {
              const suffix = ` (${n})`;
              const candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
              if (!usedSheetNames.has(candidate.toLowerCase())) {
                usedSheetNames.add(candidate.toLowerCase());
                return candidate;
              }
            }
            return base;
          };

          const buildGuruSheet = (items: any[], guruName?: string) => {
            const aoa: any[][] = [
              ['RINCIAN JURNAL MENGAJAR GURU'],
              ['MTs ALMAARIF 01 SINGOSARI'],
              [guruName ? `Guru: ${guruName}  |  Periode: ${mName} ${y}` : `Semua Guru Terpilih (${chosenGurus.length} Guru)  |  Periode: ${mName} ${y}`],
              [],
              guruName
                ? ['No', 'Hari', 'Tanggal', 'Jam Ke', 'Durasi (Jam)', 'Kelas', 'Mata Pelajaran', 'Materi Pembahasan']
                : ['No', 'Guru Pengajar', 'Hari', 'Tanggal', 'Jam Ke', 'Durasi (Jam)', 'Kelas', 'Mata Pelajaran', 'Materi Pembahasan']
            ];

            let totalReguler = 0;
            let totalProksus = 0;

            if (items.length === 0) {
              aoa.push(
                guruName
                  ? ['-', '-', '-', '-', 0, '-', '-', 'Tidak ada data jurnal mengajar pada periode ini']
                  : ['-', '-', '-', '-', '-', 0, '-', '-', 'Tidak ada data jurnal mengajar pada periode ini']
              );
            } else {
              items.forEach((r, idx) => {
                let hari = '-';
                let tglFmt = r.tanggal || '-';
                if (r.tanggal) {
                  try {
                    const [ys, ms, ds] = r.tanggal.split('-');
                    const d = (ys && ms && ds)
                      ? new Date(parseInt(ys, 10), parseInt(ms, 10) - 1, parseInt(ds, 10))
                      : new Date(r.tanggal);
                    if (!isNaN(d.getTime())) {
                      hari = d.toLocaleDateString('id-ID', { weekday: 'long' });
                      tglFmt = d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' });
                    }
                  } catch {}
                }
                const durasi = countJam(r.jamKe || '');
                const mLow = (r.mapel || '').toLowerCase();
                if (mLow.includes('program khusus') || mLow.includes('proksus')) totalProksus += durasi;
                else totalReguler += durasi;

                const mapelText = r.isGuruPengganti
                  ? `${r.mapel || '-'} [Inval: Menggantikan ${r.guruDigantikan || 'Guru Lain'}]`
                  : (r.mapel || '-');

                if (guruName) {
                  aoa.push([idx + 1, hari, tglFmt, r.jamKe ? `Jam ${r.jamKe}` : '-', durasi, r.kelas || '-', mapelText, r.materi || '-']);
                } else {
                  aoa.push([idx + 1, r._canonicalGuru || r.namaGuru || '-', hari, tglFmt, r.jamKe ? `Jam ${r.jamKe}` : '-', durasi, r.kelas || '-', mapelText, r.materi || '-']);
                }
              });
            }

            aoa.push([]);
            if (guruName) {
              aoa.push(['Total Pertemuan / KBM', '', '', '', items.length, 'entri']);
              aoa.push(['Total Jam Reguler', '', '', '', totalReguler, 'Jam']);
              aoa.push(['Total Jam Program Khusus', '', '', '', totalProksus, 'Jam']);
              aoa.push(['TOTAL KESELURUHAN JAM', '', '', '', totalReguler + totalProksus, 'Jam']);
            } else {
              aoa.push(['TOTAL KESELURUHAN JAM', '', '', '', '', totalReguler + totalProksus, 'Jam']);
            }

            const ws = XLSX.utils.aoa_to_sheet(aoa);
            ws['!cols'] = guruName
              ? [{ wch: 5 }, { wch: 11 }, { wch: 12 }, { wch: 12 }, { wch: 13 }, { wch: 10 }, { wch: 28 }, { wch: 62 }]
              : [{ wch: 5 }, { wch: 32 }, { wch: 11 }, { wch: 12 }, { wch: 12 }, { wch: 13 }, { wch: 10 }, { wch: 28 }, { wch: 60 }];
            return ws;
          };

          const guruBuckets = chosenGurus.map(g => {
            const gItems = json.data
              .filter((r: any) => matchRecordToGuru(r.namaGuru || '', g))
              .sort((a: any, b: any) => {
                if (a.tanggal !== b.tanggal) return a.tanggal.localeCompare(b.tanggal);
                const jamA = parseInt((a.jamKe || '').split(',')[0], 10) || 0;
                const jamB = parseInt((b.jamKe || '').split(',')[0], 10) || 0;
                return jamA - jamB;
              })
              .map((r: any) => ({ ...r, _canonicalGuru: g }));
            return { guru: g, items: gItems };
          });

          if (chosenGurus.length > 1) {
            const allMasterItems = guruBuckets.flatMap(b => b.items);
            const masterWs = buildGuruSheet(allMasterItems);
            XLSX.utils.book_append_sheet(wb, masterWs, makeUniqueSheetName('Semua Guru'));

            // Sheet ringkasan jam per guru (termasuk yang 0 jam)
            const ringkasanAoa: any[][] = [
              ['RINGKASAN RINCIAN JAM MENGAJAR PER GURU'],
              [`Periode: ${mName} ${y}`],
              [],
              ['No', 'Nama Guru', 'Total Pertemuan', 'Jam Reguler', 'Jam Proksus', 'Total Jam']
            ];
            guruBuckets.forEach((b, idx) => {
              let reg = 0;
              let prk = 0;
              b.items.forEach((r: any) => {
                const j = countJam(r.jamKe || '');
                const ml = (r.mapel || '').toLowerCase();
                if (ml.includes('program khusus') || ml.includes('proksus')) prk += j;
                else reg += j;
              });
              ringkasanAoa.push([idx + 1, b.guru, b.items.length, reg, prk, reg + prk]);
            });
            const ringkasanWs = XLSX.utils.aoa_to_sheet(ringkasanAoa);
            ringkasanWs['!cols'] = [{ wch: 5 }, { wch: 38 }, { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 14 }];
            XLSX.utils.book_append_sheet(wb, ringkasanWs, makeUniqueSheetName('Ringkasan Guru'));
          }

          guruBuckets.forEach(b => {
            const ws = buildGuruSheet(b.items, b.guru);
            XLSX.utils.book_append_sheet(wb, ws, makeUniqueSheetName(b.guru));
          });

          const fileName = chosenGurus.length === 1
            ? `Rincian_Jurnal_Guru_${chosenGurus[0].replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '_')}_${targetBulan}.xlsx`
            : `Rincian_Jurnal_${chosenGurus.length}_Guru_${targetBulan}.xlsx`;

          XLSX.writeFile(wb, fileName);
          Swal.close();
          return;
        }

        const chosenClasses = targetKelas.split(',').map((c: string) => c.trim().toUpperCase());
        const filteredRecords = json.data
          .filter((r: any) => {
            const rk = (r.kelas || '').trim().toUpperCase();
            return chosenClasses.includes(rk) || chosenClasses.includes(rk.replace(/[^A-Z0-9]/g, ''));
          })
          .sort((a: any, b: any) => {
            if (a.kelas !== b.kelas) return a.kelas.localeCompare(b.kelas);
            if (a.tanggal !== b.tanggal) return a.tanggal.localeCompare(b.tanggal);
            const jamA = parseInt((a.jamKe || '').split(',')[0], 10) || 0;
            const jamB = parseInt((b.jamKe || '').split(',')[0], 10) || 0;
            return jamA - jamB;
          });

        if (filteredRecords.length === 0) {
          Swal.fire('Info', `Tidak ada data jurnal pada kelas terpilih untuk bulan ${targetBulan}.`, 'info');
          return;
        }

        const buildSheetAoa = (items: any[], titleKelas?: string) => {
          const aoa: any[][] = [
            ['RINCIAN JURNAL MENGAJAR HARIAN'],
            ['MTs ALMAARIF 01 SINGOSARI'],
            [titleKelas ? `Kelas: ${titleKelas}  |  Periode: ${mName} ${y}` : `Periode: ${mName} ${y}`],
            [],
            ['No', 'Kelas', 'Hari', 'Tanggal', 'Jam Ke', 'Mata Pelajaran', 'Guru Pengajar', 'Materi Pembahasan']
          ];

          items.forEach((r, idx) => {
            let hari = '-';
            let tglFmt = r.tanggal || '-';
            if (r.tanggal) {
              try {
                const d = new Date(r.tanggal);
                hari = d.toLocaleDateString('id-ID', { weekday: 'long' });
                tglFmt = d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' });
              } catch {}
            }
            const guruText = r.isGuruPengganti
              ? `${r.namaGuru || '-'} (Inval: Menggantikan ${r.guruDigantikan || 'Guru Lain'})`
              : (r.namaGuru || '-');
            aoa.push([
              idx + 1,
              r.kelas || '-',
              hari,
              tglFmt,
              r.jamKe ? `Jam ${r.jamKe}` : '-',
              r.mapel || '-',
              guruText,
              r.materi || '-'
            ]);
          });

          const ws = XLSX.utils.aoa_to_sheet(aoa);
          ws['!cols'] = [
            { wch: 5 }, { wch: 8 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 25 }, { wch: 32 }, { wch: 65 }
          ];
          return ws;
        };

        const masterWs = buildSheetAoa(filteredRecords);
        XLSX.utils.book_append_sheet(wb, masterWs, 'Semua Kelas');

        if (chosenClasses.length > 1) {
          chosenClasses.forEach((cls: string) => {
            const clsItems = filteredRecords.filter((r: any) => {
              const rk = (r.kelas || '').trim().toUpperCase();
              return rk === cls || rk.replace(/[^A-Z0-9]/g, '') === cls.replace(/[^A-Z0-9]/g, '');
            });
            if (clsItems.length > 0) {
              const ws = buildSheetAoa(clsItems, cls);
              XLSX.utils.book_append_sheet(wb, ws, cls.slice(0, 31));
            }
          });
        }

        const fileName = chosenClasses.length === 1
          ? `Rincian_Jurnal_${chosenClasses[0]}_${targetBulan}.xlsx`
          : `Rincian_Jurnal_${chosenClasses.length}_Kelas_${targetBulan}.xlsx`;

        XLSX.writeFile(wb, fileName);
        Swal.close();
      } catch (err: any) {
        Swal.fire('Error', 'Gagal membuat file Excel: ' + err.message, 'error');
      }
    }
  };

  const buildAllGuruJamRows = (entries: any[]) => {
    const countJam = (jamKe: string) => {
      if (!jamKe) return 1;
      return jamKe.split(',').map(s => s.trim()).filter(Boolean).length;
    };

    const norm = (s: string) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const cleanGuruList = guruList.map(g => (g || '').trim().replace(/\s+/g, ' ')).filter(Boolean);

    // Tentukan daftar guru dasar yang harus selalu tampil (meskipun 0 jam / pertemuan)
    const grouped: Record<string, number> = {};
    if (isAdmin && !filterGuruRekap) {
      for (const g of cleanGuruList) {
        if (grouped[g] === undefined) grouped[g] = 0;
      }
    } else {
      const singleTarget = (filterGuruRekap || currentUsername || '').trim().replace(/\s+/g, ' ');
      if (singleTarget) grouped[singleTarget] = 0;
    }

    const resolveCanonicalName = (rawName: string) => {
      const clean = (rawName || '').trim().replace(/\s+/g, ' ');
      if (!clean) return '';
      const target = norm(clean);

      // 1. Cocok persis dengan nama di daftar guru aktif
      const exactMatch = cleanGuruList.find(g => norm(g) === target);
      if (exactMatch) return exactMatch;

      // 2. Cocok parsial jika unik (1 kandidat) agar tidak muncul baris ganda
      const partialMatches = cleanGuruList.filter(g => {
        const gn = norm(g);
        return gn.includes(target) || target.includes(gn);
      });
      if (partialMatches.length === 1) return partialMatches[0];

      // 3. Cek apakah sudah ada di grouped (case-insensitive)
      const existingKey = Object.keys(grouped).find(k => norm(k) === target);
      if (existingKey) return existingKey;

      return clean;
    };

    for (const r of entries) {
      const canonical = resolveCanonicalName(r.namaGuru || '');
      if (!canonical) continue;
      grouped[canonical] = (grouped[canonical] || 0) + countJam(r.jamKe || '');
    }

    const getGuruIndex = (name: string) => {
      const target = norm(name);
      const exactIdx = cleanGuruList.findIndex(g => norm(g) === target);
      if (exactIdx !== -1) return exactIdx;
      const partialIdx = cleanGuruList.findIndex(g => {
        const gn = norm(g);
        return gn.includes(target) || target.includes(gn);
      });
      return partialIdx !== -1 ? partialIdx : 9999;
    };

    return Object.entries(grouped)
      .sort(([a], [b]) => {
        const idxA = getGuruIndex(a);
        const idxB = getGuruIndex(b);
        if (idxA !== idxB) return idxA - idxB;
        return a.localeCompare(b, 'id');
      })
      .map(([nama, jumlah], i) => [i + 1, nama, jumlah]);
  };

  const handleExportExcel = (filtered: any[]) => {
    const dataReguler = filtered.filter(r => {
      const mapelStr = (r.mapel || '').toLowerCase();
      return !mapelStr.includes('program khusus') && !mapelStr.includes('proksus');
    });

    const rows = buildAllGuruJamRows(dataReguler);

    const filterText = (filterFrom || filterTo) ? `${filterFrom ? filterFrom : 'Awal'} s.d. ${filterTo ? filterTo : 'Akhir'}` : 'Semua Tanggal';
    const cetakText = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });

    const aoa = [
      ['REKAP JAM MENGAJAR GURU'],
      [`Periode: ${filterText}`],
      [`Dicetak: ${cetakText}`],
      [],
      ['No', 'Nama Guru', 'Jumlah Jam Mengajar'],
      ...rows
    ];

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    // Set column widths
    ws['!cols'] = [{ wch: 5 }, { wch: 40 }, { wch: 22 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Jam Mengajar');
    const now = new Date().toLocaleDateString('id-ID').replace(/\//g, '-');
    XLSX.writeFile(wb, `Rekap_Jam_Mengajar_${now}.xlsx`);
  };

  const handleExportProksus = (filtered: any[]) => {
    const dataProksus = filtered.filter(
      r =>
        (r.mapel || '').toLowerCase().includes('program khusus') ||
        (r.mapel || '').toLowerCase().includes('proksus')
    );

    const rows = buildAllGuruJamRows(dataProksus);
    if (rows.length === 0) {
      Swal.fire('Info', 'Daftar guru belum tersedia untuk diexport.', 'info');
      return;
    }

    const filterText = (filterFrom || filterTo) ? `${filterFrom ? filterFrom : 'Awal'} s.d. ${filterTo ? filterTo : 'Akhir'}` : 'Semua Tanggal';
    const cetakText = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });

    const aoa = [
      ['REKAP JURNAL PROGRAM KHUSUS'],
      [`Periode: ${filterText}`],
      [`Dicetak: ${cetakText}`],
      [],
      ['No', 'Nama Guru', 'Total Jam / Pertemuan'],
      ...rows
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(aoa);
    worksheet['!cols'] = [
      { wch: 5 }, { wch: 40 }, { wch: 25 }
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekap Proksus');
    XLSX.writeFile(workbook, `Rekap_Jurnal_Program_Khusus.xlsx`);
  };

  const handleFixUnknown = async () => {
    const confirmResult = await Swal.fire({
      title: 'Fix Nama Guru Unknown?',
      html: 'Sistem akan mencoba mencocokkan data jurnal yang <b>Unknown</b> dengan jadwal mengajar.<br><br>Data di spreadsheet akan diperbarui otomatis jika ditemukan.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#7c3aed',
      cancelButtonColor: '#6b7280',
      confirmButtonText: 'Ya, Proses!',
      cancelButtonText: 'Batal'
    });
    if (!confirmResult.isConfirmed) return;

    setFixUnknownLoading(true);
    try {
      // Ambil data jadwal dulu dari client (hemat quota — tidak perlu buka 2 spreadsheet di server)
      const jadwalRes = await fetch('/api/jadwal');
      const jadwalJson = await jadwalRes.json();
      const jadwalData = jadwalJson.success ? jadwalJson.data : [];

      const res = await fetch('/api/jurnal', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jadwalData })
      });
      const json = await res.json();
      if (json.success) {
        let html = `<div style="text-align:left">`;
        html += `<p>📊 Total Unknown: <b>${json.totalUnknown}</b></p>`;
        html += `<p>✅ Berhasil difix: <b>${json.fixed}</b></p>`;
        if (json.ambiguous?.length > 0) {
          html += `<p>⚠️ Ambigu (lebih dari 1 kandidat):</p><ul style="margin:4px 0 8px 16px;font-size:0.85rem">`;
          json.ambiguous.forEach((a: any) => {
            html += `<li>${a.tanggal} — ${a.kelas} ${a.mapel}: <em>${a.candidates.join(', ')}</em></li>`;
          });
          html += `</ul>`;
        }
        if (json.notFound?.length > 0) {
          html += `<p>❌ Tidak ditemukan di jadwal (${json.notFound.length} baris) — perlu update manual</p>`;
        }
        html += `</div>`;
        await Swal.fire({
          title: json.fixed > 0 ? 'Selesai!' : 'Hasil Proses',
          html,
          icon: json.fixed > 0 ? 'success' : 'info',
          width: 520
        });
        if (json.fixed > 0) fetchRekapJurnal(); // Refresh data
      } else {
        Swal.fire({ icon: 'error', title: 'Gagal', text: json.error || 'Terjadi kesalahan' });
      }
    } catch (e: any) {
      Swal.fire({ icon: 'error', title: 'Error', text: e.message });
    } finally {
      setFixUnknownLoading(false);
    }
  };

  // Effect when class changes (Mock loading students)
  useEffect(() => {
    if (selectedKelas) {
      // Pakai cache kalau data kelas ini sudah pernah diambil
      if (siswaCache.current[selectedKelas]) {
        const cached = siswaCache.current[selectedKelas];
        setSiswaList(cached);
        const defaultPresensi: Record<string, string> = {};
        cached.forEach((s: any) => { defaultPresensi[s.id] = 'H'; });
        setPresensi(defaultPresensi);
        return;
      }
      setLoadingSiswa(true);
      setSiswaList([]);
      setPresensi({});
      // Derivasi dari data yang sudah di-cache saat mount — tidak perlu fetch ulang!
      const applyFilter = (allData: any[]) => {
        const filtered = allData.filter((s: any) =>
          s.rombel === selectedKelas &&
          s.isLatest &&
          (s.status || '').toLowerCase().trim() === 'aktif'
        );
        siswaCache.current[selectedKelas] = filtered;
        setSiswaList(filtered);
        const defaultPresensi: Record<string, string> = {};
        filtered.forEach((s: any) => { defaultPresensi[s.id] = 'H'; });
        setPresensi(defaultPresensi);
        setLoadingSiswa(false);
      };

      if (allSiswaRef.current.length > 0) {
        // Data sudah tersedia di memori — langsung filter
        applyFilter(allSiswaRef.current);
      } else {
        // Fallback: jika ref belum terisi (race condition pada mount), fetch sekali
        fetch('/api/siswa').then(res => res.json()).then(data => {
          if (data.success && data.data) {
            const aktif = data.data.filter((s: any) => s.isLatest && (s.status || '').toLowerCase().trim() === 'aktif');
            allSiswaRef.current = aktif;
            applyFilter(aktif);
          } else {
            setLoadingSiswa(false);
          }
        }).catch(() => setLoadingSiswa(false));
      }
    } else {
      setSiswaList([]);
      setPresensi({});
    }
  }, [selectedKelas]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [materi, setMateri] = useState('');

  const displaySiswa = siswaList;

  const handlePresensiChange = (id: string, status: string) => {
    setPresensi(prev => ({
      ...prev,
      [id]: status
    }));
  };

  const toggleJam = (jam: number) => {
    const isProksus = (selectedMapel || '').toLowerCase().includes('program khusus') || (selectedMapel || '').toLowerCase().includes('proksus');
    if (isProksus) {
      if (jam !== 1) {
        Swal.fire({
          icon: 'warning',
          title: 'Perhatian',
          text: 'Mata pelajaran Program Khusus hanya dapat diisi pada Jam ke-1.'
        });
        return;
      }
      setSelectedJam([1]);
      return;
    }

    if (activeTab !== 'piket') {
      if (!selectedJam.includes(jam) && selectedJam.length >= 3) {
        Swal.fire({
          icon: 'warning',
          title: 'Batas Maksimal Jam',
          text: 'Maksimal 3 jam pelajaran per sesi mata pelajaran.'
        });
        return;
      }
    }

    setSelectedJam(prev => 
      prev.includes(jam) ? prev.filter(j => j !== jam) : [...prev, jam].sort((a,b) => a-b)
    );
  };

  const handleSubmit = async () => {
    const finalMapel = activeTab === 'piket' ? 'PIKET' : selectedMapel;
    if ((activeTab !== 'piket' && !selectedKelas) || !finalMapel) {
      Swal.fire({ icon: 'warning', title: 'Oops...', text: 'Mohon lengkapi formulir terlebih dahulu!' });
      return;
    }
    if (selectedJam.length === 0) {
      Swal.fire({ icon: 'warning', title: 'Oops...', text: 'Mohon pilih Jam Ke!' });
      return;
    }

    const isProksus = (finalMapel || '').toLowerCase().includes('program khusus') || (finalMapel || '').toLowerCase().includes('proksus');
    if (isProksus) {
      if (selectedJam.length !== 1 || selectedJam[0] !== 1) {
        Swal.fire({ icon: 'warning', title: 'Perhatian', text: 'Mata pelajaran Program Khusus hanya dapat diisi pada Jam ke-1.' });
        setSelectedJam([1]);
        return;
      }
    } else if (activeTab !== 'piket') {
      if (selectedJam.length > 3) {
        Swal.fire({ icon: 'warning', title: 'Batas Maksimal Jam', text: 'Maksimal 3 jam pelajaran per sesi mata pelajaran.' });
        return;
      }
    }

    // Piket: validasi minimal 1 baris ada nama siswa
    if (activeTab === 'piket') {
      const validRows = piketRows.filter(r => r.nama.trim() !== '');
      if (validRows.length === 0) {
        Swal.fire({ icon: 'warning', title: 'Oops...', text: 'Mohon pilih minimal satu siswa!' });
        return;
      }
    }

    const result = await Swal.fire({
      title: 'Konfirmasi',
      text: activeTab === 'piket' ? 'Simpan presensi piket?' : `Simpan presensi untuk kelas ${selectedKelas}?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Ya, Simpan!',
      cancelButtonText: 'Batal'
    });

    if (!result.isConfirmed) return;

    setIsSubmitting(true);
    const guru = currentUsername || 'Unknown';
    try {
      let siswaPayload: any[];
      let presensiPayload: Record<string, string>;

      if (activeTab === 'piket') {
        // Build from piketRows: only rows with a name
        const validRows = piketRows.filter(r => r.nama.trim() !== '');
        siswaPayload = validRows.map(r => ({ id: r.id, nama: r.nama, nisn: '', kelas: r.kelas }));
        presensiPayload = Object.fromEntries(validRows.map(r => [r.nama, r.status]));
      } else {
        const selectedJamStr = selectedJam.map(String);
        siswaPayload = displaySiswa.filter((s: any) => {
          const normName = (s.nama || '').trim().replace(/\s+/g, ' ').toUpperCase();
          const piket = piketMap[normName];
          if (!piket) return true;
          const isPiketActive = piket.jams.length === 0 || selectedJamStr.some(j => piket.jams.includes(j));
          return !isPiketActive;
        });
        presensiPayload = presensi;
        if (siswaPayload.length === 0) {
          Swal.fire({
            icon: 'info',
            title: 'Info Presensi',
            text: `Semua siswa di kelas ${selectedKelas} sudah tercatat oleh Guru Piket untuk jam tersebut.`
          });
          setIsSubmitting(false);
          return;
        }
      }

      const res = await fetch('/api/presensi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tanggal,
          jamKe: selectedJam.join(','),
          kelas: activeTab === 'piket' ? 'MULTIPLE' : selectedKelas,
          mapel: finalMapel,
          guru,
          tahunAjaran: '2024/2025',
          presensi: presensiPayload,
          siswaList: siswaPayload
        })
      });
      const data = await res.json();
      
      if (data.success) {
        Swal.fire({
          icon: 'success',
          title: 'Berhasil!',
          html: `Berhasil menyimpan presensi! ${data.totalSaved > 0 ? (data.totalSaved + ' data S/I/A tercatat.') : 'Semua siswa Hadir (tidak ada data absen ke sheet).'}${data.skippedPiket > 0 ? `<br/><br/><span style="color:#f59e0b;font-size:0.9rem">⚠️ ${data.info}</span>` : ''}${Array.isArray(data.auditAnomalies) && data.auditAnomalies.length > 0 ? `<div style="margin-top:14px;text-align:left;background:#fef2f2;border:1.5px solid #ef4444;border-radius:10px;padding:12px 14px;color:#7f1d1d;font-size:0.85rem;"><div style="font-weight:800;color:#dc2626;margin-bottom:6px;font-size:0.92rem;">🚨 AUDIT OTOMATIS: INDIKASI TITIP KARTU RFID (${data.auditAnomalies.length} Siswa)</div><ul style="margin:0;padding-left:18px;">${data.auditAnomalies.map((an: any) => `<li style="margin-bottom:8px;"><b>${an.nama}</b> (${an.kelas}) — Tap Gerbang pukul <b>${an.jamTap} WIB</b>, namun diinput <b>${an.statusKelas}</b> di kelas.<br/><span style="color:#dc2626;font-weight:700;font-size:0.8rem;">🚫 Presensi RFID Otomatis Dibatalkan & Masuk Daftar Sanksi!</span>${Array.isArray(an.terdugaPembawa) && an.terdugaPembawa.length > 0 ? `<div style="margin-top:4px;font-size:0.78rem;color:#991b1b;background:#fee2e2;padding:4px 8px;border-radius:6px;">🕵️ <b>Terduga Pembawa Kartu:</b> ${an.terdugaPembawa.map((b: any) => `${b.nama} (${b.kelas}) — selisih ${b.selisihDetik} detik (${b.jamMasuk})`).join(', ')}</div>` : `<div style="margin-top:4px;font-size:0.76rem;color:#b91c1c;">🕵️ Tidak ada tap kartu lain dalam jeda ±25 detik.</div>`}</li>`).join('')}</ul></div>` : ''}`
        });
        if (activeTab === 'piket') {
          // reset piket rows after save
          setPiketRows([{ id: `row_${Date.now()}`, nama: '', status: 'A', kelas: '' }]);
        }
      } else {
        Swal.fire({ icon: 'error', title: 'Gagal', text: 'Gagal menyimpan: ' + (data.error || 'Terjadi kesalahan') });
      }
    } catch (error: any) {
      Swal.fire({ icon: 'error', title: 'Error', text: 'Terjadi kesalahan sistem: ' + error.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleJurnalSubmit = async () => {
    if (effectiveJamTersedia.length === 0) {
      Swal.fire({
        icon: 'warning',
        title: `Jurnal${selectedGrade ? ` Kelas ${selectedGrade}` : ''} Dinonaktifkan`,
        text: `Pengisian Jurnal Mengajar${selectedGrade ? ` untuk Kelas ${selectedGrade}` : ''} pada tanggal ini sedang dinonaktifkan (0 Jam Pelajaran).${konfigKeterangan ? ` Keterangan: ${konfigKeterangan}` : ''}`
      });
      return;
    }
    if (!selectedKelas || !selectedMapel) {
      Swal.fire({ icon: 'warning', title: 'Oops...', text: 'Mohon pilih Kelas dan Mata Pelajaran terlebih dahulu!' });
      return;
    }
    if (selectedJam.length === 0) {
      Swal.fire({ icon: 'warning', title: 'Oops...', text: 'Mohon pilih Jam Ke!' });
      return;
    }

    const isProksus = (selectedMapel || '').toLowerCase().includes('program khusus') || (selectedMapel || '').toLowerCase().includes('proksus');
    if (isProksus) {
      if (selectedJam.length !== 1 || selectedJam[0] !== 1) {
        Swal.fire({ icon: 'warning', title: 'Perhatian', text: 'Mata pelajaran Program Khusus hanya dapat diisi pada Jam ke-1.' });
        setSelectedJam([1]);
        return;
      }
    } else {
      if (selectedJam.length > 3) {
        Swal.fire({ icon: 'warning', title: 'Batas Maksimal Jam', text: 'Maksimal 3 jam pelajaran per sesi mata pelajaran.' });
        return;
      }
    }
    if (!materi.trim()) {
      Swal.fire({ icon: 'warning', title: 'Oops...', text: 'Mohon isi Materi yang diajarkan!' });
      return;
    }

    if (isGuruPengganti && !guruDigantikan.trim()) {
      Swal.fire({ icon: 'warning', title: 'Guru Pengganti', text: 'Mohon pilih atau ketik nama guru yang digantikan!' });
      return;
    }

    const guru = selectedGuru || currentUsername || 'Unknown';
    // Format tanggal ke format Indonesia yang mudah dibaca, misal: 25 Juli 2026
    const formattedTanggal = tanggal ? new Date(tanggal).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }) : '-';
    
    const detailHtml = `
      <div style="text-align: left; font-size: 0.9rem; background: #f8fafc; padding: 15px; border-radius: 8px; border: 1px solid #e2e8f0; margin-top: 10px;">
        <table style="width: 100%; border-collapse: collapse;">
          <tr><td style="padding: 4px 0; width: 110px; color: #64748b; font-weight: 600;">Tanggal</td><td>: <strong>${formattedTanggal}</strong></td></tr>
          <tr><td style="padding: 4px 0; color: #64748b; font-weight: 600;">Guru</td><td>: <strong>${guru}</strong></td></tr>
          ${isGuruPengganti ? `
          <tr><td style="padding: 4px 0; color: #d97706; font-weight: 700;">Status</td><td>: <span style="background: #fef3c7; color: #b45309; border: 1px solid #fde68a; padding: 2px 8px; border-radius: 4px; font-weight: 700; font-size: 0.8rem;">INVAL (Menggantikan: ${guruDigantikan})</span></td></tr>
          ` : ''}
          <tr><td style="padding: 4px 0; color: #64748b; font-weight: 600;">Kelas</td><td>: <strong>${selectedKelas}</strong></td></tr>
          <tr><td style="padding: 4px 0; color: #64748b; font-weight: 600;">Mapel</td><td>: <strong>${selectedMapel}</strong></td></tr>
          <tr><td style="padding: 4px 0; color: #64748b; font-weight: 600;">Jam Ke</td><td>: <strong>${selectedJam.join(', ')}</strong></td></tr>
          <tr><td style="padding: 4px 0; color: #64748b; font-weight: 600; vertical-align: top;">Materi</td><td style="padding-top: 4px; line-height: 1.4;">: <em>${materi.replace(/\n/g, '<br>')}</em></td></tr>
        </table>
      </div>
    `;

    const result = await Swal.fire({
      title: 'Konfirmasi Simpan',
      html: `Apakah Anda yakin ingin menyimpan jurnal mengajar ini? ${detailHtml}`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#16a34a',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Ya, Simpan!',
      cancelButtonText: 'Batal'
    });

    if (!result.isConfirmed) return;

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/jurnal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tanggal,
          jamKe: selectedJam.join(', '),
          kelas: selectedKelas,
          mapel: selectedMapel,
          guru,
          materi,
          tahunAjaran: new Date().getFullYear().toString() + '/' + (new Date().getFullYear() + 1).toString(),
          isGuruPengganti,
          guruDigantikan: isGuruPengganti ? guruDigantikan.trim() : ''
        })
      });
      const data = await res.json();
      
      if (data.success) {
        Swal.fire({
          icon: 'success',
          title: 'Berhasil!',
          text: 'Jurnal mengajar berhasil disimpan.'
        });
        setMateri('');
        setSelectedJam([]);
        setIsGuruPengganti(false);
        setGuruDigantikan('');
      } else {
        Swal.fire({
          icon: 'error',
          title: 'Gagal',
          text: 'Gagal menyimpan: ' + (data.error || 'Terjadi kesalahan')
        });
      }
    } catch (error: any) {
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: 'Terjadi kesalahan sistem: ' + error.message
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleJurnalPiketSubmit = async () => {
    if (jpPetugasPiket.length === 0) {
      Swal.fire({ icon: 'warning', title: 'Oops...', text: 'Mohon isi Nama Petugas Piket!' });
      return;
    }

    if (jpGuruDispo.length === 0) {
      Swal.fire({ icon: 'warning', title: 'Oops...', text: 'Mohon isi Guru Dispo!' });
      return;
    }

    if (jpEntries.some(e => !e.guruIzin.trim() && (e.alasanIzin || e.kelasDitinggalkan || e.materi || e.guruPengganti))) {
      Swal.fire({ icon: 'warning', title: 'Oops...', text: 'Nama Guru Izin harus diisi jika ada isian lain di baris tersebut!' });
      return;
    }

    const result = await Swal.fire({
      title: 'Konfirmasi',
      text: `Simpan Jurnal Piket untuk tanggal ${tanggal}?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Ya, Simpan!',
      cancelButtonText: 'Batal'
    });

    if (!result.isConfirmed) return;

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/jurnal-piket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tanggal,
          petugasPiket: jpPetugasPiket.join(', '),
          guruDispo: jpGuruDispo.join(', '),
          entries: jpEntries.filter(e => e.guruIzin.trim() !== '') // hanya kirim baris yang ada isinya
        })
      });
      const data = await res.json();
      
      if (data.success) {
        Swal.fire({
          icon: 'success',
          title: 'Berhasil!',
          text: data.message || 'Jurnal Piket berhasil disimpan.'
        });
        setJpEntries([{ guruIzin: '', alasanIzin: '', kelasDitinggalkan: '', materi: '', guruPengganti: '' }]);
        setJpPetugasPiket([]);
        setJpGuruDispo([]);
      } else {
        Swal.fire({
          icon: 'error',
          title: 'Gagal',
          text: 'Gagal menyimpan: ' + (data.error || 'Terjadi kesalahan')
        });
      }
    } catch (error: any) {
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: 'Terjadi kesalahan sistem: ' + error.message
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Rekap Piket Filtering ──
  const rpFiltered = rekapPiketData
    .filter(r => {
      if (rpFilterFrom && r.tanggal < rpFilterFrom) return false;
      if (rpFilterTo && r.tanggal > rpFilterTo) return false;
      return true;
    })
    .sort((a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || '')));

  const rekapTugasList = useMemo(() => {
    return calculateRekapTugasPiketDispo(rpFiltered);
  }, [rpFiltered, guruList]);

  const displayedRekapTugas = useMemo(() => {
    let res = rekapTugasList;
    if (onlyActiveRekapTugas) {
      res = res.filter(x => x.total > 0);
    }
    if (searchRekapTugas.trim()) {
      const q = searchRekapTugas.toLowerCase().trim();
      res = res.filter(x => x.nama.toLowerCase().includes(q));
    }
    return res;
  }, [rekapTugasList, onlyActiveRekapTugas, searchRekapTugas]);

  const statsRekapTugas = useMemo(() => {
    const totalGuruAktif = rekapTugasList.filter(x => x.total > 0).length;
    const totalPiket = rekapTugasList.reduce((acc, curr) => acc + curr.piket, 0);
    const totalDispo = rekapTugasList.reduce((acc, curr) => acc + curr.dispo, 0);
    return { totalGuruAktif, totalPiket, totalDispo };
  }, [rekapTugasList]);

  // ── Rekap Siswa: semua komputasi di LUAR JSX ─────────────────────────────
  const rsFiltered = rekapSiswaData.filter(r => {
    if (rsFilterFrom && r.tanggal < rsFilterFrom) return false;
    if (rsFilterTo && r.tanggal > rsFilterTo) return false;
    if (rsFilterNama && !r.namaSiswa.toLowerCase().includes(rsFilterNama.toLowerCase())) return false;
    if (rsFilterKelas && (r.kelas || '').trim().toUpperCase() !== rsFilterKelas.trim().toUpperCase()) return false;
    if (rsFilterDomisili && (r.domisili || '').trim() !== rsFilterDomisili.trim()) return false; if (rsFilterMapel && (r.mapel || '').trim().toLowerCase() !== rsFilterMapel.trim().toLowerCase()) return false;
    return true;
  }).sort((a, b) => {
    const dc = (a.tanggal || '').localeCompare(b.tanggal || '');
    return dc !== 0 ? dc : (a.namaSiswa || '').localeCompare(b.namaSiswa || '', 'id');
  });
  const rsKelasList = Array.from(
    new Set([
      ...kelasList.map(k => String(k || '').trim()).filter(Boolean),
      ...rekapSiswaData.map(r => (r.kelas || '').trim()).filter(Boolean),
    ])
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) as string[];
  const rsDomisiliList = Array.from(new Set(rekapSiswaData.map(r => (r.domisili || '').trim()).filter(Boolean))).sort() as string[];
  const rsMapelList = Array.from(
    new Set([
      ...mapelList.map(m => String(m || '').trim()).filter(Boolean),
      ...rekapSiswaData.map(r => (r.mapel || '').trim()).filter(Boolean),
    ])
  ).sort((a, b) => a.localeCompare(b, 'id')) as string[];
  const rsAlphaMap: Record<string, { nama: string; kelas: string; domisili: string; S: number; I: number; A: number }> = {};
  for (const r of rsFiltered) {
    const nm = r.namaSiswa; const jm = countJamSIA(r.jamKe);
    if (!rsAlphaMap[nm]) rsAlphaMap[nm] = { nama: nm, kelas: r.kelas, domisili: r.domisili || '', S: 0, I: 0, A: 0 };
    if (r.kehadiran === 'S') rsAlphaMap[nm].S += jm;
    else if (r.kehadiran === 'I') rsAlphaMap[nm].I += jm;
    else if (r.kehadiran === 'A') rsAlphaMap[nm].A += jm;
  }
  // Tampilkan jika total jam (S+I+A) > 0 (memiliki minimal 1 jam S/I/A)
  const rsSiaList = Object.values(rsAlphaMap).filter(s => (s.S + s.I + s.A) > 0).sort((a, b) => (b.S + b.I + b.A) - (a.S + a.I + a.A));
  // ──────────────────────────────────────────────────────────────────────────

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <h1 className={styles.title}>Presensi Kelas & Jurnal Mengajar</h1>
        <p className={styles.subtitle}>Kelola kehadiran siswa dan aktivitas jurnal harian</p>
      </header>

      <div className={styles.tabsContainer}>
        <div className={styles.tabsWrapper}>
          <div className={styles.tabs}>
            <button 
              className={`${styles.tab} ${activeTab === 'absen' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('absen')}
            >
              <i className="fas fa-user-check"></i>
              Absen Siswa
            </button>
            <button 
              className={`${styles.tab} ${activeTab === 'piket' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('piket')}
            >
              <i className="fas fa-clipboard-check"></i>
              Presensi Piket
            </button>
            <button 
              className={`${styles.tab} ${activeTab === 'jurnal' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('jurnal')}
            >
              <i className="fas fa-book-open"></i>
              Jurnal Mengajar
            </button>
            <button 
              className={`${styles.tab} ${activeTab === 'jurnal_piket' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('jurnal_piket')}
            >
              <i className="fas fa-clipboard"></i>
              Jurnal Piket
            </button>
            <button 
              className={`${styles.tab} ${activeTab === 'rekap_piket' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('rekap_piket')}
            >
              <i className="fas fa-clipboard-list"></i>
              Rekap Piket
            </button>
            <button 
              className={`${styles.tab} ${activeTab === 'rekap_siswa' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('rekap_siswa')}
            >
              <i className="fas fa-users"></i>
              Rekap Siswa
            </button>
            <button 
              className={`${styles.tab} ${activeTab === 'rekap_jurnal' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('rekap_jurnal')}
            >
              <i className="fas fa-clipboard-list"></i>
              Rekap Jurnal Mengajar
            </button>
          </div>
        </div>
      </div>

      <div className={styles.content}>
        {(activeTab === 'absen' || activeTab === 'piket') && (
          <div className={styles.card}>
            <h2>{activeTab === 'piket' ? 'Presensi Piket' : 'Absen Siswa'}</h2>
            
            {activeTab === 'piket' && (
              <div className={styles.alertMessage} style={{ background: '#fffbeb', color: '#b45309', border: '1px solid #fef3c7', marginBottom: 20 }}>
                <i className="fas fa-exclamation-triangle mr-2"></i> <strong>Penting:</strong> Menu ini khusus digunakan untuk Guru Piket. Siswa yang diabsen S/I/A di menu ini namanya tidak akan muncul lagi di menu Absen Siswa Guru mata pelajaran.
              </div>
            )}

            {activeTab === 'absen' && (
              <div className={styles.alertMessage} style={{ background: '#ecfdf5', color: '#047857', border: '1px solid #d1fae5', marginBottom: 20 }}>
                <div style={{ marginBottom: '4px' }}>
                  <i className="fas fa-info-circle mr-2" style={{ marginRight: '6px' }}></i> Jika siswa <strong>masuk semua</strong>, abaikan menu ini dan langsung isi <strong>Jurnal Mengajar</strong>.
                </div>
                <div>
                  <i className="fas fa-info-circle mr-2" style={{ marginRight: '6px', opacity: 0 }}></i> Siswa yang mengikuti kegiatan madrasah maka dianggap <strong>Hadir</strong>.
                </div>
              </div>
            )}

            <div className={styles.filterSection}>
              <div className={styles.filterGroup}>
                <label>Tanggal</label>
                <input 
                  type="date" 
                  value={tanggal} 
                  onChange={(e) => setTanggal(e.target.value)}
                  className={styles.inputField}
                />
              </div>
              
              {activeTab !== 'piket' && (
                <div className={styles.filterGroup}>
                  <label>Kelas</label>
                  <select 
                    value={selectedKelas} 
                    onChange={(e) => setSelectedKelas(e.target.value)}
                    className={styles.inputField}
                  >
                    <option value="">-- Pilih Kelas --</option>
                    {kelasList.map(kelas => (
                      <option key={kelas} value={kelas}>{kelas}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className={styles.filterGroup}>
                <label>Jam Ke</label>
                <div className={styles.jamPills}>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(jam => (
                    <button
                      key={jam}
                      className={`${styles.jamPill} ${selectedJam.includes(jam) ? styles.jamPillActive : ''}`}
                      onClick={() => toggleJam(jam)}
                    >
                      {jam}
                    </button>
                  ))}
                </div>
              </div>

              {activeTab === 'piket' ? (
                <div className={styles.filterGroup}>
                  <label>Mata Pelajaran</label>
                  <input type="text" value="PIKET" disabled className={styles.inputField} style={{ background: '#f1f5f9', cursor: 'not-allowed', fontWeight: 600, color: '#475569' }} />
                </div>
              ) : activeTab === 'absen' ? (
                <div className={styles.filterGroup}>
                  <label>Mata Pelajaran</label>
                  <div className={styles.dropdownContainer}>
                    <div 
                      className={styles.dropdownButton} 
                      onClick={() => {
                        setIsMapelDropdownOpen(!isMapelDropdownOpen);
                        if (!isMapelDropdownOpen) setSearchMapel('');
                      }}
                    >
                      <span style={{ color: selectedMapel ? '#1e293b' : '#94a3b8' }}>
                        {selectedMapel || '-- Pilih Mata Pelajaran --'}
                      </span>
                      <i className="fas fa-chevron-down" style={{ color: '#94a3b8' }}></i>
                    </div>

                    {isMapelDropdownOpen && (
                      <div className={styles.dropdownMenu}>
                        <div className={styles.dropdownSearch}>
                          <input 
                            type="text" 
                            placeholder="Cari mapel..." 
                            value={searchMapel}
                            onChange={(e) => setSearchMapel(e.target.value)}
                            autoFocus
                          />
                        </div>
                        <div className={styles.dropdownList}>
                          {mapelList
                            .filter(m => m.toLowerCase().includes(searchMapel.toLowerCase()))
                            .map((m, i) => (
                              <div 
                                key={i} 
                                className={styles.dropdownItem}
                                onClick={() => {
                                  setSelectedMapel(m);
                                  setIsMapelDropdownOpen(false);
                                  if (m.toLowerCase().includes('program khusus') || m.toLowerCase().includes('proksus')) {
                                    setSelectedJam([1]);
                                  } else if (selectedJam.length > 3) {
                                    setSelectedJam(prev => prev.slice(0, 3));
                                  }
                                }}
                              >
                                {m}
                              </div>
                            ))}
                          {mapelList.filter(m => m.toLowerCase().includes(searchMapel.toLowerCase())).length === 0 && (
                            <div style={{ padding: '10px', textAlign: 'center', color: '#94a3b8' }}>Mapel tidak ditemukan</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            {/* PIKET: Dynamic row input */}
            {activeTab === 'piket' && (
              <div className={styles.tableContainer}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th style={{ width: '50px', textAlign: 'center' }}>No</th>
                      <th>Nama Siswa</th>
                      <th style={{ width: '100px', textAlign: 'center' }}>Kelas</th>
                      <th style={{ textAlign: 'center', width: '220px' }}>Keterangan</th>
                      <th style={{ width: '50px' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {piketRows.map((row, i) => (
                      <tr key={row.id}>
                        <td style={{ textAlign: 'center', color: '#94a3b8' }}>{i + 1}</td>
                        <td>
                          <div className={styles.dropdownContainer}>
                            <div 
                              className={styles.dropdownButton} 
                              onClick={() => {
                                setPiketDropdownOpenId(piketDropdownOpenId === row.id ? null : row.id);
                                setPiketSearchSiswa('');
                              }}
                              style={{ padding: '8px 10px', fontSize: '14px', borderRadius: '6px' }}
                            >
                              <span style={{ color: row.nama ? '#1e293b' : '#94a3b8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {row.nama || 'Cari nama siswa...'}
                              </span>
                              <i className="fas fa-chevron-down" style={{ color: '#94a3b8' }}></i>
                            </div>

                            {piketDropdownOpenId === row.id && (
                              <div className={styles.dropdownMenu} style={{ minWidth: '300px' }}>
                                <div className={styles.dropdownSearch}>
                                  <input 
                                    type="text" 
                                    placeholder="Cari siswa..." 
                                    value={piketSearchSiswa}
                                    onChange={(e) => setPiketSearchSiswa(e.target.value)}
                                    autoFocus
                                  />
                                </div>
                                <div className={styles.dropdownList} style={{ maxHeight: '200px' }}>
                                  {allSiswaRef.current
                                    .filter((s: any) => s.nama.toLowerCase().includes(piketSearchSiswa.toLowerCase()))
                                    .map((s: any, idx: number) => (
                                      <div 
                                        key={idx} 
                                        className={styles.dropdownItem}
                                        onClick={() => {
                                          setPiketRows(prev => prev.map(r => r.id === row.id ? { ...r, nama: s.nama, kelas: s.rombel } : r));
                                          setPiketDropdownOpenId(null);
                                        }}
                                      >
                                        {s.nama} - {s.rombel}
                                      </div>
                                    ))}
                                  {allSiswaRef.current.filter((s: any) => s.nama.toLowerCase().includes(piketSearchSiswa.toLowerCase())).length === 0 && (
                                    <div style={{ padding: '10px', textAlign: 'center', color: '#94a3b8' }}>Nama tidak ditemukan</div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 600, color: '#475569' }}>
                          {row.kelas || '-'}
                        </td>
                        <td>
                          <div className={styles.radioGroup}>
                            {['S', 'I', 'A'].map(status => (
                              <label
                                key={status}
                                className={`${styles.radioLabel} ${row.status === status ? (status === 'S' ? styles.radioCheckedS : status === 'I' ? styles.radioCheckedI : styles.radioCheckedA) : ''}`}
                              >
                                <input
                                  type="radio"
                                  name={`piket_${row.id}`}
                                  value={status}
                                  checked={row.status === status}
                                  onChange={() => setPiketRows(prev => prev.map(r => r.id === row.id ? { ...r, status } : r))}
                                />
                                {status}
                              </label>
                            ))}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {piketRows.length > 1 && (
                            <button
                              onClick={() => setPiketRows(prev => prev.filter(r => r.id !== row.id))}
                              style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '16px', padding: '4px' }}
                              title="Hapus baris"
                            >
                              <i className="fas fa-times-circle"></i>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px' }}>
                  <button
                    onClick={() => setPiketRows(prev => [...prev, { id: `row_${Date.now()}`, nama: '', status: 'A', kelas: '' }])}
                    style={{ padding: '8px 16px', background: '#f0f9ff', border: '1px solid #7dd3fc', borderRadius: '8px', cursor: 'pointer', color: '#0369a1', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}
                  >
                    <i className="fas fa-plus"></i> Tambah Siswa
                  </button>
                  <button
                    className={styles.submitBtn}
                    onClick={handleSubmit}
                    disabled={isSubmitting}
                    style={{ opacity: isSubmitting ? 0.7 : 1, cursor: isSubmitting ? 'not-allowed' : 'pointer' }}
                  >
                    <i className={isSubmitting ? 'fas fa-spinner fa-spin' : 'fas fa-save'} style={{ marginRight: '8px' }}></i>
                    {isSubmitting ? 'Menyimpan...' : 'Simpan Presensi'}
                  </button>
                </div>
              </div>
            )}



            {/* ABSEN: full student list */}
            {activeTab === 'absen' && (
              loadingSiswa ? (
                <div className={styles.loading}>Memuat data siswa...</div>
              ) : displaySiswa.length > 0 ? (
                <div className={styles.tableContainer}>
                  {(() => {
                    const selectedJamStr = selectedJam.map(String);
                    const piketInClassCount = displaySiswa.filter((s: any) => {
                      const norm = (s.nama || '').trim().replace(/\s+/g, ' ').toUpperCase();
                      const p = piketMap[norm];
                      return p && (selectedJamStr.length === 0 || p.jams.length === 0 || selectedJamStr.some(j => p.jams.includes(j)));
                    }).length;

                    if (piketInClassCount > 0) {
                      return (
                        <div style={{
                          padding: '10px 16px',
                          background: '#fffbeb',
                          border: '1px solid #fde68a',
                          borderRadius: '8px',
                          marginBottom: '16px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          color: '#92400e',
                          fontSize: '0.88rem'
                        }}>
                          <i className="fas fa-info-circle" style={{ fontSize: '1.2rem', color: '#d97706' }}></i>
                          <span>
                            Terdapat <strong>{piketInClassCount} siswa</strong> yang sudah tercatat izin di <strong>Guru Piket</strong> hari ini (baris ditandai warna kuning dan otomatis terkunci agar tidak terhitung Alpa).
                          </span>
                        </div>
                      );
                    }
                    return null;
                  })()}
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th style={{ width: '50px', textAlign: 'center' }}>No</th>
                        <th>NISN</th>
                        <th>Nama Siswa</th>
                        <th style={{ textAlign: 'center', width: '220px' }}>Kehadiran</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displaySiswa.map((siswa: any, i: number) => {
                        const normName = (siswa.nama || '').trim().replace(/\s+/g, ' ').toUpperCase();
                        const piket = piketMap[normName];
                        const selectedJamStr = selectedJam.map(String);
                        const isPiketActive = Boolean(
                          piket && (
                            selectedJamStr.length === 0 ||
                            piket.jams.length === 0 ||
                            selectedJamStr.some(j => piket.jams.includes(j))
                          )
                        );
                        const piketLabel = piket ? (
                          piket.status === 'S' ? 'SAKIT' :
                          piket.status === 'I' ? 'IZIN' :
                          piket.status === 'D' ? 'DISPENSASI' : piket.status
                        ) : '';

                        return (
                          <tr 
                            key={siswa.id} 
                            style={isPiketActive ? { backgroundColor: '#fffbeb' } : undefined}
                          >
                            <td style={{ textAlign: 'center' }}>{i + 1}</td>
                            <td className={styles.nisn}>{siswa.nisn}</td>
                            <td className={styles.nama}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <span>{siswa.nama}</span>
                                {isPiketActive && (
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    padding: '2px 8px',
                                    borderRadius: '6px',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    background: '#fef3c7',
                                    color: '#b45309',
                                    border: '1px solid #fcd34d'
                                  }}>
                                    <i className="fas fa-shield-alt" style={{ fontSize: '10px' }}></i>
                                    {piketLabel} (PIKET{piket.jamKe ? ` • Jam ${piket.jamKe}` : ''})
                                  </span>
                                )}
                              </div>
                            </td>
                            <td>
                              {isPiketActive ? (
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                  <span style={{
                                    padding: '4px 12px',
                                    borderRadius: '6px',
                                    fontSize: '12px',
                                    fontWeight: 700,
                                    background: '#fef3c7',
                                    color: '#92400e',
                                    border: '1px dashed #f59e0b',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '6px'
                                  }}>
                                    <i className="fas fa-check-circle" style={{ color: '#d97706' }}></i>
                                    {piketLabel} (Oleh Piket)
                                  </span>
                                </div>
                              ) : (
                                <div className={styles.radioGroup}>
                                  {['H', 'S', 'I', 'A'].map(status => (
                                    <label key={status} className={`${styles.radioLabel} ${presensi[siswa.id] === status ? (status === 'H' ? styles.radioCheckedH : status === 'S' ? styles.radioCheckedS : status === 'I' ? styles.radioCheckedI : styles.radioCheckedA) : ''}`}>
                                      <input
                                        type="radio"
                                        name={`presensi_${siswa.id}`}
                                        value={status}
                                        checked={presensi[siswa.id] === status}
                                        onChange={() => handlePresensiChange(siswa.id, status)}
                                      />
                                      {status}
                                    </label>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '24px' }}>
                    <button
                      className={styles.submitBtn}
                      onClick={handleSubmit}
                      disabled={isSubmitting}
                      style={{ opacity: isSubmitting ? 0.7 : 1, cursor: isSubmitting ? 'not-allowed' : 'pointer' }}
                    >
                      <i className={isSubmitting ? 'fas fa-spinner fa-spin' : 'fas fa-save'} style={{ marginRight: '8px' }}></i>
                      {isSubmitting ? 'Menyimpan...' : 'Simpan Presensi'}
                    </button>
                  </div>
                </div>
              ) : selectedKelas ? (
                <div className={styles.emptyState}>
                  <i className="fas fa-users-slash"></i>
                  <p>Data siswa kelas {selectedKelas} tidak ditemukan.</p>
                </div>
              ) : (
                <div className={styles.emptyState}>
                  <i className="fas fa-chalkboard-user"></i>
                  <p>Silakan pilih kelas terlebih dahulu untuk melihat daftar siswa.</p>
                </div>
              )
            )}
          </div>
        )}
        
        {activeTab === 'jurnal' && (
          <div className={styles.card}>
            <h2>Jurnal Mengajar</h2>
            
            <div className={styles.filterSection}>
              <div className={styles.filterGroup}>
                <label>Tanggal</label>
                <input 
                  type="date" 
                  value={tanggal} 
                  onChange={(e) => setTanggal(e.target.value)}
                  className={styles.inputField}
                />
              </div>
              
              <div className={styles.filterGroup}>
                <label>Mata Pelajaran</label>
                <div className={styles.dropdownContainer}>
                  <div 
                    className={styles.dropdownButton} 
                    onClick={() => {
                      setIsMapelDropdownOpen(!isMapelDropdownOpen);
                      if (!isMapelDropdownOpen) setSearchMapel('');
                    }}
                  >
                    <span style={{ color: selectedMapel ? '#1e293b' : '#94a3b8' }}>
                      {selectedMapel || '-- Pilih Mata Pelajaran --'}
                    </span>
                    <i className="fas fa-chevron-down" style={{ color: '#94a3b8' }}></i>
                  </div>

                  {isMapelDropdownOpen && (
                    <div className={styles.dropdownMenu}>
                      <div className={styles.dropdownSearch}>
                        <input 
                          type="text" 
                          placeholder="Cari mapel..." 
                          value={searchMapel}
                          onChange={(e) => setSearchMapel(e.target.value)}
                          autoFocus
                        />
                      </div>
                      <div className={styles.dropdownList}>
                        {mapelList
                          .filter(m => m.toLowerCase().includes(searchMapel.toLowerCase()))
                          .map((m, i) => (
                            <div 
                              key={i} 
                              className={styles.dropdownItem}
                              onClick={() => {
                                setSelectedMapel(m);
                                setIsMapelDropdownOpen(false);
                                if (m.toLowerCase().includes('program khusus') || m.toLowerCase().includes('proksus')) {
                                  setSelectedJam([1]);
                                } else if (selectedJam.length > 3) {
                                  setSelectedJam(prev => prev.slice(0, 3));
                                }
                              }}
                            >
                              {m}
                            </div>
                          ))}
                        {mapelList.filter(m => m.toLowerCase().includes(searchMapel.toLowerCase())).length === 0 && (
                          <div style={{ padding: '10px', textAlign: 'center', color: '#94a3b8' }}>Mapel tidak ditemukan</div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className={styles.filterGroup}>
                <label>Kelas</label>
                <select 
                  value={selectedKelas} 
                  onChange={(e) => setSelectedKelas(e.target.value)}
                  className={styles.inputField}
                >
                  <option value="">-- Pilih Kelas --</option>
                  {kelasList.map(k => {
                    const gk = extractGradeFromKelas(k);
                    const gJams = gk ? jamPerTingkat[gk] || [] : ALL_JAMS;
                    const suffix =
                      gJams.length === 0
                        ? ' (Ditutup)'
                        : gJams.length < ALL_JAMS.length
                        ? ' (Jam Khusus)'
                        : '';
                    return (
                      <option key={k} value={k}>
                        {k}{suffix}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className={styles.filterGroup}>
                <label>Guru yang Mengajar</label>
                <div className={styles.dropdownContainer}>
                  <div 
                    className={styles.dropdownButton} 
                    onClick={() => {
                      setIsGuruDropdownOpen(!isGuruDropdownOpen);
                      if (!isGuruDropdownOpen) setSearchGuru('');
                    }}
                  >
                    <span style={{ color: selectedGuru ? '#1e293b' : '#94a3b8' }}>
                      {selectedGuru || '-- Pilih Nama Guru --'}
                    </span>
                    <i className="fas fa-chevron-down" style={{ color: '#94a3b8' }}></i>
                  </div>

                  {isGuruDropdownOpen && (
                    <div className={styles.dropdownMenu}>
                      <div className={styles.dropdownSearch}>
                        <input 
                          type="text" 
                          placeholder="Cari guru..." 
                          value={searchGuru}
                          onChange={(e) => setSearchGuru(e.target.value)}
                          autoFocus
                        />
                      </div>
                      <div className={styles.dropdownList}>
                        {guruList
                          .filter(g => g.toLowerCase().includes(searchGuru.toLowerCase()))
                          .map((g, i) => (
                            <div 
                              key={i} 
                              className={styles.dropdownItem}
                              onClick={() => {
                                setSelectedGuru(g);
                                setIsGuruDropdownOpen(false);
                              }}
                            >
                              {g}
                            </div>
                          ))}
                        {guruList.filter(g => g.toLowerCase().includes(searchGuru.toLowerCase())).length === 0 && (
                          <div style={{ padding: '10px', textAlign: 'center', color: '#94a3b8' }}>Guru tidak ditemukan</div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Opsi Guru Pengganti (Inval) */}
              <div style={{
                flex: '1 1 100%',
                background: isGuruPengganti ? '#fffbeb' : '#f8fafc',
                border: `1.5px solid ${isGuruPengganti ? '#f59e0b' : '#e2e8f0'}`,
                borderRadius: 10,
                padding: '12px 16px',
                transition: 'all 0.2s ease',
                marginBottom: 6
              }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', margin: 0, userSelect: 'none' }}>
                  <input
                    type="checkbox"
                    checked={isGuruPengganti}
                    onChange={e => {
                      setIsGuruPengganti(e.target.checked);
                      if (!e.target.checked) setGuruDigantikan('');
                    }}
                    style={{ width: 18, height: 18, accentColor: '#d97706', cursor: 'pointer' }}
                  />
                  <div>
                    <span style={{ fontWeight: 700, fontSize: '0.9rem', color: isGuruPengganti ? '#92400e' : '#334155' }}>
                      <i className="fas fa-user-clock" style={{ marginRight: 6, color: isGuruPengganti ? '#d97706' : '#64748b' }}></i>
                      Sebagai Guru Pengganti (Inval)
                    </span>
                    <span style={{ display: 'block', fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>
                      Centang jika Anda menggantikan jam mengajar guru lain (diperbolehkan jika jam pelajaran bertepatan dengan kelas Anda yang lain).
                    </span>
                  </div>
                </label>

                {isGuruPengganti && (
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed #fde68a' }}>
                    <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#92400e', marginBottom: 6 }}>
                      Pilih Guru yang Digantikan: <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <div style={{ position: 'relative' }}>
                      <input
                        list="list-guru-digantikan-presensi"
                        type="text"
                        value={guruDigantikan}
                        onChange={e => setGuruDigantikan(e.target.value)}
                        placeholder="-- Ketik atau cari nama guru yang berhalangan hadir --"
                        className={styles.inputField}
                        style={{
                          width: '100%',
                          background: '#ffffff',
                          borderColor: '#f59e0b',
                          color: '#1e293b',
                          fontWeight: 600
                        }}
                      />
                      <datalist id="list-guru-digantikan-presensi">
                        {guruList.map((g, idx) => (
                          <option key={idx} value={g} />
                        ))}
                      </datalist>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#b45309', marginTop: 4 }}>
                      <i className="fas fa-info-circle" style={{ marginRight: 4 }}></i>
                      Jam pelajaran untuk entri ini tetap dihitung penuh ke rekap jam mengajar Anda.
                    </div>
                  </div>
                )}
              </div>
              
              <div className={styles.filterGroup} style={{ flex: '1 1 100%' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                  <label style={{ margin: 0 }}>Jam Ke (Bisa pilih lebih dari satu)</label>
                  {hasJamConfig && (
                    <span style={{
                      fontSize: '0.72rem',
                      background: (!waitingForKelas && effectiveJamTersedia.length === 0) ? '#fee2e2' : '#fef3c7',
                      color: (!waitingForKelas && effectiveJamTersedia.length === 0) ? '#b91c1c' : '#b45309',
                      border: `1px solid ${(!waitingForKelas && effectiveJamTersedia.length === 0) ? '#fca5a5' : '#fde68a'}`,
                      borderRadius: 6,
                      padding: '1px 8px',
                      fontWeight: 600
                    }}>
                      <i className={`fas ${(!waitingForKelas && effectiveJamTersedia.length === 0) ? 'fa-ban' : 'fa-cog'}`} style={{ marginRight: 4 }}></i>
                      {waitingForKelas
                        ? `Pilih Kelas Dulu (Aturan Khusus Kls ${restrictedGrades.join(', ')})`
                        : effectiveJamTersedia.length === 0
                        ? `0 Jam (${selectedGrade ? `Kls ${selectedGrade} ` : ''}Ditutup)`
                        : selectedGrade && effectiveJamTersedia.length < ALL_JAMS.length
                        ? `Kls ${selectedGrade}: Jam ${ALL_JAMS.filter(j => !effectiveJamTersedia.includes(j)).join(', ')} Ditutup`
                        : restrictedGrades.length > 0 && !selectedKelas
                        ? `Pengaturan Khusus Kls ${restrictedGrades.join(', ')}`
                        : `${effectiveJamTersedia.length} Jam Aktif${selectedGrade ? ` (Kls ${selectedGrade})` : ''}`}
                    </span>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setShowJamConfig(v => !v)}
                      style={{ fontSize: '0.75rem', background: showJamConfig ? '#e0e7ff' : '#f1f5f9', border: '1px solid #c7d2fe', color: '#4338ca', borderRadius: 6, padding: '2px 10px', cursor: 'pointer', marginLeft: 'auto' }}
                    >
                      <i className="fas fa-sliders-h" style={{ marginRight: 4 }}></i>{showJamConfig ? 'Tutup Pengaturan' : 'Atur Jam'}
                    </button>
                  )}
                </div>

                {hasJamConfig && !waitingForKelas && effectiveJamTersedia.length === 0 && (
                  <div style={{ marginTop: 6, marginBottom: 10, padding: '10px 14px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, color: '#991b1b', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 10 }}>
                    <i className="fas fa-calendar-times" style={{ fontSize: '1.2rem', color: '#ef4444', flexShrink: 0 }}></i>
                    <div>
                      <div style={{ fontWeight: 700 }}>
                        Jurnal Mengajar {selectedGrade ? `Kelas ${selectedGrade} ` : ''}Dinonaktifkan (0 Jam Pelajaran)
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#7f1d1d', marginTop: 2 }}>
                        {konfigKeterangan
                          ? `Keterangan: ${konfigKeterangan}`
                          : `Hari ini diset tanpa jam KBM${selectedGrade ? ` untuk Kelas ${selectedGrade}` : ''}. Guru tidak dapat mengisi jurnal mengajar${selectedGrade ? ` kelas ${selectedGrade}` : ''} pada tanggal ini.`}
                      </div>
                    </div>
                  </div>
                )}

                {hasJamConfig && restrictedGrades.length > 0 && (waitingForKelas || effectiveJamTersedia.length > 0) && (
                  <div style={{ marginTop: 6, marginBottom: 10, padding: '8px 12px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, color: '#92400e', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <i className="fas fa-info-circle" style={{ color: '#d97706', flexShrink: 0 }}></i>
                    <span>
                      {selectedGrade ? (
                        <>
                          Pengaturan <b>Kelas {selectedGrade}</b> pada tanggal ini:{' '}
                          <b>{formatClosedJamsText(effectiveJamTersedia)}</b>.
                          {konfigKeterangan ? ` (${konfigKeterangan})` : ''}
                        </>
                      ) : (
                        <>
                          Pengaturan jam pada tanggal ini:{' '}
                          {GRADE_KEYS.map((g, idx) => (
                            <span key={g}>
                              {idx > 0 ? ' • ' : ''}
                              <b>Kls {g}:</b> {formatClosedJamsText(jamPerTingkat[g] || [])}
                            </span>
                          ))}
                          {konfigKeterangan ? ` (${konfigKeterangan})` : ''}.{' '}
                          <b>Silakan pilih Kelas terlebih dahulu untuk membuka pilihan Jam Ke.</b>
                        </>
                      )}
                    </span>
                  </div>
                )}

                <div className={styles.jamPills}>
                  {ALL_JAMS.map(jam => {
                    const available = !waitingForKelas && effectiveJamTersedia.includes(jam);
                    const isExtra = jam >= 11;
                    const isActive = selectedJam.includes(jam);
                    
                    let customStyle: any = {};
                    if (waitingForKelas) {
                      customStyle = { opacity: 0.45, cursor: 'not-allowed' };
                    } else if (!available) {
                      customStyle = { opacity: 0.25, cursor: 'not-allowed', textDecoration: 'line-through' };
                    } else if (isExtra) {
                      customStyle = {
                        background: isActive ? '#ef4444' : '#fee2e2',
                        color: isActive ? 'white' : '#ef4444',
                        borderColor: isActive ? '#ef4444' : '#fca5a5'
                      };
                    }

                    return (
                      <button
                        key={jam}
                        type="button"
                        onClick={() => available ? toggleJam(jam) : null}
                        className={`${styles.jamPill} ${isActive && !isExtra ? styles.jamPillActive : ''}`}
                        style={customStyle}
                        title={
                          waitingForKelas
                            ? 'Silakan pilih Kelas terlebih dahulu'
                            : !available
                            ? effectiveJamTersedia.length === 0
                              ? 'Jurnal mengajar dinonaktifkan'
                              : `Jam ${jam} tidak tersedia untuk pilihan ini`
                            : `Jam ${jam}`
                        }
                      >
                        {jam}
                      </button>
                    );
                  })}
                  {jamConfigLoading && <span style={{ fontSize: '0.75rem', color: '#94a3b8', marginLeft: 4 }}><i className="fas fa-spinner fa-spin"></i></span>}
                </div>

                {/* Panel konfigurasi jam — admin only (rentang tanggal + pilih multi-kelas 7/8/9) */}
                {isAdmin && showJamConfig && (() => {
                  const targetGrades: GradeKey[] = konfigSelectedGrades.length > 0 ? konfigSelectedGrades : [...GRADE_KEYS];
                  const dateRangeList = expandDateRange(konfigTanggalMulai, konfigTanggalSelesai);

                  const setSelectedGradesJams = (updater: (cur: number[]) => number[]) => {
                    setKonfigJamPerTingkat(prev => {
                      const unionSelected = Array.from(
                        new Set(targetGrades.flatMap(g => prev[g] || []))
                      ).sort((a, b) => a - b);
                      const nextList = updater(unionSelected);
                      const updated = { ...prev };
                      targetGrades.forEach(g => {
                        updated[g] = [...nextList];
                      });
                      return updated;
                    });
                  };

                  const isJamCheckedForTargets = (j: number) =>
                    targetGrades.every(g => (konfigJamPerTingkat[g] || []).includes(j));

                  const allTargetsFull = ALL_JAMS.every(j => isJamCheckedForTargets(j));
                  const allTargetsEmpty = targetGrades.every(g => (konfigJamPerTingkat[g] || []).length === 0);
                  const closedPreviewGrades = getClosedGrades(konfigJamPerTingkat);
                  const restrictedPreviewGrades = getRestrictedGrades(konfigJamPerTingkat);

                  return (
                    <div style={{ marginTop: 12, background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: 10, padding: 16 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                        <p style={{ margin: 0, fontWeight: 700, color: '#0369a1', fontSize: '0.85rem' }}>
                          <i className="fas fa-cog" style={{ marginRight: 6 }}></i>Atur Jam &amp; Buka/Tutup Mengajar Per Rentang Tanggal &amp; Angkatan
                        </p>
                      </div>

                      {/* Pilih Rentang Tanggal (misal Kamis s.d. Sabtu) */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, marginBottom: 12, background: '#ffffff', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', alignItems: 'end' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 700, color: '#334155', marginBottom: 3 }}>
                            Dari Tanggal
                          </label>
                          <input
                            type="date"
                            value={konfigTanggalMulai}
                            onChange={e => {
                              const val = e.target.value;
                              setKonfigTanggalMulai(val);
                              if (!konfigTanggalSelesai || konfigTanggalSelesai < val) {
                                setKonfigTanggalSelesai(val);
                              }
                            }}
                            style={{ width: '100%', padding: '5px 8px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.82rem' }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 700, color: '#334155', marginBottom: 3 }}>
                            Sampai Tanggal
                          </label>
                          <input
                            type="date"
                            value={konfigTanggalSelesai}
                            min={konfigTanggalMulai}
                            onChange={e => setKonfigTanggalSelesai(e.target.value)}
                            style={{ width: '100%', padding: '5px 8px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.82rem' }}
                          />
                        </div>
                        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0369a1', paddingBottom: 4 }}>
                          <i className="fas fa-calendar-week" style={{ marginRight: 5 }}></i>
                          Berlaku untuk {dateRangeList.length} hari
                          {dateRangeList.length > 1 ? ` (${konfigTanggalMulai} s.d. ${konfigTanggalSelesai})` : ''}
                        </div>
                      </div>

                      {/* Ringkasan Status Saat Ini Per Jenjang */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 8, marginBottom: 12 }}>
                        {GRADE_KEYS.map(g => {
                          const jamsForGrade = konfigJamPerTingkat[g] || [];
                          const isOpen = jamsForGrade.length > 0;
                          const isPartial = isOpen && jamsForGrade.length < ALL_JAMS.length;
                          return (
                            <div
                              key={g}
                              style={{
                                background: !isOpen ? '#fef2f2' : isPartial ? '#fffbeb' : '#ffffff',
                                border: `1px solid ${!isOpen ? '#fca5a5' : isPartial ? '#fcd34d' : '#cbd5e1'}`,
                                borderRadius: 8,
                                padding: '8px 10px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8
                              }}
                            >
                              <div>
                                <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#0f172a' }}>Kelas {g}</div>
                                <div style={{ fontSize: '0.71rem', fontWeight: 600, color: !isOpen ? '#dc2626' : isPartial ? '#b45309' : '#15803d' }}>
                                  {formatClosedJamsText(jamsForGrade)}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setKonfigJamPerTingkat(prev => ({
                                    ...prev,
                                    [g]: isOpen && !isPartial ? [] : [...ALL_JAMS]
                                  }))
                                }
                                style={{
                                  border: 'none',
                                  borderRadius: 6,
                                  padding: '4px 9px',
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  background: isOpen && !isPartial ? '#fee2e2' : '#dcfce7',
                                  color: isOpen && !isPartial ? '#b91c1c' : '#15803d',
                                  flexShrink: 0
                                }}
                              >
                                {isOpen && !isPartial ? 'Tutup' : 'Normal'}
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {/* Multi-Select Target Kelas yang Diubah Jamnya */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155' }}>Terapkan jam ke kelas:</span>
                          {GRADE_KEYS.map(g => {
                            const selected = konfigSelectedGrades.includes(g);
                            return (
                              <label
                                key={g}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  fontSize: '0.76rem',
                                  padding: '4px 10px',
                                  borderRadius: 6,
                                  border: `1.5px solid ${selected ? '#0284c7' : '#cbd5e1'}`,
                                  background: selected ? '#e0f2fe' : '#ffffff',
                                  color: selected ? '#0369a1' : '#64748b',
                                  cursor: 'pointer',
                                  fontWeight: 700,
                                  userSelect: 'none'
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={selected}
                                  onChange={() =>
                                    setKonfigSelectedGrades(prev => {
                                      if (prev.includes(g)) {
                                        return prev.length > 1 ? prev.filter(x => x !== g) : prev;
                                      }
                                      return [...prev, g].sort();
                                    })
                                  }
                                  style={{ accentColor: '#0284c7', cursor: 'pointer' }}
                                />
                                Kelas {g}
                              </label>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => setKonfigSelectedGrades([...GRADE_KEYS])}
                            style={{ fontSize: '0.72rem', padding: '4px 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', color: '#475569', cursor: 'pointer', fontWeight: 600 }}
                          >
                            Semua (7,8,9)
                          </button>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => setSelectedGradesJams(() => [...ALL_JAMS])}
                            style={{
                              fontSize: '0.75rem',
                              padding: '3px 8px',
                              borderRadius: 6,
                              border: '1px solid #38bdf8',
                              background: allTargetsFull ? '#0284c7' : '#ffffff',
                              color: allTargetsFull ? '#ffffff' : '#0284c7',
                              cursor: 'pointer',
                              fontWeight: 600
                            }}
                          >
                            <i className="fas fa-check-double" style={{ marginRight: 4 }}></i>Pilih Semua (1-13)
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedGradesJams(() => [])}
                            style={{
                              fontSize: '0.75rem',
                              padding: '3px 8px',
                              borderRadius: 6,
                              border: '1px solid #f87171',
                              background: allTargetsEmpty ? '#ef4444' : '#ffffff',
                              color: allTargetsEmpty ? '#ffffff' : '#ef4444',
                              cursor: 'pointer',
                              fontWeight: 600
                            }}
                          >
                            <i className="fas fa-ban" style={{ marginRight: 4 }}></i>Kosongkan (0 Jam / Tutup)
                          </button>
                        </div>
                      </div>

                      {restrictedPreviewGrades.length > 0 && (
                        <div style={{ marginBottom: 10, padding: '8px 12px', background: closedPreviewGrades.length === GRADE_KEYS.length ? '#fee2e2' : '#fffbeb', border: `1px solid ${closedPreviewGrades.length === GRADE_KEYS.length ? '#fecaca' : '#fde68a'}`, borderRadius: 6, fontSize: '0.78rem', color: closedPreviewGrades.length === GRADE_KEYS.length ? '#991b1b' : '#92400e', fontWeight: 600 }}>
                          <i className="fas fa-info-circle" style={{ marginRight: 6 }}></i>
                          {GRADE_KEYS.map((g, idx) => (
                            <span key={g}>
                              {idx > 0 ? ' • ' : ''}
                              <b>Kls {g}:</b> {formatClosedJamsText(konfigJamPerTingkat[g] || [])}
                            </span>
                          ))}
                        </div>
                      )}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                        {ALL_JAMS.map(j => {
                          const checked = isJamCheckedForTargets(j);
                          return (
                            <label key={j} style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', padding: '4px 10px', background: checked ? '#0284c7' : '#e2e8f0', color: checked ? 'white' : '#475569', borderRadius: 8, fontWeight: 600, fontSize: '0.85rem', userSelect: 'none' }}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedGradesJams(cur =>
                                    cur.includes(j) ? cur.filter(x => x !== j) : [...cur, j].sort((a, b) => a - b)
                                  )
                                }
                                style={{ display: 'none' }}
                              />
                              Jam {j}
                            </label>
                          );
                        })}
                      </div>
                      <div style={{ marginBottom: 8 }}>
                        <input
                          type="text"
                          placeholder="Keterangan (opsional), contoh: Kls 7 & 8 Jam 1-2 Ditutup / Kegiatan Khusus"
                          value={konfigKeterangan}
                          onChange={e => setKonfigKeterangan(e.target.value)}
                          style={{ width: '100%', padding: '6px 10px', border: '1px solid #bae6fd', borderRadius: 6, fontSize: '0.85rem' }}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={async () => {
                            const unionJams = computeUnionJams(konfigJamPerTingkat);
                            const res = await fetch('/api/jam-config', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                tanggal,
                                tanggalMulai: konfigTanggalMulai,
                                tanggalSelesai: konfigTanggalSelesai,
                                jamTersedia: unionJams,
                                jamPerTingkat: konfigJamPerTingkat,
                                keterangan: konfigKeterangan
                              })
                            });
                            const data = await res.json();
                            if (data.success) {
                              if (dateRangeList.includes(tanggal)) {
                                setJamTersedia(unionJams);
                                setJamPerTingkat(konfigJamPerTingkat);
                                setHasJamConfig(true);
                              }
                              setShowJamConfig(false);
                              const dateDesc =
                                dateRangeList.length > 1
                                  ? `${dateRangeList.length} hari (${konfigTanggalMulai} s.d. ${konfigTanggalSelesai})`
                                  : konfigTanggalMulai;
                              Swal.fire({
                                icon: 'success',
                                title: 'Tersimpan!',
                                text: `Konfigurasi jam untuk ${dateDesc} berhasil disimpan.`,
                                timer: 1800,
                                showConfirmButton: false
                              });
                            } else {
                              Swal.fire('Gagal', data.error || 'Gagal menyimpan konfigurasi jam.', 'error');
                            }
                          }}
                          style={{ background: '#0284c7', color: 'white', border: 'none', borderRadius: 8, padding: '6px 16px', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem' }}
                        >
                          <i className="fas fa-save" style={{ marginRight: 4 }}></i>
                          Simpan ({dateRangeList.length > 1 ? `${dateRangeList.length} Hari` : '1 Hari'})
                        </button>
                        {hasJamConfig && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await fetch(
                                `/api/jam-config?tanggalMulai=${encodeURIComponent(konfigTanggalMulai)}&tanggalSelesai=${encodeURIComponent(konfigTanggalSelesai)}`,
                                { method: 'DELETE' }
                              );
                              const data = await res.json();
                              if (data.success) {
                                const fullPerTingkat = createDefaultJamPerTingkat();
                                if (dateRangeList.includes(tanggal)) {
                                  setJamTersedia([...ALL_JAMS]);
                                  setJamPerTingkat(fullPerTingkat);
                                  setHasJamConfig(false);
                                }
                                setKonfigJamPerTingkat(fullPerTingkat);
                                setKonfigKeterangan('');
                                setShowJamConfig(false);
                                Swal.fire({
                                  icon: 'success',
                                  title: 'Direset!',
                                  text: `Konfigurasi jam untuk ${dateRangeList.length > 1 ? `${dateRangeList.length} hari` : konfigTanggalMulai} dihapus (kembali normal 1-13).`,
                                  timer: 1500,
                                  showConfirmButton: false
                                });
                              }
                            }}
                            style={{ background: '#ef4444', color: 'white', border: 'none', borderRadius: 8, padding: '6px 16px', cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem' }}
                          >
                            <i className="fas fa-undo" style={{ marginRight: 4 }}></i>Reset ({dateRangeList.length > 1 ? `${dateRangeList.length} Hari` : 'Semua Jam'})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {selectedKelas ? (
              <div style={{ marginTop: '20px' }}>
                <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold', color: '#334155' }}>
                  Materi Pembelajaran
                </label>
                <textarea 
                  className={styles.inputField}
                  style={{ width: '100%', height: '120px', resize: 'vertical' }}
                  placeholder="Tuliskan materi yang diajarkan pada sesi ini..."
                  value={materi}
                  onChange={(e) => setMateri(e.target.value)}
                />
                <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end' }}>
                  <button 
                    className={styles.submitBtn} 
                    onClick={handleJurnalSubmit} 
                    disabled={isSubmitting || effectiveJamTersedia.length === 0}
                    style={{
                      opacity: (isSubmitting || effectiveJamTersedia.length === 0) ? 0.6 : 1,
                      cursor: (isSubmitting || effectiveJamTersedia.length === 0) ? 'not-allowed' : 'pointer',
                      background: effectiveJamTersedia.length === 0 ? '#94a3b8' : undefined
                    }}
                    title={effectiveJamTersedia.length === 0 ? `Pengisian jurnal dinonaktifkan untuk tanggal ini${selectedGrade ? ` (Kelas ${selectedGrade})` : ''} (0 jam)` : undefined}
                  >
                    <i className={isSubmitting ? "fas fa-spinner fa-spin" : (effectiveJamTersedia.length === 0 ? "fas fa-ban" : "fas fa-save")} style={{ marginRight: '8px' }}></i>
                    {isSubmitting ? 'Menyimpan...' : (effectiveJamTersedia.length === 0 ? `Jurnal${selectedGrade ? ` Kls ${selectedGrade}` : ''} Dinonaktifkan` : 'Simpan Jurnal')}
                  </button>
                </div>
              </div>
            ) : (
              <div className={styles.emptyState}>
                <i className="fas fa-book-open"></i>
                <p>Silakan pilih kelas terlebih dahulu untuk mengisi materi jurnal.</p>
              </div>
            )}
          </div>
        )}


        {activeTab === 'rekap_siswa' && (
          <div className={styles.card}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#1e293b' }}>
                <i className="fas fa-users" style={{ marginRight: 8, color: '#237227' }}></i>
                Rekap Presensi Siswa
              </h2>
              <button onClick={fetchRekapSiswa} style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', padding: '7px 14px', borderRadius: 8, cursor: 'pointer', fontSize: '0.82rem', color: '#475569', display: 'flex', alignItems: 'center', gap: 6 }}>
                <i className="fas fa-sync-alt"></i> Refresh
              </button>
            </div>

            {/* Sub-tabs */}
            <div style={{ display: 'flex', gap: 4, marginBottom: 12, borderBottom: '2px solid #e2e8f0' }}>
              {([{ key: 'semua', label: '📋 Rincian Presensi S/I/A' }, { key: 'alpha', label: `⚠️ Rekap S/I/A (${rsSiaList.length} siswa)` }] as const).map(t => (
                <button key={t.key} onClick={() => setRsSubTab(t.key as 'semua' | 'alpha')}
                  style={{ padding: '8px 16px', border: 'none', background: rsSubTab === t.key ? '#237227' : 'transparent', color: rsSubTab === t.key ? 'white' : '#64748b', borderRadius: '6px 6px 0 0', fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer', transition: 'all 0.2s' }}
                >{t.label}</button>
              ))}
            </div>

            {/* Info Mode Pelaporan Efisien */}
            <div style={{
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              borderRadius: 8,
              padding: '8px 14px',
              marginBottom: 14,
              fontSize: '0.82rem',
              color: '#166534',
              display: 'flex',
              alignItems: 'center',
              gap: 8
            }}>
              <i className="fas fa-info-circle" style={{ color: '#15803d' }}></i>
              <span><strong>Pelaporan Efisien:</strong> Rekap presensi berfokus mencatat ketidakhadiran (Sakit, Izin, Alpha). Siswa tanpa catatan di jam pelajaran tersebut terhitung Hadir penuh.</span>
            </div>

            {/* Filters */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 16, padding: '12px 14px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>Dari Tanggal</label>
                <input type="date" value={rsFilterFrom} onChange={e => setRsFilterFrom(e.target.value)} style={{ padding: '6px 10px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: '0.85rem' }} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>Sampai Tanggal</label>
                <input type="date" value={rsFilterTo} onChange={e => setRsFilterTo(e.target.value)} style={{ padding: '6px 10px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: '0.85rem' }} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>Nama Siswa</label>
                <input type="text" placeholder="Cari nama..." value={rsFilterNama} onChange={e => setRsFilterNama(e.target.value)} style={{ padding: '6px 10px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: '0.85rem', minWidth: 160 }} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>Kelas</label>
                <select value={rsFilterKelas} onChange={e => setRsFilterKelas(e.target.value)} style={{ padding: '6px 10px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: '0.85rem' }}>
                  <option value="">Semua Kelas</option>
                  {rsKelasList.map(k => <option key={k} value={k}>{k}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>Domisili</label>
                <select value={rsFilterDomisili} onChange={e => setRsFilterDomisili(e.target.value)} style={{ padding: '6px 10px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: '0.85rem', minWidth: 120 }}>
                  <option value="">Semua Domisili</option>
                  {rsDomisiliList.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}>Mata Pelajaran</label>
                <select value={rsFilterMapel} onChange={e => setRsFilterMapel(e.target.value)} style={{ padding: '6px 10px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: '0.85rem', minWidth: 150 }}>
                  <option value="">Semua Mapel</option>
                  {rsMapelList.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
                <button onClick={fetchRekapSiswa}
                  style={{ padding: '6px 12px', background: '#237227', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}>
                  <i className="fas fa-search"></i> Terapkan
                </button>
                <button onClick={() => { setRsFilterFrom(''); setRsFilterTo(''); setRsFilterNama(''); setRsFilterKelas(''); setRsFilterDomisili(''); setRsFilterMapel(''); }}
                  style={{ padding: '6px 12px', background: '#fee2e2', color: '#ef4444', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}>
                  <i className="fas fa-times"></i> Reset
                </button>
              </div>
            </div>

            {rekapSiswaLoading ? (
          <InlineLoading message="Memuat data presensi..." />
        ) : rsSubTab === 'semua' ? (
              /* ── TAB SEMUA PRESENSI ── */
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <span style={{ fontSize: '0.82rem', color: '#64748b' }}>{rsFiltered.length} entri</span>
                    {selectedRs.length > 0 && (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', background: '#eff6ff', padding: '4px 10px', borderRadius: 8, border: '1px solid #bfdbfe' }}>
                        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#1e40af', marginRight: 6 }}>{selectedRs.length} terpilih:</span>
                        <button onClick={() => handleMassEdit('S')} style={{ background: '#f59e0b', color: 'white', border: 'none', padding: '4px 8px', borderRadius: 4, cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600 }}>Sakit</button>
                        <button onClick={() => handleMassEdit('I')} style={{ background: '#f97316', color: 'white', border: 'none', padding: '4px 8px', borderRadius: 4, cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600 }}>Izin</button>
                        <button onClick={() => handleMassEdit('A')} style={{ background: '#ef4444', color: 'white', border: 'none', padding: '4px 8px', borderRadius: 4, cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600 }}>Alpha</button>
                        <button onClick={() => handleMassEdit('DELETE')} style={{ background: '#94a3b8', color: 'white', border: 'none', padding: '4px 8px', borderRadius: 4, cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600 }} title="Hapus (Hadir)"><i className="fas fa-trash"></i> Hadir</button>
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <button onClick={handlePilihDobel}
                      style={{ background: '#f59e0b', border: 'none', padding: '7px 14px', borderRadius: 8, cursor: 'pointer', fontSize: '0.82rem', color: 'white', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
                      title="Pilih otomatis data presensi yang ganda untuk dihapus masal">
                      <i className="fas fa-clone"></i> Pilih Data Dobel
                    </button>
                    <button onClick={handleCetakRekapPdfModal}
                      style={{ background: '#dc2626', border: 'none', padding: '7px 14px', borderRadius: 8, cursor: 'pointer', fontSize: '0.82rem', color: 'white', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
                      title="Cetak Rekap Ketidakhadiran Murid per Hari (Format PDF Resmi)">
                      <i className="fas fa-file-pdf"></i> Cetak Rekap PDF
                    </button>
                    <button onClick={() => exportSiswaExcel(rsFiltered)}
                      style={{ background: '#16a34a', border: 'none', padding: '7px 14px', borderRadius: 8, cursor: 'pointer', fontSize: '0.82rem', color: 'white', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                      <i className="fas fa-file-excel"></i> Export Excel ({rsFiltered.length})
                    </button>
                  </div>
                </div>
                {rsFiltered.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '32px 0', color: '#94a3b8' }}>
                    <i className="fas fa-inbox" style={{ fontSize: '2rem', display: 'block', marginBottom: 8 }}></i>
                    Tidak ada data
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                      <thead>
                        <tr style={{ background: '#1e3a5f', color: 'white' }}>
                          <th style={{ padding: '8px 12px', textAlign: 'center', width: 40 }}>
                            <input type="checkbox" 
                              checked={rsFiltered.length > 0 && selectedRs.length === rsFiltered.length}
                              onChange={(e) => setSelectedRs(e.target.checked ? rsFiltered.map(r => r.id) : [])}
                              style={{ cursor: 'pointer' }}
                            />
                          </th>
                          {['No','Tanggal','Nama Siswa','Kelas','Domisili','Mata Pelajaran','Jam Ke','Ket.', 'Aksi'].map(h => (
                            <th key={h} style={{ padding: '8px 12px', textAlign: (h === 'Jam Ke' || h === 'Ket.' || h === 'Aksi') ? 'center' : 'left', whiteSpace: 'nowrap', fontWeight: 700, width: h === 'Jam Ke' ? '120px' : 'auto' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rsFiltered.map((r, i) => (
                          <tr key={`${r.tanggal}-${r.namaSiswa}-${i}`} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? 'white' : '#f8fafc' }}>
                            <td style={{ padding: '7px 12px', textAlign: 'center' }}>
                              <input 
                                type="checkbox" 
                                checked={selectedRs.includes(r.id)}
                                onChange={(e) => setSelectedRs(prev => e.target.checked ? [...prev, r.id] : prev.filter(id => id !== r.id))}
                                style={{ cursor: 'pointer' }}
                              />
                            </td>
                            <td style={{ padding: '7px 12px', color: '#94a3b8' }}>{i + 1}</td>
                            <td style={{ padding: '7px 12px', whiteSpace: 'nowrap' }}>{r.tanggal}</td>
                            <td style={{ padding: '7px 12px', fontWeight: 600 }}>{r.namaSiswa}</td>
                            <td style={{ padding: '7px 12px' }}>{r.kelas}</td>
                            <td style={{ padding: '7px 12px', color: '#64748b' }}>{r.domisili || '-'}</td>
                            <td style={{ padding: '7px 12px', color: '#475569' }}>{r.mapel}</td>
                            <td style={{ padding: '7px 12px', textAlign: 'center', maxWidth: '120px' }}>
                              {editRsId === r.id ? (
                                <input
                                  type="text"
                                  value={editRsJam}
                                  onChange={(e) => setEditRsJam(e.target.value)}
                                  style={{ padding: '4px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.8rem', width: '60px', textAlign: 'center' }}
                                />
                              ) : (
                                <span style={{ display: 'inline-block', background: '#eff6ff', color: '#2563eb', padding: '4px 8px', borderRadius: 20, fontSize: '0.78rem', fontWeight: 600, whiteSpace: 'normal', lineHeight: '1.4' }}>Jam {String(r.jamKe).replace(/,/g, ', ')}</span>
                              )}
                            </td>
                            <td style={{ padding: '7px 12px', textAlign: 'center' }}>
                              {editRsId === r.id ? (
                                <select 
                                  value={editRsStatus} 
                                  onChange={(e) => setEditRsStatus(e.target.value)}
                                  style={{ padding: '4px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
                                >
                                  <option value="S">Sakit (S)</option>
                                  <option value="I">Izin (I)</option>
                                  <option value="A">Alpha (A)</option>
                                  <option value="H">Hadir (Hapus)</option>
                                </select>
                              ) : (
                                <span style={{
                                  background: r.kehadiran === 'A' ? '#fef2f2' : r.kehadiran === 'I' ? '#fff7ed' : '#fefce8',
                                  color: r.kehadiran === 'A' ? '#dc2626' : r.kehadiran === 'I' ? '#ea580c' : '#ca8a04',
                                  padding: '3px 10px', borderRadius: 20, fontSize: '0.8rem', fontWeight: 700
                                }}>{r.kehadiran}</span>
                              )}
                            </td>
                            <td style={{ padding: '7px 12px', textAlign: 'center' }}>
                              {editRsId === r.id ? (
                                <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                                  <button onClick={() => handleSaveRsEdit(r.id)} style={{ background: '#16a34a', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem' }} title="Simpan"><i className="fas fa-check"></i></button>
                                  <button onClick={() => setEditRsId(null)} style={{ background: '#94a3b8', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem' }} title="Batal"><i className="fas fa-times"></i></button>
                                </div>
                              ) : (
                                <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                                  <button onClick={() => { setEditRsId(r.id); setEditRsStatus(r.kehadiran); setEditRsJam(r.jamKe); }} style={{ background: '#f59e0b', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem' }} title="Edit"><i className="fas fa-edit"></i></button>
                                  <button onClick={() => handleDeleteRs(r.id)} style={{ background: '#ef4444', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem' }} title="Hapus"><i className="fas fa-trash"></i></button>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              /* ── TAB REKAP S/I/A ── */
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <span style={{ fontSize: '0.82rem', color: '#64748b' }}>{rsSiaList.length} siswa dengan total S/I/A tercatat</span>
                    <span style={{ fontSize: '0.78rem', background: '#fee2e2', color: '#dc2626', padding: '2px 8px', borderRadius: 20 }}>🔴 = lebih dari atau sama dengan 5 hari</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <button onClick={handleCetakRekapPdfModal}
                      style={{ background: '#dc2626', border: 'none', padding: '7px 14px', borderRadius: 8, cursor: 'pointer', fontSize: '0.82rem', color: 'white', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
                      title="Cetak Rekap Ketidakhadiran Murid per Hari (Format PDF Resmi)">
                      <i className="fas fa-file-pdf"></i> Cetak Rekap PDF
                    </button>
                    <button onClick={() => exportAlphaExcel(rsSiaList)}
                      style={{ background: '#16a34a', border: 'none', padding: '7px 14px', borderRadius: 8, cursor: 'pointer', fontSize: '0.82rem', color: 'white', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                      <i className="fas fa-file-excel"></i> Export Excel
                    </button>
                  </div>
                </div>
                {rsSiaList.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '32px 0', color: '#94a3b8' }}>
                    <i className="fas fa-check-circle" style={{ fontSize: '2rem', color: '#22c55e', display: 'block', marginBottom: 8 }}></i>
                    Semua siswa hadir (Tidak ada catatan S/I/A)
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                      <thead>
                        <tr style={{ background: '#1e3a5f', color: 'white' }}>
                          <th style={{ padding: '8px 14px', textAlign: 'center', width: 44, fontWeight: 700 }}>No</th>
                          <th style={{ padding: '8px 14px', textAlign: 'left', fontWeight: 700 }}>Nama Siswa</th>
                          <th style={{ padding: '8px 14px', textAlign: 'left', fontWeight: 700 }}>Kelas</th>
                          <th style={{ padding: '8px 14px', textAlign: 'left', fontWeight: 700 }}>Domisili</th>
                          <th style={{ padding: '8px 14px', textAlign: 'center', fontWeight: 700, background: '#fbbf24', color: '#1e293b' }}>Sakit (S)</th>
                          <th style={{ padding: '8px 14px', textAlign: 'center', fontWeight: 700, background: '#fb923c', color: 'white' }}>Izin (I)</th>
                          <th style={{ padding: '8px 14px', textAlign: 'center', fontWeight: 700, background: '#ef4444', color: 'white' }}>Alpha (A)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rsSiaList.map((s, i) => {
                          const sDays = s.S / 10;
                          const iDays = s.I / 10;
                          const aDays = s.A / 10;
                          
                          return (
                            <tr key={s.nama} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? 'white' : '#f8fafc' }}>
                              <td style={{ padding: '9px 14px', textAlign: 'center', color: '#94a3b8' }}>{i + 1}</td>
                              <td style={{ padding: '9px 14px', fontWeight: 600, color: '#1e293b' }}>
                                {s.nama}
                              </td>
                              <td style={{ padding: '9px 14px', color: '#475569' }}>{s.kelas}</td>
                              <td style={{ padding: '9px 14px', color: '#64748b' }}>{s.domisili || '-'}</td>
                              <td style={{ padding: '9px 14px', textAlign: 'center', fontWeight: 700, color: sDays >= 5 ? '#dc2626' : s.S > 0 ? '#d97706' : '#94a3b8', background: sDays >= 5 ? '#fee2e2' : 'transparent' }}>{s.S > 0 ? Number(sDays.toFixed(1)) : '-'}</td>
                              <td style={{ padding: '9px 14px', textAlign: 'center', fontWeight: 700, color: iDays >= 5 ? '#dc2626' : s.I > 0 ? '#ea580c' : '#94a3b8', background: iDays >= 5 ? '#fee2e2' : 'transparent' }}>{s.I > 0 ? Number(iDays.toFixed(1)) : '-'}</td>
                              <td style={{ padding: '9px 14px', textAlign: 'center', fontWeight: 700, color: aDays >= 5 ? '#dc2626' : s.A > 0 ? '#7c3aed' : '#94a3b8', background: aDays >= 5 ? '#fee2e2' : 'transparent' }}>{s.A > 0 ? Number(aDays.toFixed(1)) : '-'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Jurnal Piket Tab */}
        {activeTab === 'jurnal_piket' && (
          <div className={styles.card}>
            <h2>Jurnal Piket</h2>
            <datalist id="guru-datalist">
              {guruList.map(g => (
                <option key={g} value={g} />
              ))}
            </datalist>
            <div className={styles.filterSection} style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: 20, marginBottom: 20 }}>
              <div className={styles.filterGroup}>
                <label>Tanggal</label>
                <input 
                  type="date" 
                  value={tanggal} 
                  onChange={(e) => setTanggal(e.target.value)}
                  className={styles.inputField}
                />
              </div>
              <div className={styles.filterGroup}>
                <label>Petugas Piket <span style={{color: 'red'}}>*</span></label>
                <MultiSelectDropdown 
                  options={guruList}
                  selected={jpPetugasPiket}
                  onChange={setJpPetugasPiket}
                  placeholder="Pilih Petugas Piket..."
                  className={styles.inputField}
                />
              </div>
              <div className={styles.filterGroup}>
                <label>Guru Dispo</label>
                <MultiSelectDropdown 
                  options={guruList}
                  selected={jpGuruDispo}
                  onChange={setJpGuruDispo}
                  placeholder="Pilih Guru Dispo..."
                  className={styles.inputField}
                />
              </div>
            </div>

            <div style={{ marginBottom: 15, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.1rem', margin: 0 }}>Daftar Guru Izin / Laporan Kejadian</h3>
              <button 
                onClick={() => setJpEntries([...jpEntries, { guruIzin: '', alasanIzin: '', kelasDitinggalkan: '', materi: '', guruPengganti: '' }])}
                style={{ background: '#3b82f6', color: 'white', border: 'none', padding: '6px 12px', borderRadius: 6, cursor: 'pointer', fontSize: '0.85rem' }}
              >
                <i className="fas fa-plus"></i> Tambah Baris
              </button>
            </div>

            <div style={{ overflowX: 'auto', marginBottom: 20 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                    <th style={{ padding: '10px', textAlign: 'left' }}>No</th>
                    <th style={{ padding: '10px', textAlign: 'left' }}>Nama Guru Izin</th>
                    <th style={{ padding: '10px', textAlign: 'left' }}>Alasan Izin</th>
                    <th style={{ padding: '10px', textAlign: 'left' }}>Kelas Ditinggalkan</th>
                    <th style={{ padding: '10px', textAlign: 'left' }}>Materi / Tugas</th>
                    <th style={{ padding: '10px', textAlign: 'left' }}>Guru Pengganti</th>
                    <th style={{ padding: '10px', textAlign: 'center' }}>Hapus</th>
                  </tr>
                </thead>
                <tbody>
                  {jpEntries.map((entry, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '8px 10px', textAlign: 'center', color: '#64748b' }}>{idx + 1}</td>
                      <td style={{ padding: '8px 10px' }}>
                        <input 
                          type="text" 
                          list="guru-datalist"
                          value={entry.guruIzin}
                          onChange={(e) => {
                            const newEntries = [...jpEntries];
                            newEntries[idx].guruIzin = e.target.value;
                            setJpEntries(newEntries);
                          }}
                          placeholder="Nama Guru"
                          className={styles.inputField}
                          style={{ marginBottom: 0, padding: '6px 10px' }}
                        />
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <input 
                          type="text" 
                          value={entry.alasanIzin}
                          onChange={(e) => {
                            const newEntries = [...jpEntries];
                            newEntries[idx].alasanIzin = e.target.value;
                            setJpEntries(newEntries);
                          }}
                          placeholder="Sakit/Izin/Dinas"
                          className={styles.inputField}
                          style={{ marginBottom: 0, padding: '6px 10px' }}
                        />
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <input 
                          type="text" 
                          value={entry.kelasDitinggalkan}
                          onChange={(e) => {
                            const newEntries = [...jpEntries];
                            newEntries[idx].kelasDitinggalkan = e.target.value;
                            setJpEntries(newEntries);
                          }}
                          placeholder="7A, 8B"
                          className={styles.inputField}
                          style={{ marginBottom: 0, padding: '6px 10px' }}
                        />
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <input 
                          type="text" 
                          value={entry.materi}
                          onChange={(e) => {
                            const newEntries = [...jpEntries];
                            newEntries[idx].materi = e.target.value;
                            setJpEntries(newEntries);
                          }}
                          placeholder="Tugas Mengerjakan LKS"
                          className={styles.inputField}
                          style={{ marginBottom: 0, padding: '6px 10px' }}
                        />
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <input 
                          type="text" 
                          list="guru-datalist"
                          value={entry.guruPengganti}
                          onChange={(e) => {
                            const newEntries = [...jpEntries];
                            newEntries[idx].guruPengganti = e.target.value;
                            setJpEntries(newEntries);
                          }}
                          placeholder="Nama Pengganti"
                          className={styles.inputField}
                          style={{ marginBottom: 0, padding: '6px 10px' }}
                        />
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                        <button 
                          onClick={() => {
                            if (jpEntries.length > 1) {
                              setJpEntries(jpEntries.filter((_, i) => i !== idx));
                            } else {
                              setJpEntries([{ guruIzin: '', alasanIzin: '', kelasDitinggalkan: '', materi: '', guruPengganti: '' }]);
                            }
                          }}
                          style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '5px' }}
                          title="Hapus baris"
                        >
                          <i className="fas fa-trash"></i>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button 
              className={styles.submitBtn} 
              onClick={handleJurnalPiketSubmit}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <> <i className="fas fa-spinner fa-spin"></i> Menyimpan... </>
              ) : (
                <> <i className="fas fa-save"></i> Simpan Jurnal Piket </>
              )}
            </button>
          </div>
        )}

        {/* Rekap Piket Tab */}
        {activeTab === 'rekap_piket' && (
          <div className={styles.card}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
              <h2 style={{ margin: 0 }}>Rekap Jurnal Piket</h2>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <input 
                  type="date" 
                  value={rpFilterFrom} 
                  onChange={(e) => {
                    const val = e.target.value;
                    setRpFilterFrom(val);
                    fetchRekapPiket(val, rpFilterTo);
                  }} 
                  className={styles.inputField} 
                  style={{ marginBottom: 0, padding: '6px 12px', width: 'auto' }} 
                />
                <span>s/d</span>
                <input 
                  type="date" 
                  value={rpFilterTo} 
                  onChange={(e) => {
                    const val = e.target.value;
                    setRpFilterTo(val);
                    fetchRekapPiket(rpFilterFrom, val);
                  }} 
                  className={styles.inputField} 
                  style={{ marginBottom: 0, padding: '6px 12px', width: 'auto' }} 
                />
                
                <button 
                  onClick={async () => {
                    await fetchRekapPiket(rpFilterFrom, rpFilterTo);
                    setShowModalRekapTugas(true);
                  }}
                  style={{ background: '#059669', color: 'white', border: 'none', padding: '8px 16px', borderRadius: 6, cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}
                  title="Lihat rekapitulasi beban tugas piket dan dispo per guru"
                >
                  <i className="fas fa-chart-pie"></i> Rekap Piket &amp; Dispo
                </button>
                <button 
                  onClick={() => window.open(`/presensi/cetak-piket?from=${encodeURIComponent(rpFilterFrom)}&to=${encodeURIComponent(rpFilterTo)}`, '_blank')}
                  style={{ background: '#2563eb', color: 'white', border: 'none', padding: '8px 16px', borderRadius: 6, cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}
                  title="Cetak format resmi Rekapitulasi Tugas Piket & Dispo (PDF / Print)"
                >
                  <i className="fas fa-print"></i> Cetak PDF Rekap
                </button>
                <button 
                  onClick={async () => {
                    const fresh = await fetchRekapPiket(rpFilterFrom, rpFilterTo);
                    exportRekapTugasExcel(fresh && fresh.length > 0 ? fresh : rpFiltered);
                  }}
                  style={{ background: '#d97706', color: 'white', border: 'none', padding: '8px 16px', borderRadius: 6, cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}
                  title="Download langsung file Excel rekap jumlah tugas piket dan dispo"
                >
                  <i className="fas fa-download"></i> Download Rekap
                </button>
                <button 
                  onClick={async () => {
                    const fresh = await fetchRekapPiket(rpFilterFrom, rpFilterTo);
                    exportPiketExcel(fresh && fresh.length > 0 ? fresh : rpFiltered);
                  }}
                  style={{ background: '#16a34a', color: 'white', border: 'none', padding: '8px 16px', borderRadius: 6, cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  <i className="fas fa-file-excel"></i> Export Log Jurnal
                </button>
                <button 
                  onClick={() => fetchRekapPiket(rpFilterFrom, rpFilterTo)}
                  style={{ background: '#3b82f6', color: 'white', border: 'none', padding: '8px 16px', borderRadius: 6, cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}
                  disabled={rekapPiketLoading}
                >
                  <i className={`fas fa-sync-alt ${rekapPiketLoading ? 'fa-spin' : ''}`}></i> Terapkan
                </button>
              </div>
            </div>

            {rekapPiketLoading ? (
          <InlineLoading message="Memuat data rekap piket..." />
        ) : rpFiltered.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '32px 0', color: '#94a3b8' }}>
                <i className="fas fa-inbox" style={{ fontSize: '2rem', display: 'block', marginBottom: 8 }}></i>
                Tidak ada data
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                  <thead>
                    <tr style={{ background: '#1e3a5f', color: 'white' }}>
                      <th style={{ padding: '8px 12px', textAlign: 'left', whiteSpace: 'nowrap', fontWeight: 700 }}>No</th>
                      <th style={{ padding: '8px 12px', textAlign: 'left', whiteSpace: 'nowrap', fontWeight: 700 }}>Tanggal</th>
                      <th style={{ padding: '8px 12px', textAlign: 'left', whiteSpace: 'nowrap', fontWeight: 700 }}>Petugas Piket</th>
                      <th style={{ padding: '8px 12px', textAlign: 'left', whiteSpace: 'nowrap', fontWeight: 700 }}>Guru Dispo</th>
                      <th style={{ padding: '8px 12px', textAlign: 'left', whiteSpace: 'nowrap', fontWeight: 700 }}>Guru Izin</th>
                      <th style={{ padding: '8px 12px', textAlign: 'left', whiteSpace: 'nowrap', fontWeight: 700 }}>Alasan Izin</th>
                      <th style={{ padding: '8px 12px', textAlign: 'left', whiteSpace: 'nowrap', fontWeight: 700 }}>Kls Kosong</th>
                      <th style={{ padding: '8px 12px', textAlign: 'left', whiteSpace: 'nowrap', fontWeight: 700 }}>Materi</th>
                      <th style={{ padding: '8px 12px', textAlign: 'left', whiteSpace: 'nowrap', fontWeight: 700 }}>Pengganti</th>
                      {isAdmin && <th style={{ padding: '8px 12px', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: 700 }}>Aksi</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const rowSpans = new Array(rpFiltered.length).fill(1);
                      for (let i = rpFiltered.length - 1; i > 0; i--) {
                        const current = rpFiltered[i];
                        const prev = rpFiltered[i - 1];
                        if (current.tanggal && current.tanggal === prev.tanggal) {
                          rowSpans[i - 1] += rowSpans[i];
                          rowSpans[i] = 0;
                        }
                      }

                      const groupNumbers = new Array(rpFiltered.length).fill(0);
                      const groupPetugas: string[] = new Array(rpFiltered.length).fill('');
                      const groupDispo: string[] = new Array(rpFiltered.length).fill('');
                      let groupSeq = 0;
                      for (let i = 0; i < rpFiltered.length; i++) {
                        if (rowSpans[i] > 0) {
                          groupSeq += 1;
                          groupNumbers[i] = groupSeq;
                          const slice = rpFiltered.slice(i, i + rowSpans[i]);
                          groupPetugas[i] = slice
                            .map(x => String(x.petugasPiket || '').trim())
                            .sort((a, b) => b.length - a.length)[0] || '';
                          groupDispo[i] = slice
                            .map(x => String(x.guruDispo || '').trim())
                            .sort((a, b) => b.length - a.length)[0] || '';
                        }
                      }
                      
                      return rpFiltered.map((r, i) => (
                        <tr key={r.id || i} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? 'white' : '#f8fafc' }}>
                          {rowSpans[i] > 0 && (
                            <>
                              <td rowSpan={rowSpans[i]} style={{ padding: '7px 12px', color: '#94a3b8', verticalAlign: 'middle' }}>{groupNumbers[i]}</td>
                              <td rowSpan={rowSpans[i]} style={{ padding: '7px 12px', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>{r.tanggal}</td>
                              <td rowSpan={rowSpans[i]} style={{ padding: '7px 12px', fontWeight: 600, verticalAlign: 'middle' }}>{groupPetugas[i] || r.petugasPiket}</td>
                              <td rowSpan={rowSpans[i]} style={{ padding: '7px 12px', fontWeight: 600, verticalAlign: 'middle' }}>{groupDispo[i] || r.guruDispo}</td>
                            </>
                          )}
                          <td style={{ padding: '7px 12px', color: '#b45309', fontWeight: 600 }}>{r.guruIzin}</td>
                          <td style={{ padding: '7px 12px' }}>{r.alasanIzin}</td>
                          <td style={{ padding: '7px 12px', color: '#dc2626', fontWeight: 600 }}>{r.kelasDitinggalkan}</td>
                          <td style={{ padding: '7px 12px' }}>{r.materi}</td>
                          <td style={{ padding: '7px 12px', color: '#16a34a' }}>{r.guruPengganti}</td>
                          {isAdmin && (
                            <td style={{ padding: '7px 12px', textAlign: 'center' }}>
                              <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                                <button
                                  style={{ background: '#f59e0b', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.8rem' }}
                                  onClick={() => setEditingPiket({ ...r, _originalTanggal: r.tanggal })}
                                >
                                  <i className="fas fa-edit"></i> Edit
                                </button>
                                <button
                                  style={{ background: '#ef4444', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.8rem' }}
                                  onClick={() => handleDeletePiket(r.id)}
                                >
                                  <i className="fas fa-trash"></i> Hapus
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'rekap_jurnal' && (
          <div className={styles.card}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: '#1e293b' }}>
                  <i className="fas fa-clipboard-list" style={{ marginRight: 8, color: '#237227' }}></i>
                  Rekap Jurnal Mengajar
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
                  {isAdmin ? 'Data semua guru' : `Data jurnal: ${currentUsername}`}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  onClick={() => handleExportRincianGuruModal()}
                  style={{ background: '#7c3aed', border: 'none', padding: '8px 16px', borderRadius: 8, cursor: 'pointer', fontSize: '0.85rem', color: 'white', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, boxShadow: '0 2px 6px rgba(124,58,237,0.25)' }}
                  title="Export rincian jurnal mengajar guru tertentu pada rentang tanggal tertentu"
                >
                  <i className="fas fa-user-check"></i> Export Rincian Jurnal Guru
                </button>
                <button
                  onClick={handleExportRincianJurnalModal}
                  style={{ background: '#0284c7', border: 'none', padding: '8px 16px', borderRadius: 8, cursor: 'pointer', fontSize: '0.85rem', color: 'white', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, boxShadow: '0 2px 6px rgba(2,132,199,0.25)' }}
                  title="Export rincian jurnal mengajar per kelas atau per guru (Excel / Cetak PDF)"
                >
                  <i className="fas fa-file-export"></i> Export Rincian Jurnal
                </button>
                <button
                  onClick={fetchRekapJurnal}
                  style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', padding: '8px 16px', borderRadius: 8, cursor: 'pointer', fontSize: '0.85rem', color: '#475569', display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  <i className="fas fa-sync-alt"></i> Muat Data
                </button>

              </div>
            </div>

            {/* Filter */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 20, padding: 16, background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>Dari Tanggal</label>
                <input type="date" value={filterFrom} onChange={e => setFilterFrom(e.target.value)}
                  style={{ padding: '7px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: '0.9rem' }} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>Sampai Tanggal</label>
                <input type="date" value={filterTo} onChange={e => setFilterTo(e.target.value)}
                  style={{ padding: '7px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: '0.9rem' }} />
              </div>
              {isAdmin && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, position: 'relative' }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>Filter Guru</label>
                  <div style={{ position: 'relative', minWidth: 220 }}>
                    <div
                      onClick={() => { setIsGuruRekapDropdownOpen(!isGuruRekapDropdownOpen); if (!isGuruRekapDropdownOpen) setSearchGuruRekap(''); }}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: '0.9rem', background: 'white', cursor: 'pointer', minWidth: 220 }}
                    >
                      <span style={{ color: filterGuruRekap ? '#1e293b' : '#94a3b8' }}>
                        {filterGuruRekap || 'Semua Guru'}
                      </span>
                      <i className="fas fa-chevron-down" style={{ color: '#94a3b8', fontSize: '0.75rem' }}></i>
                    </div>
                    {isGuruRekapDropdownOpen && (
                      <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 999, background: 'white', border: '1px solid #e2e8f0', borderRadius: 8, boxShadow: '0 4px 16px rgba(0,0,0,0.12)', marginTop: 2 }}>
                        <div style={{ padding: '8px' }}>
                          <input
                            type="text"
                            placeholder="Cari guru..."
                            value={searchGuruRekap}
                            onChange={e => setSearchGuruRekap(e.target.value)}
                            autoFocus
                            style={{ width: '100%', padding: '6px 10px', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: '0.85rem', boxSizing: 'border-box' }}
                          />
                        </div>
                        <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                          <div
                            onClick={() => { setFilterGuruRekap(''); setIsGuruRekapDropdownOpen(false); }}
                            style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '0.88rem', color: '#64748b', background: !filterGuruRekap ? '#f1f5f9' : 'white' }}
                            onMouseEnter={e => (e.currentTarget.style.background = '#f1f5f9')}
                            onMouseLeave={e => (e.currentTarget.style.background = !filterGuruRekap ? '#f1f5f9' : 'white')}
                          >Semua Guru</div>
                          {guruListRekap
                            .filter(g => g.toLowerCase().includes(searchGuruRekap.toLowerCase()))
                            .map((g, i) => (
                              <div
                                key={i}
                                onClick={() => { setFilterGuruRekap(g); setIsGuruRekapDropdownOpen(false); }}
                                style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '0.88rem', color: '#1e293b', background: filterGuruRekap === g ? '#eff6ff' : 'white' }}
                                onMouseEnter={e => (e.currentTarget.style.background = '#f1f5f9')}
                                onMouseLeave={e => (e.currentTarget.style.background = filterGuruRekap === g ? '#eff6ff' : 'white')}
                              >{g}</div>
                            ))}
                          {guruListRekap.filter(g => g.toLowerCase().includes(searchGuruRekap.toLowerCase())).length === 0 && (
                            <div style={{ padding: '10px', textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem' }}>Guru tidak ditemukan</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>Filter Kelas</label>
                <select value={filterKelasRekap} onChange={e => setFilterKelasRekap(e.target.value)}
                  style={{ padding: '7px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: '0.9rem', minWidth: 150 }}>
                  <option value="">Semua Kelas</option>
                  {Array.from(new Set([...kelasList.map(k => String(k || '').trim()), ...kelasListRekap]))
                    .filter(Boolean)
                    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
                    .map(k => <option key={k} value={k}>{k}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
                <button onClick={fetchRekapJurnal}
                  style={{ padding: '7px 14px', background: '#237227', color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>
                  <i className="fas fa-search"></i> Terapkan
                </button>
                {(filterFrom || filterTo || filterKelasRekap || (isAdmin && filterGuruRekap)) && (
                  <button onClick={() => { setFilterFrom(''); setFilterTo(''); setFilterKelasRekap(''); if (isAdmin) setFilterGuruRekap(''); }}
                    style={{ padding: '7px 14px', background: '#fee2e2', color: '#ef4444', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>
                    <i className="fas fa-times"></i> Reset
                  </button>
                )}
              </div>
            </div>

            {rekapJurnalLoading ? (
          <InlineLoading message="Memuat data jurnal..." />
        ) : rekapJurnalData.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 0', color: '#94a3b8' }}>
                <i className="fas fa-spinner fa-spin" style={{ fontSize: '2rem', display: 'block', marginBottom: 12 }}></i>
                Memuat data jurnal...
              </div>
            ) : (() => {
              const matchName = (a: string, b: string) => { if (!a || !b) return false; return a.trim().toLowerCase().replace(/\s+/g, ' ') === b.trim().toLowerCase().replace(/\s+/g, ' '); };
              const filtered = rekapJurnalData.filter(r => { if (!isAdmin && !matchName(r.namaGuru, currentUsername)) return false; if (filterGuruRekap && !matchName(r.namaGuru, filterGuruRekap)) return false; if (filterKelasRekap && r.kelas !== filterKelasRekap) return false; if (filterFrom && r.tanggal < filterFrom) return false; if (filterTo && r.tanggal > filterTo) return false; return true; });
              filtered.sort((a, b) => { if (a.tanggal > b.tanggal) return -1; if (a.tanggal < b.tanggal) return 1; const jamA = parseInt(a.jamKe.split(',')[0]) || 0; const jamB = parseInt(b.jamKe.split(',')[0]) || 0; return jamA - jamB; });
              return (
                <div>
                  {/* Export buttons tetap tampil meski filtered kosong agar guru bernilai 0 tetap bisa diexport */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10, gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      onClick={() => handleExportProksus(filtered)}
                      style={{ background: '#ecfdf5', border: '1px solid #10b981', padding: '7px 14px', borderRadius: 8, cursor: 'pointer', fontSize: '0.82rem', color: '#059669', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
                    >
                      <i className="fas fa-file-excel"></i> Export Proksus
                    </button>
                    <button
                      onClick={handleExportRincianJurnalModal}
                      style={{ background: '#0284c7', border: 'none', padding: '7px 14px', borderRadius: 8, cursor: 'pointer', fontSize: '0.82rem', color: 'white', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
                      title="Export rincian jurnal mengajar per kelas atau per guru (Excel / Cetak PDF)"
                    >
                      <i className="fas fa-file-export"></i> Export Rincian Jurnal (Kelas / Guru)
                    </button>
                    <button
                      onClick={() => handleExportRincianGuruModal()}
                      style={{ background: '#7c3aed', border: 'none', padding: '7px 14px', borderRadius: 8, cursor: 'pointer', fontSize: '0.82rem', color: 'white', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
                      title="Export rincian jurnal mengajar guru tertentu pada rentang tanggal tertentu"
                    >
                      <i className="fas fa-user-check"></i> Export Rincian Guru
                    </button>
                    <button
                      onClick={() => handleExportExcel(filtered)}
                      style={{ background: '#16a34a', border: 'none', padding: '7px 14px', borderRadius: 8, cursor: 'pointer', fontSize: '0.82rem', color: 'white', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
                    >
                      <i className="fas fa-file-excel"></i> Export Excel ({filtered.length} data)
                    </button>
                  </div>
                  {filtered.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '32px 0', color: '#94a3b8' }}>
                      <i className="fas fa-search" style={{ fontSize: '2rem', display: 'block', marginBottom: 8 }}></i>
                      Tidak ada data jurnal ditemukan
                      {!isAdmin && <p style={{ fontSize: '0.82rem', marginTop: 8 }}>Pastikan nama akun Anda cocok dengan nama guru di jurnal: <strong>{currentUsername}</strong></p>}
                    </div>
                  ) : (
                    <div>
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                        <thead>
                          <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                            <th style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>No</th>
                            <th style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>Tanggal</th>
                            {isAdmin && <th style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>Nama Guru</th>}
                            <th style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>Kelas</th>
                            <th style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>Mata Pelajaran</th>
                            <th style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>Jam Ke</th>
                            <th style={{ padding: '10px 14px', textAlign: 'left', fontWeight: 700, color: '#475569' }}>Materi</th>
                            <th style={{ padding: '10px 14px', textAlign: 'center', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filtered.map((r, i) => {
                            const canManageRow = isAdmin || matchName(r.namaGuru, currentUsername);
                            return (
                            <tr key={r.id || i} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? 'white' : '#fafafa' }}>
                              <td style={{ padding: '10px 14px', color: '#94a3b8' }}>{i + 1}</td>
                              <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', color: '#334155', fontWeight: 500 }}>
                                {r.tanggal ? new Date(r.tanggal).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
                              </td>
                              {isAdmin && (
                                <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                                  <span
                                    onClick={() => handleExportRincianGuruModal(r.namaGuru)}
                                    title={`Klik untuk export rincian jurnal ${r.namaGuru}`}
                                    style={{ background: '#e0e7ff', color: '#4338ca', padding: '3px 10px', borderRadius: 20, fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
                                  >
                                    {r.namaGuru}
                                  </span>
                                </td>
                              )}
                              <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', fontWeight: 600, color: '#1e293b' }}>{r.kelas}</td>
                              <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', color: '#475569' }}>
                                <div>{r.mapel}</div>
                                {r.isGuruPengganti && (
                                  <div style={{ marginTop: 2 }}>
                                    <span style={{
                                      background: '#fef3c7',
                                      color: '#b45309',
                                      border: '1px solid #fde68a',
                                      padding: '1px 6px',
                                      borderRadius: 4,
                                      fontSize: '0.72rem',
                                      fontWeight: 700,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4
                                    }}>
                                      <i className="fas fa-user-clock" style={{ fontSize: '0.68rem' }}></i>
                                      Inval: {r.guruDigantikan || 'Guru Lain'}
                                    </span>
                                  </div>
                                )}
                              </td>
                              <td style={{ padding: '10px 14px', textAlign: 'center' }}>
                                <span style={{ background: /(11|12|13)/.test(r.jamKe) ? '#fee2e2' : '#dcfce7', color: /(11|12|13)/.test(r.jamKe) ? '#ef4444' : '#16a34a', padding: '3px 10px', borderRadius: 20, fontSize: '0.8rem', fontWeight: 600 }}>Jam {r.jamKe}</span>
                              </td>
                              <td style={{ padding: '10px 14px', color: '#475569', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.materi}>{r.materi}</td>
                              <td style={{ padding: '10px 14px', textAlign: 'center' }}>
                                {canManageRow ? (
                                  <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                                    <button
                                      style={{ background: '#f59e0b', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.8rem' }}
                                      onClick={() => setEditingJurnal({ ...r, _originalNamaGuru: r.namaGuru })}
                                    >
                                      <i className="fas fa-edit"></i> Edit
                                    </button>
                                    <button
                                      style={{ background: '#ef4444', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.8rem' }}
                                      onClick={() => handleDeleteJurnal(r.id)}
                                    >
                                      <i className="fas fa-trash"></i> Hapus
                                    </button>
                                  </div>
                                ) : (
                                  <span style={{ color: '#94a3b8' }}>-</span>
                                )}
                              </td>
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      <div style={{ marginTop: 12, fontSize: '0.8rem', color: '#94a3b8', textAlign: 'right' }}>
                        Menampilkan {filtered.length} dari {rekapJurnalData.length} entri
                      </div>
                    </div>
                  </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {editingPiket && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: 'white', padding: '24px', borderRadius: '12px', width: '90%', maxWidth: '600px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#1e293b' }}><i className="fas fa-edit"></i> Edit Jurnal Piket</h3>
              <button onClick={() => !isSavingEditPiket && setEditingPiket(null)} style={{ background: 'none', border: 'none', fontSize: '1.2rem', cursor: 'pointer', color: '#64748b' }}>
                <i className="fas fa-times"></i>
              </button>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Tanggal</label>
                <input type="date" value={editingPiket.tanggal} onChange={e => setEditingPiket({ ...editingPiket, tanggal: e.target.value })} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
              </div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Petugas Piket</label>
                  <input type="text" value={editingPiket.petugasPiket} onChange={e => setEditingPiket({ ...editingPiket, petugasPiket: e.target.value })} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Guru Dispo</label>
                  <input type="text" value={editingPiket.guruDispo} onChange={e => setEditingPiket({ ...editingPiket, guruDispo: e.target.value })} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                </div>
              </div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Guru Izin / Kosong</label>
                  <input type="text" value={editingPiket.guruIzin} onChange={e => setEditingPiket({ ...editingPiket, guruIzin: e.target.value })} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Alasan Izin</label>
                  <input type="text" value={editingPiket.alasanIzin} onChange={e => setEditingPiket({ ...editingPiket, alasanIzin: e.target.value })} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                </div>
              </div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Kelas Kosong</label>
                  <input type="text" value={editingPiket.kelasDitinggalkan} onChange={e => setEditingPiket({ ...editingPiket, kelasDitinggalkan: e.target.value })} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Guru Pengganti</label>
                  <input type="text" value={editingPiket.guruPengganti} onChange={e => setEditingPiket({ ...editingPiket, guruPengganti: e.target.value })} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Materi / Tugas</label>
                <textarea rows={3} value={editingPiket.materi} onChange={e => setEditingPiket({ ...editingPiket, materi: e.target.value })} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', resize: 'vertical' }} />
              </div>

              <div style={{ fontSize: '0.78rem', color: '#64748b', background: '#f8fafc', padding: '8px 10px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                <i className="fas fa-info-circle" style={{ color: '#0ea5e9', marginRight: '6px' }}></i>
                Perubahan <b>Tanggal</b>, <b>Petugas Piket</b>, dan <b>Guru Dispo</b> otomatis diterapkan ke semua baris pada tanggal yang sama.
              </div>

              <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: '4px' }}>
                <button onClick={() => setEditingPiket(null)} disabled={isSavingEditPiket} style={{ padding: '10px 20px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f1f5f9', cursor: 'pointer', fontWeight: 600 }}>Batal</button>
                <button onClick={handleSaveEditPiket} disabled={isSavingEditPiket} style={{ padding: '10px 20px', borderRadius: '8px', border: 'none', background: '#0ea5e9', color: 'white', cursor: 'pointer', fontWeight: 600 }}>
                  {isSavingEditPiket ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {editingJurnal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: 'white', padding: '24px', borderRadius: '12px', width: '90%', maxWidth: '600px', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#1e293b' }}><i className="fas fa-edit"></i> Edit Jurnal Mengajar</h3>
              <button onClick={() => !isSavingEdit && setEditingJurnal(null)} style={{ background: 'none', border: 'none', fontSize: '1.2rem', cursor: 'pointer', color: '#64748b' }}>
                <i className="fas fa-times"></i>
              </button>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Tanggal</label>
                <input type="date" value={editingJurnal.tanggal} onChange={e => setEditingJurnal({ ...editingJurnal, tanggal: e.target.value })} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
              </div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Kelas</label>
                  <input list="list-kelas-edit-jurnal" type="text" value={editingJurnal.kelas} onChange={e => setEditingJurnal({ ...editingJurnal, kelas: e.target.value })} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                  <datalist id="list-kelas-edit-jurnal">
                    {kelasList.map((k, idx) => (
                      <option key={idx} value={k} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Jam Ke (pisahkan dengan koma)</label>
                  <input type="text" value={editingJurnal.jamKe} onChange={e => setEditingJurnal({ ...editingJurnal, jamKe: e.target.value })} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                </div>
              </div>
              
              <div>
                <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Nama Guru</label>
                <input
                  type="text"
                  value={editingJurnal.namaGuru}
                  onChange={e => isAdmin && setEditingJurnal({ ...editingJurnal, namaGuru: e.target.value })}
                  readOnly={!isAdmin}
                  style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: isAdmin ? 'white' : '#f1f5f9',
                    color: isAdmin ? '#1e293b' : '#64748b',
                    cursor: isAdmin ? 'text' : 'not-allowed'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Mata Pelajaran</label>
                <input list="list-mapel-edit-jurnal" type="text" value={editingJurnal.mapel} onChange={e => setEditingJurnal({ ...editingJurnal, mapel: e.target.value })} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1' }} />
                <datalist id="list-mapel-edit-jurnal">
                  {mapelList.map((m, idx) => (
                    <option key={idx} value={m} />
                  ))}
                </datalist>
              </div>

              <div style={{ background: editingJurnal.isGuruPengganti ? '#fffbeb' : '#f8fafc', border: `1px solid ${editingJurnal.isGuruPengganti ? '#f59e0b' : '#e2e8f0'}`, padding: '12px', borderRadius: '8px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0, userSelect: 'none' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(editingJurnal.isGuruPengganti)}
                    onChange={e => setEditingJurnal({
                      ...editingJurnal,
                      isGuruPengganti: e.target.checked,
                      guruDigantikan: e.target.checked ? editingJurnal.guruDigantikan : ''
                    })}
                    style={{ width: 16, height: 16, accentColor: '#d97706' }}
                  />
                  <span style={{ fontSize: '0.88rem', fontWeight: 700, color: editingJurnal.isGuruPengganti ? '#b45309' : '#334155' }}>
                    Sebagai Guru Pengganti (Inval)
                  </span>
                </label>
                {editingJurnal.isGuruPengganti && (
                  <div style={{ marginTop: 10 }}>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#92400e', marginBottom: 4 }}>Guru yang Digantikan:</label>
                    <input
                      list="list-guru-digantikan-edit"
                      type="text"
                      value={editingJurnal.guruDigantikan || ''}
                      onChange={e => setEditingJurnal({ ...editingJurnal, guruDigantikan: e.target.value })}
                      placeholder="Nama guru yang digantikan..."
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #f59e0b', fontSize: '0.88rem', boxSizing: 'border-box' }}
                    />
                    <datalist id="list-guru-digantikan-edit">
                      {guruList.map((g, idx) => (
                        <option key={idx} value={g} />
                      ))}
                    </datalist>
                  </div>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>Materi</label>
                <textarea rows={4} value={editingJurnal.materi} onChange={e => setEditingJurnal({ ...editingJurnal, materi: e.target.value })} style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', resize: 'vertical' }} />
              </div>

              <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: '10px' }}>
                <button onClick={() => setEditingJurnal(null)} disabled={isSavingEdit} style={{ padding: '10px 20px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f1f5f9', cursor: 'pointer', fontWeight: 600 }}>Batal</button>
                <button onClick={handleSaveEditJurnal} disabled={isSavingEdit} style={{ padding: '10px 20px', borderRadius: '8px', border: 'none', background: '#0ea5e9', color: 'white', cursor: 'pointer', fontWeight: 600 }}>
                  {isSavingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showModalRekapTugas && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ background: '#ffffff', borderRadius: '16px', width: '100%', maxWidth: '1050px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)', overflow: 'hidden' }}>
            {/* Modal Header */}
            <div style={{ padding: '18px 24px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.25rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700 }}>
                  <i className="fas fa-chart-pie" style={{ color: '#059669' }}></i>
                  Rekapitulasi Tugas Piket &amp; Dispo Guru
                </h3>
                <div style={{ marginTop: 4, fontSize: '0.875rem', color: '#64748b' }}>
                  Rentang Tanggal: <strong style={{ color: '#0f172a' }}>{rpFilterFrom ? rpFilterFrom.split('-').reverse().join('/') : 'Awal'}</strong> s/d <strong style={{ color: '#0f172a' }}>{rpFilterTo ? rpFilterTo.split('-').reverse().join('/') : 'Akhir'}</strong>
                </div>
              </div>
              <button 
                onClick={() => setShowModalRekapTugas(false)} 
                style={{ background: '#e2e8f0', border: 'none', width: 36, height: 36, borderRadius: '50%', cursor: 'pointer', color: '#475569', fontSize: '1.1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.2s' }}
                title="Tutup Modal"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {/* Modal Subheader / Controls & Summary */}
            <div style={{ padding: '16px 24px', background: '#ffffff', borderBottom: '1px solid #f1f5f9', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Stats Bar */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                <div style={{ background: '#f8fafc', padding: '12px 16px', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.5px' }}>Guru Bertugas</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#1e293b', marginTop: 2 }}>
                    {statsRekapTugas.totalGuruAktif} <span style={{ fontSize: '0.85rem', fontWeight: 500, color: '#64748b' }}>/ {guruList.length} guru</span>
                  </div>
                </div>
                <div style={{ background: '#ecfdf5', padding: '12px 16px', borderRadius: 10, border: '1px solid #a7f3d0' }}>
                  <div style={{ fontSize: '0.75rem', color: '#047857', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.5px' }}>Total Piket</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#065f46', marginTop: 2 }}>
                    {statsRekapTugas.totalPiket} <span style={{ fontSize: '0.85rem', fontWeight: 500 }}>penugasan</span>
                  </div>
                </div>
                <div style={{ background: '#fffbeb', padding: '12px 16px', borderRadius: 10, border: '1px solid #fde68a' }}>
                  <div style={{ fontSize: '0.75rem', color: '#b45309', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.5px' }}>Total Dispo</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#92400e', marginTop: 2 }}>
                    {statsRekapTugas.totalDispo} <span style={{ fontSize: '0.85rem', fontWeight: 500 }}>penugasan</span>
                  </div>
                </div>
              </div>

              {/* Toolbar Filters & Export Button */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', flex: 1 }}>
                  <div style={{ position: 'relative', minWidth: '220px', maxWidth: '340px', flex: 1 }}>
                    <i className="fas fa-search" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}></i>
                    <input 
                      type="text" 
                      placeholder="Cari nama guru..." 
                      value={searchRekapTugas} 
                      onChange={(e) => setSearchRekapTugas(e.target.value)} 
                      style={{ width: '100%', padding: '8px 12px 8px 34px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.875rem' }} 
                    />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', color: '#475569', cursor: 'pointer', userSelect: 'none' }}>
                    <input 
                      type="checkbox" 
                      checked={onlyActiveRekapTugas} 
                      onChange={(e) => setOnlyActiveRekapTugas(e.target.checked)} 
                      style={{ cursor: 'pointer', accentColor: '#059669', width: 16, height: 16 }} 
                    />
                    <span>Hanya yang pernah bertugas (Total &gt; 0)</span>
                  </label>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button 
                    onClick={() => window.open(`/presensi/cetak-piket?from=${encodeURIComponent(rpFilterFrom)}&to=${encodeURIComponent(rpFilterTo)}`, '_blank')}
                    style={{ background: '#2563eb', color: 'white', border: 'none', padding: '9px 18px', borderRadius: 8, cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.875rem', boxShadow: '0 2px 4px rgba(37, 99, 235, 0.2)' }}
                    title="Cetak format resmi Rekapitulasi Tugas Piket & Dispo (PDF / Print)"
                  >
                    <i className="fas fa-print" style={{ fontSize: '1rem' }}></i> Cetak PDF Rekap
                  </button>
                  <button 
                    onClick={() => exportRekapTugasExcel(rpFiltered)}
                    style={{ background: '#059669', color: 'white', border: 'none', padding: '9px 18px', borderRadius: 8, cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.875rem', boxShadow: '0 2px 4px rgba(5, 150, 105, 0.2)' }}
                  >
                    <i className="fas fa-file-excel" style={{ fontSize: '1rem' }}></i> Download Rekap (.xlsx)
                  </button>
                </div>
              </div>
            </div>

            {/* Modal Body / Table */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '0 24px', maxHeight: '52vh' }}>
              {displayedRekapTugas.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '48px 16px', color: '#94a3b8' }}>
                  <i className="fas fa-search" style={{ fontSize: '2.5rem', display: 'block', marginBottom: 12, color: '#cbd5e1' }}></i>
                  <div style={{ fontSize: '1rem', fontWeight: 600, color: '#64748b' }}>Tidak ada data yang cocok</div>
                  <div style={{ fontSize: '0.85rem', marginTop: 4 }}>Coba ubah kata kunci pencarian atau hilangkan centang "Hanya yang pernah bertugas"</div>
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', marginTop: 12 }}>
                  <thead>
                    <tr style={{ background: '#1e3a5f', color: 'white', position: 'sticky', top: 0, zIndex: 10 }}>
                      <th style={{ padding: '10px 12px', textAlign: 'center', width: '50px', fontWeight: 700 }}>No</th>
                      <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700 }}>Nama Guru</th>
                      <th style={{ padding: '10px 12px', textAlign: 'center', width: '110px', fontWeight: 700 }}>Jumlah Piket</th>
                      <th style={{ padding: '10px 12px', textAlign: 'center', width: '110px', fontWeight: 700 }}>Jumlah Dispo</th>
                      <th style={{ padding: '10px 12px', textAlign: 'center', width: '110px', fontWeight: 700 }}>Total Tugas</th>
                      <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700 }}>Rincian Tanggal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedRekapTugas.map((item, idx) => (
                      <tr 
                        key={item.nama} 
                        style={{ borderBottom: '1px solid #e2e8f0', background: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}
                      >
                        <td style={{ padding: '10px 12px', textAlign: 'center', color: '#64748b' }}>{idx + 1}</td>
                        <td style={{ padding: '10px 12px', fontWeight: 600, color: '#1e293b' }}>{item.nama}</td>
                        <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                          <span style={{ 
                            display: 'inline-block', 
                            padding: '3px 10px', 
                            borderRadius: 12, 
                            fontWeight: 700, 
                            fontSize: '0.825rem',
                            background: item.piket > 0 ? '#dcfce7' : '#f1f5f9', 
                            color: item.piket > 0 ? '#15803d' : '#94a3b8' 
                          }}>
                            {item.piket}x
                          </span>
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                          <span style={{ 
                            display: 'inline-block', 
                            padding: '3px 10px', 
                            borderRadius: 12, 
                            fontWeight: 700, 
                            fontSize: '0.825rem',
                            background: item.dispo > 0 ? '#fef3c7' : '#f1f5f9', 
                            color: item.dispo > 0 ? '#b45309' : '#94a3b8' 
                          }}>
                            {item.dispo}x
                          </span>
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                          <span style={{ 
                            display: 'inline-block', 
                            padding: '3px 10px', 
                            borderRadius: 12, 
                            fontWeight: 700, 
                            fontSize: '0.825rem',
                            background: item.total > 0 ? '#e0e7ff' : '#f1f5f9', 
                            color: item.total > 0 ? '#3730a3' : '#94a3b8' 
                          }}>
                            {item.total}x
                          </span>
                        </td>
                        <td style={{ padding: '10px 12px', fontSize: '0.8rem', color: '#475569', lineHeight: 1.5 }}>
                          {item.tglPiket.length > 0 && (
                            <div>
                              <strong style={{ color: '#15803d' }}>Piket ({item.tglPiket.length}):</strong>{' '}
                              {item.tglPiket.map(t => t.split('-').reverse().join('/')).join(', ')}
                            </div>
                          )}
                          {item.tglDispo.length > 0 && (
                            <div style={{ marginTop: item.tglPiket.length > 0 ? 3 : 0 }}>
                              <strong style={{ color: '#b45309' }}>Dispo ({item.tglDispo.length}):</strong>{' '}
                              {item.tglDispo.map(t => t.split('-').reverse().join('/')).join(', ')}
                            </div>
                          )}
                          {item.total === 0 && (
                            <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>-</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Modal Footer */}
            <div style={{ padding: '16px 24px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                Menampilkan <strong>{displayedRekapTugas.length}</strong> guru
              </span>
              <button 
                onClick={() => setShowModalRekapTugas(false)}
                style={{ padding: '8px 20px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#ffffff', color: '#475569', cursor: 'pointer', fontWeight: 600, fontSize: '0.875rem' }}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}






