'use client';
import { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import Swal from 'sweetalert2';
import * as XLSX from 'xlsx';
import styles from './Rekap.module.css';
import ModalAturJalur from '../components/ModalAturJalur';
import ModalPengumumanSpmb from '../components/ModalPengumumanSpmb';
import ModalDaftarUlang from '../components/ModalDaftarUlang';
import ModalMasterSekolah from '../components/ModalMasterSekolah';
import ModalPemetaanJadwalTes from '../components/ModalPemetaanJadwalTes';
import ModalPenerimaanMassal, { TargetSourceMode } from '../components/ModalPenerimaanMassal';
import MonitoringSpmb, { getApplicantLocation, CANONICAL_NPSN_MAP, inferNpsnFromName } from '../components/MonitoringSpmb';
import LoadingScreen from '@/components/LoadingScreen';

export default function RekapSpmb() {
  const router = useRouter();
  const pathname = usePathname();
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Modal states
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [viewerTitle, setViewerTitle] = useState('');
  
  const [isAdmin, setIsAdmin] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showPengumumanModal, setShowPengumumanModal] = useState(false);
  const [showDaftarUlangModal, setShowDaftarUlangModal] = useState(false);
  const [showMasterSekolahModal, setShowMasterSekolahModal] = useState(false);
  const [showPemetaanJadwalModal, setShowPemetaanJadwalModal] = useState(false);
  const [showPenerimaanMassalModal, setShowPenerimaanMassalModal] = useState(false);
  const [penerimaanMassalSource, setPenerimaanMassalSource] = useState<TargetSourceMode>('filter');
  const [selectedForDaftarUlang, setSelectedForDaftarUlang] = useState<any | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Filter States
  const [searchTerm, setSearchTerm] = useState('');
  const [filterJalur, setFilterJalur] = useState('semua');
  const [filterVerifikasiKk, setFilterVerifikasiKk] = useState('semua');
  const [filterVerifikasiRapor, setFilterVerifikasiRapor] = useState('semua');
  const [filterKelulusan, setFilterKelulusan] = useState('semua');
  const [filterJadwal, setFilterJadwal] = useState('semua');
  const [filterDaftarUlang, setFilterDaftarUlang] = useState('semua');
  const [filterSekolah, setFilterSekolah] = useState('');
  const [filterWilayah, setFilterWilayah] = useState('');
  const [sortOrder, setSortOrder] = useState<'terbaru' | 'terlama' | 'asc' | 'desc'>('terbaru');

  // Helper parsing timestamp SPMB
  const parseTimestamp = (item: any): number => {
    const str = item.timestamp || '';
    if (str) {
      const parts = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[,\s]+(\d{1,2})[.:](\d{1,2})[.:](\d{1,2})/);
      if (parts) {
        const [, d, m, y, h, min, s] = parts;
        const t = new Date(Number(y), Number(m) - 1, Number(d), Number(h), Number(min), Number(s)).getTime();
        if (!isNaN(t)) return t;
      }
      const parsed = Date.parse(str);
      if (!isNaN(parsed)) return parsed;
    }
    const numId = Number(item.rowNumber || item.id || 0);
    return !isNaN(numId) ? numId : 0;
  };

  // Pagination States (default 20 pendaftar per halaman)
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(20);

  // Filtered and Sorted data calculation (default: Pendaftar Terbaru ke Terlama)
  const filteredData = data
    .filter(item => {
      // Search Term match
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const matchNama = (item.namaLengkap || '').toLowerCase().includes(q);
        const matchNopes = (item.nomorPendaftaran || '').toLowerCase().includes(q);
        const matchNisn = (item.nisn || '').toLowerCase().includes(q);
        const matchAsal = (item.asalSekolah || '').toLowerCase().includes(q);
        const matchOrtu = (item.namaAyah || '').toLowerCase().includes(q) || (item.namaIbu || '').toLowerCase().includes(q);
        if (!matchNama && !matchNopes && !matchNisn && !matchAsal && !matchOrtu) {
          return false;
        }
      }

      // Filter Jalur
      if (filterJalur !== 'semua') {
        if ((item.jalurPendaftaran || '').toLowerCase() !== filterJalur.toLowerCase()) {
          return false;
        }
      }

      // Filter Verifikasi KK
      if (filterVerifikasiKk !== 'semua') {
        const verifKk = (item.statusVerifikasi || 'menunggu').toLowerCase();
        if (verifKk !== filterVerifikasiKk.toLowerCase()) {
          return false;
        }
      }

      // Filter Verifikasi Rapor
      if (filterVerifikasiRapor !== 'semua') {
        const verifRapor = (item.statusVerifikasiRapor || 'menunggu').toLowerCase();
        if (verifRapor !== filterVerifikasiRapor.toLowerCase()) {
          return false;
        }
      }

      // Filter Kelulusan
      if (filterKelulusan !== 'semua') {
        const lulus = (item.statusKelulusan || 'proses').toLowerCase();
        if (lulus !== filterKelulusan.toLowerCase()) {
          return false;
        }
      }

      // Filter Jadwal
      if (filterJadwal === 'sudah') {
        if (!item.jadwalTes || !item.jadwalTes.trim()) return false;
      } else if (filterJadwal === 'belum') {
        if (item.jadwalTes && item.jadwalTes.trim()) return false;
      }

      // Filter Daftar Ulang
      if (filterDaftarUlang !== 'semua') {
        const biaya = item.biayaDaftarUlang !== undefined && item.biayaDaftarUlang !== '' ? Number(item.biayaDaftarUlang) : 4500000;
        const pot = Number(item.potonganDaftarUlang || 0);
        const tagihan = Math.max(0, biaya - pot);
        const dibayar = Number(item.nominalDibayarDaftarUlang || 0);
        let st = item.statusDaftarUlang || 'belum_bayar';
        if (dibayar >= tagihan && tagihan > 0) st = 'lunas';
        else if (dibayar > 0) st = 'cicilan';
        else if (item.buktiDaftarUlang && dibayar === 0) st = 'menunggu_verifikasi';

        if (filterDaftarUlang === 'lunas' && st !== 'lunas') return false;
        if (filterDaftarUlang === 'cicilan' && st !== 'cicilan') return false;
        if (filterDaftarUlang === 'menunggu_verifikasi' && st !== 'menunggu_verifikasi') return false;
        if (filterDaftarUlang === 'belum_bayar' && st !== 'belum_bayar') return false;
      }

      // Filter Sekolah Asal dari Pemantauan (NPSN & Nama Kanonik)
      if (filterSekolah) {
        const filterVal = filterSekolah.trim().toUpperCase();
        const sNorm = (item.asalSekolah || '').trim().toUpperCase();
        const itemNpsn = (item.npsnSekolahAsal || '').toString().trim().toUpperCase();
        const itemInferred = inferNpsnFromName(item.asalSekolah || '');
        const effectiveNpsn = itemNpsn || itemInferred;

        let match = false;
        if (effectiveNpsn && (effectiveNpsn === filterVal || filterVal.includes(effectiveNpsn))) {
          match = true;
        } else if (sNorm === filterVal) {
          match = true;
        } else if (effectiveNpsn && CANONICAL_NPSN_MAP[effectiveNpsn]) {
          const canonical = CANONICAL_NPSN_MAP[effectiveNpsn].toUpperCase();
          if (canonical === filterVal) match = true;
        }

        if (!match) return false;
      }

      // Filter Wilayah dari Pemantauan
      if (filterWilayah) {
        const loc = getApplicantLocation(item.alamatLengkap || '', item.alamatSekolahAsal || '');
        if (loc !== filterWilayah) return false;
      }

      return true;
    })
    .sort((a, b) => {
      if (sortOrder === 'terbaru') {
        const timeDiff = parseTimestamp(b) - parseTimestamp(a);
        if (timeDiff !== 0) return timeDiff;
        return Number(b.rowNumber || 0) - Number(a.rowNumber || 0);
      }
      if (sortOrder === 'terlama') {
        const timeDiff = parseTimestamp(a) - parseTimestamp(b);
        if (timeDiff !== 0) return timeDiff;
        return Number(a.rowNumber || 0) - Number(b.rowNumber || 0);
      }

      const valA = (a.nomorPendaftaran || '').trim();
      const valB = (b.nomorPendaftaran || '').trim();
      if (!valA && !valB) return 0;
      if (!valA) return 1;
      if (!valB) return -1;
      const cmp = valA.localeCompare(valB, undefined, { numeric: true, sensitivity: 'base' });
      if (cmp !== 0) {
        return sortOrder === 'asc' ? cmp : -cmp;
      }
      return String(a.rowNumber).localeCompare(String(b.rowNumber), undefined, { numeric: true });
    });

  // Reset to page 1 when any filter or sort changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, filterJalur, filterVerifikasiKk, filterVerifikasiRapor, filterKelulusan, filterJadwal, filterDaftarUlang, filterSekolah, filterWilayah, sortOrder]);

  // Pagination calculations
  const totalPages = Math.ceil(filteredData.length / itemsPerPage) || 1;
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, filteredData.length);
  const paginatedData = filteredData.slice(startIndex, startIndex + itemsPerPage);

  const isCurrentPageAllSelected = paginatedData.length > 0 && paginatedData.every(item => selectedIds.includes(item.rowNumber));

  const handleToggleSelect = (id: string) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllCurrentPage = () => {
    const pageIds = paginatedData.map(d => d.rowNumber);
    if (isCurrentPageAllSelected) {
      setSelectedIds(prev => prev.filter(id => !pageIds.includes(id)));
    } else {
      setSelectedIds(prev => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds(filteredData.map(d => d.rowNumber));
  };

  const handleResetFilter = () => {
    setSearchTerm('');
    setFilterJalur('semua');
    setFilterVerifikasiKk('semua');
    setFilterVerifikasiRapor('semua');
    setFilterKelulusan('semua');
    setFilterJadwal('semua');
    setFilterDaftarUlang('semua');
    setFilterSekolah('');
    setFilterWilayah('');
    setSortOrder('terbaru');
    setCurrentPage(1);
  };

  const handleSelectSchoolFilter = (schoolName: string) => {
    setFilterSekolah(schoolName);
    setFilterWilayah('');
    setCurrentPage(1);
    if (typeof window !== 'undefined') {
      const el = document.getElementById('tabel-pendaftar-spmb');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleSelectLocationFilter = (locName: string) => {
    setFilterWilayah(locName);
    setFilterSekolah('');
    setCurrentPage(1);
    if (typeof window !== 'undefined') {
      const el = document.getElementById('tabel-pendaftar-spmb');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleClearMonitoringFilters = () => {
    setFilterSekolah('');
    setFilterWilayah('');
    setCurrentPage(1);
  };

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      if (safeCurrentPage <= 4) {
        pages.push(1, 2, 3, 4, 5, '...', totalPages);
      } else if (safeCurrentPage >= totalPages - 3) {
        pages.push(1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
      } else {
        pages.push(1, '...', safeCurrentPage - 1, safeCurrentPage, safeCurrentPage + 1, '...', totalPages);
      }
    }
    return pages;
  };

  const isFiltered = searchTerm.trim() !== '' || filterJalur !== 'semua' || filterVerifikasiKk !== 'semua' || filterVerifikasiRapor !== 'semua' || filterKelulusan !== 'semua' || filterJadwal !== 'semua' || filterDaftarUlang !== 'semua' || filterSekolah !== '' || filterWilayah !== '' || sortOrder !== 'terbaru';

  const allJalurOptions = Array.from(new Set(data.map(d => d.jalurPendaftaran).filter(Boolean)));
  if (!allJalurOptions.includes('Reguler')) allJalurOptions.push('Reguler');
  if (!allJalurOptions.includes('Inden')) allJalurOptions.push('Inden');
  if (!allJalurOptions.includes('Prestasi')) allJalurOptions.push('Prestasi');

  const handleSetJadwalSelected = async () => {
    if (selectedIds.length === 0) return;

    const { value: jadwalTes } = await Swal.fire({
      title: `Atur Jadwal untuk ${selectedIds.length} Siswa`,
      html: `
        <div style="text-align: left; font-size: 13px; color: #475569; margin-bottom: 12px;">
          Tentukan jadwal wawancara yang akan diterapkan serentak untuk <b>${selectedIds.length} siswa terpilih</b>:
        </div>
      `,
      input: 'text',
      inputPlaceholder: 'Contoh: Sabtu, 24 Mei 2026, Pukul 08.00 WIB (Ruang 1)',
      showCancelButton: true,
      confirmButtonText: 'Terapkan Jadwal',
      cancelButtonText: 'Batal',
      confirmButtonColor: '#0284c7',
      cancelButtonColor: '#94a3b8',
      inputValidator: (val) => {
        if (!val || !val.trim()) {
          return 'Isian jadwal wawancara tidak boleh kosong!';
        }
      }
    });

    if (jadwalTes) {
      try {
        Swal.fire({ title: 'Menerapkan Jadwal...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        const res = await fetch('/api/spmb/jadwal-massal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: selectedIds, jadwalTes: jadwalTes.trim() })
        });
        const resJson = await res.json();
        if (resJson.success) {
          Swal.fire({
            icon: 'success',
            title: 'Berhasil!',
            text: `Jadwal wawancara berhasil diterapkan untuk ${resJson.updatedCount} siswa terpilih.`,
            timer: 2000,
            showConfirmButton: false
          });
          setSelectedIds([]);
          fetchData();
        } else {
          Swal.fire('Gagal', resJson.error || 'Gagal menerapkan jadwal', 'error');
        }
      } catch (e: any) {
        Swal.fire('Error', 'Gagal menghubungi server', 'error');
      }
    }
  };

  const handleClearJadwalSelected = async () => {
    if (selectedIds.length === 0) return;

    const confirm = await Swal.fire({
      title: 'Kosongkan Jadwal?',
      text: `Yakin ingin mengosongkan / menghapus jadwal tes untuk ${selectedIds.length} siswa terpilih?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#94a3b8',
      confirmButtonText: 'Ya, Kosongkan',
      cancelButtonText: 'Batal'
    });

    if (confirm.isConfirmed) {
      try {
        Swal.fire({ title: 'Mengosongkan Jadwal...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
        const res = await fetch('/api/spmb/jadwal-massal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: selectedIds, jadwalTes: '' })
        });
        const resJson = await res.json();
        if (resJson.success) {
          Swal.fire({
            icon: 'success',
            title: 'Berhasil!',
            text: `Jadwal tes telah dikosongkan untuk ${resJson.updatedCount} siswa.`,
            timer: 2000,
            showConfirmButton: false
          });
          setSelectedIds([]);
          fetchData();
        } else {
          Swal.fire('Gagal', resJson.error || 'Gagal mengosongkan jadwal', 'error');
        }
      } catch (e: any) {
        Swal.fire('Error', 'Gagal menghubungi server', 'error');
      }
    }
  };

  const handleSetKelulusanSelected = () => {
    if (selectedIds.length === 0) return;
    setPenerimaanMassalSource('selected');
    setShowPenerimaanMassalModal(true);
  };

  const handleEditCatatanPenerimaan = async (id: string, nama: string, existingCatatan: string) => {
    const { value: text, isConfirmed } = await Swal.fire({
      title: 'Catatan Status Penerimaan',
      html: `
        <div style="text-align: left; font-size: 13px; color: #475569; margin-bottom: 8px;">
          Catatan ini akan ditampilkan pada <b>Portal Murid</b> untuk <b>${nama}</b> (kosongkan untuk menghapus catatan):
        </div>
      `,
      input: 'textarea',
      inputValue: existingCatatan || '',
      inputPlaceholder: 'Contoh: Selamat, ananda diterima. Silakan menyelesaikan daftar ulang sesuai jadwal madrasah.',
      showCancelButton: true,
      confirmButtonColor: '#059669',
      cancelButtonColor: '#94a3b8',
      confirmButtonText: 'Simpan Catatan',
      cancelButtonText: 'Batal'
    });

    if (isConfirmed) {
      const catatan = (text || '').trim();
      try {
        const res = await fetch(`/api/spmb/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ catatanKelulusan: catatan })
        });
        const resJson = await res.json();
        if (resJson.success) {
          setData(prev => prev.map(item => item.rowNumber === id ? { ...item, catatanKelulusan: catatan } : item));
          Swal.fire({ icon: 'success', title: 'Tersimpan', text: 'Catatan penerimaan diperbarui.', timer: 1400, showConfirmButton: false });
        } else {
          Swal.fire('Gagal', resJson.error || 'Gagal menyimpan catatan', 'error');
        }
      } catch {
        Swal.fire('Error', 'Gagal menghubungi server', 'error');
      }
    }
  };

  const handleDelete = async (id: string, nama: string) => {
    const result = await Swal.fire({
      title: 'Hapus Data?',
      text: `Yakin ingin menghapus pendaftar ${nama}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#94a3b8',
      confirmButtonText: 'Ya, Hapus!'
    });

    if (result.isConfirmed) {
      try {
        const res = await fetch(`/api/spmb?id=${id}`, { method: 'DELETE' });
        const resJson = await res.json();
        if (resJson.success) {
          Swal.fire('Terhapus!', 'Data berhasil dihapus.', 'success');
          setData(prev => prev.filter(item => item.rowNumber !== id));
        } else {
          Swal.fire('Gagal', resJson.error, 'error');
        }
      } catch (err) {
        Swal.fire('Error', 'Gagal menghapus data.', 'error');
      }
    }
  };

  const handleUpdateStatus = async (id: string, field: 'statusVerifikasi' | 'statusKelulusan' | 'jadwalTes', value: string) => {
    try {
      const res = await fetch(`/api/spmb/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: value })
      });
      const resJson = await res.json();
      if (resJson.success) {
        setData(prev => prev.map(item => item.rowNumber === id ? { ...item, [field]: value } : item));
      } else {
        Swal.fire('Gagal', resJson.error || 'Gagal mengubah status', 'error');
      }
    } catch (err) {
      Swal.fire('Error', 'Gagal menghubungi server', 'error');
    }
  };

  const handleUpdateVerifikasiKk = async (id: string, nama: string, newStatus: string) => {
    let catatan = '';
    const existingItem = data.find(item => item.rowNumber === id);
    if (newStatus === 'perbaikan') {
      const { value: text, isConfirmed } = await Swal.fire({
        title: 'Catatan Perbaikan Dokumen KK / Akta',
        html: `
          <div style="text-align: left; font-size: 13px; color: #475569; margin-bottom: 8px;">
            Tuliskan catatan perbaikan dokumen identitas / KK untuk <b>${nama}</b> agar orang tua mengetahui bagian yang perlu diperbaiki:
          </div>
        `,
        input: 'textarea',
        inputValue: existingItem?.catatanVerifikasi || '',
        inputPlaceholder: 'Contoh: Foto KK buram/tidak terbaca, mohon unggah ulang foto asli yang jelas atau kirim ke WA Panitia SPMB',
        showCancelButton: true,
        confirmButtonColor: '#059669',
        cancelButtonColor: '#94a3b8',
        confirmButtonText: 'Simpan',
        cancelButtonText: 'Batal'
      });
      if (!isConfirmed) return;
      catatan = text ? text.trim() : (existingItem?.catatanVerifikasi || 'Foto dokumen KK/Akta belum jelas atau perlu dicek ulang. Hubungi Panitia SPMB.');
    }

    try {
      const res = await fetch(`/api/spmb/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          statusVerifikasi: newStatus,
          catatanVerifikasi: catatan
        })
      });
      const resJson = await res.json();
      if (resJson.success) {
        setData(prev => prev.map(item => item.rowNumber === id ? { ...item, statusVerifikasi: newStatus, catatanVerifikasi: catatan } : item));
      } else {
        Swal.fire('Gagal', resJson.error || 'Gagal mengubah status verifikasi KK', 'error');
      }
    } catch (err) {
      Swal.fire('Error', 'Gagal menghubungi server', 'error');
    }
  };

  const handleEditCatatanKk = async (id: string, nama: string, currentCatatan: string, currentStatus: string) => {
    const { value: text, isConfirmed } = await Swal.fire({
      title: 'Catatan Perbaikan Verifikasi KK',
      html: `
        <div style="text-align: left; font-size: 13px; color: #475569; margin-bottom: 8px;">
          Tentukan catatan perbaikan dokumen identitas / KK untuk <b>${nama}</b> agar orang tua mengetahui hal yang perlu diperbaiki:
        </div>
      `,
      input: 'textarea',
      inputValue: currentCatatan,
      inputPlaceholder: 'Contoh: Foto KK buram/terpotong, mohon unggah ulang foto asli yang jelas atau kirim ke WA Panitia SPMB',
      showCancelButton: true,
      confirmButtonColor: '#059669',
      cancelButtonColor: '#94a3b8',
      confirmButtonText: 'Simpan Catatan',
      cancelButtonText: 'Batal'
    });
    if (!isConfirmed) return;

    const finalCatatan = text ? text.trim() : '';
    // Jika ada catatan perbaikan diinput dan status sebelumnya bukan perbaikan, ubah otomatis ke perbaikan
    const newStatus = (currentStatus !== 'perbaikan' && finalCatatan) ? 'perbaikan' : currentStatus;

    try {
      Swal.fire({ title: 'Menyimpan...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      const res = await fetch(`/api/spmb/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          catatanVerifikasi: finalCatatan,
          statusVerifikasi: newStatus
        })
      });
      const resJson = await res.json();
      if (resJson.success) {
        setData(prev => prev.map(item => item.rowNumber === id ? { 
          ...item, 
          catatanVerifikasi: finalCatatan,
          statusVerifikasi: newStatus
        } : item));
        Swal.fire({
          icon: 'success',
          title: 'Tersimpan!',
          text: 'Catatan perbaikan verifikasi KK berhasil diperbarui.',
          timer: 1500,
          showConfirmButton: false
        });
      } else {
        Swal.fire('Gagal', resJson.error || 'Gagal menyimpan catatan', 'error');
      }
    } catch (err) {
      Swal.fire('Error', 'Gagal menghubungi server', 'error');
    }
  };

  const handleUpdateVerifikasiRapor = async (id: string, nama: string, newStatus: string) => {
    let catatan = '';
    const existingItem = data.find(item => item.rowNumber === id);
    if (newStatus === 'perbaikan') {
      const { value: text, isConfirmed } = await Swal.fire({
        title: 'Catatan Perbaikan Berkas Rapor',
        html: `
          <div style="text-align: left; font-size: 13px; color: #475569; margin-bottom: 8px;">
            Tuliskan catatan perbaikan berkas rapor untuk <b>${nama}</b> agar orang tua mengetahui bagian yang perlu diperbaiki:
          </div>
        `,
        input: 'textarea',
        inputValue: existingItem?.catatanVerifikasiRapor || '',
        inputPlaceholder: 'Contoh: FC Rapor semester 2 belum dikumpulkan / nilai tidak terbaca',
        showCancelButton: true,
        confirmButtonColor: '#059669',
        cancelButtonColor: '#94a3b8',
        confirmButtonText: 'Simpan',
        cancelButtonText: 'Batal'
      });
      if (!isConfirmed) return;
      catatan = text ? text.trim() : (existingItem?.catatanVerifikasiRapor || 'Berkas rapor kelas 5 belum lengkap. Silakan serahkan fisik ke madrasah atau kirim file via WA Panitia.');
    }

    try {
      const res = await fetch(`/api/spmb/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          statusVerifikasiRapor: newStatus,
          catatanVerifikasiRapor: catatan
        })
      });
      const resJson = await res.json();
      if (resJson.success) {
        setData(prev => prev.map(item => item.rowNumber === id ? { ...item, statusVerifikasiRapor: newStatus, catatanVerifikasiRapor: catatan } : item));
      } else {
        Swal.fire('Gagal', resJson.error || 'Gagal mengubah status verifikasi rapor', 'error');
      }
    } catch (err) {
      Swal.fire('Error', 'Gagal menghubungi server', 'error');
    }
  };

  const handleEditCatatanRapor = async (id: string, nama: string, currentCatatan: string, currentStatus: string) => {
    const { value: text, isConfirmed } = await Swal.fire({
      title: 'Catatan Perbaikan Verifikasi Rapor',
      html: `
        <div style="text-align: left; font-size: 13px; color: #475569; margin-bottom: 8px;">
          Tentukan catatan perbaikan berkas rapor untuk <b>${nama}</b> agar orang tua mengetahui hal yang perlu diperbaiki:
        </div>
      `,
      input: 'textarea',
      inputValue: currentCatatan,
      inputPlaceholder: 'Contoh: Nilai semester 2 tidak terlihat / halaman belum lengkap',
      showCancelButton: true,
      confirmButtonColor: '#059669',
      cancelButtonColor: '#94a3b8',
      confirmButtonText: 'Simpan Catatan',
      cancelButtonText: 'Batal'
    });
    if (!isConfirmed) return;

    const finalCatatan = text ? text.trim() : '';
    const newStatus = (currentStatus !== 'perbaikan' && finalCatatan) ? 'perbaikan' : currentStatus;

    try {
      Swal.fire({ title: 'Menyimpan...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      const res = await fetch(`/api/spmb/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          catatanVerifikasiRapor: finalCatatan,
          statusVerifikasiRapor: newStatus
        })
      });
      const resJson = await res.json();
      if (resJson.success) {
        setData(prev => prev.map(item => item.rowNumber === id ? { 
          ...item, 
          catatanVerifikasiRapor: finalCatatan,
          statusVerifikasiRapor: newStatus
        } : item));
        Swal.fire({
          icon: 'success',
          title: 'Tersimpan!',
          text: 'Catatan perbaikan verifikasi rapor berhasil diperbarui.',
          timer: 1500,
          showConfirmButton: false
        });
      } else {
        Swal.fire('Gagal', resJson.error || 'Gagal menyimpan catatan', 'error');
      }
    } catch (err) {
      Swal.fire('Error', 'Gagal menghubungi server', 'error');
    }
  };

  const handleEditJadwalTes = async (id: string, nama: string, currentJadwal: string) => {
    const result = await Swal.fire({
      title: 'Atur Jadwal Wawancara',
      html: `
        <div style="text-align: left; font-size: 13px; color: #475569; margin-bottom: 8px;">
          Tentukan jadwal wawancara untuk <b>${nama}</b>.<br/>
          Jadwal ini akan langsung ditampilkan di kartu status portal siswa.
        </div>
      `,
      input: 'text',
      inputValue: currentJadwal || '',
      inputPlaceholder: 'Contoh: Sabtu, 24 Mei 2026, Pukul 08.00 WIB (Ruang 1)',
      showCancelButton: true,
      confirmButtonText: 'Simpan Jadwal',
      cancelButtonText: 'Batal',
      confirmButtonColor: '#059669',
      cancelButtonColor: '#94a3b8',
      showDenyButton: !!currentJadwal,
      denyButtonText: 'Hapus / Kosongkan',
      denyButtonColor: '#ef4444'
    });

    if (result.isConfirmed) {
      await handleUpdateStatus(id, 'jadwalTes', result.value || '');
      Swal.fire({ icon: 'success', title: 'Tersimpan!', text: 'Jadwal wawancara berhasil disimpan.', timer: 1500, showConfirmButton: false });
    } else if (result.isDenied) {
      await handleUpdateStatus(id, 'jadwalTes', '');
      Swal.fire({ icon: 'success', title: 'Dihapus!', text: 'Jadwal wawancara telah dikosongkan.', timer: 1500, showConfirmButton: false });
    }
  };

  const handleAturJadwalMassal = () => {
    setShowPemetaanJadwalModal(true);
  };

  const handleKelulusanMassal = () => {
    setPenerimaanMassalSource(selectedIds.length > 0 ? 'selected' : 'filter');
    setShowPenerimaanMassalModal(true);
  };

  const handleExportExcel = (source: 'filtered' | 'selected' = 'filtered') => {
    const selectedSet = new Set(selectedIds.map(String));
    const exportList =
      source === 'selected'
        ? data.filter(item => selectedSet.has(String(item.rowNumber)))
        : filteredData;

    if (exportList.length === 0) {
      Swal.fire({
        icon: 'info',
        title: 'Tidak Ada Data',
        text: 'Tidak ada data pendaftar yang dapat diekspor ke Excel.',
        confirmButtonColor: '#059669'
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

    const rows = exportList.map((item, idx) => {
      const lokasi = getApplicantLocation(item.alamatLengkap || '', item.alamatSekolahAsal || '');
      const detailJadwal = item.detailJadwalTes || null;
      const pengujiRuang = detailJadwal
        ? [detailJadwal.penguji, detailJadwal.ruang].filter(Boolean).join(' - ')
        : '';

      return {
        'No': idx + 1,
        'Waktu Daftar': item.timestamp || '-',
        'No. Pendaftaran': item.nomorPendaftaran || '-',
        'Nama Lengkap': item.namaLengkap || '-',
        'NISN': item.nisn ? String(item.nisn) : '-',
        'Jenis Kelamin': item.jenisKelamin || '-',
        'Tempat, Tanggal Lahir': item.tempatTanggalLahir || '-',
        'Agama': item.agama || '-',
        'Jalur Pendaftaran': item.jalurPendaftaran || '-',
        'Asal Sekolah': item.asalSekolah || '-',
        'NPSN Asal Sekolah': item.npsnSekolahAsal ? String(item.npsnSekolahAsal) : '-',
        'Alamat Sekolah Asal': item.alamatSekolahAsal || '-',
        'Alamat Lengkap': item.alamatLengkap || '-',
        'Wilayah': lokasi || '-',
        'Nama Ayah': item.namaAyah || '-',
        'Pendidikan Ayah': item.pendidikanAyah || '-',
        'Pekerjaan Ayah': item.pekerjaanAyah || '-',
        'No. WA Ayah': item.nomorWaAyah ? String(item.nomorWaAyah) : '-',
        'Nama Ibu': item.namaIbu || '-',
        'Pendidikan Ibu': item.pendidikanIbu || '-',
        'Pekerjaan Ibu': item.pekerjaanIbu || '-',
        'No. WA Ibu': item.nomorWaIbu ? String(item.nomorWaIbu) : '-',
        'Prestasi': item.prestasi || '-',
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

    // Sheet 1: Data Pendaftar Lengkap
    const wsData = XLSX.utils.json_to_sheet(rows);
    wsData['!cols'] = [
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

    // Sheet 2: Ringkasan per Jalur
    const jalurMap = new Map<string, {
      total: number;
      diterima: number;
      cadangan: number;
      tidakDiterima: number;
      proses: number;
      kkValid: number;
      raporValid: number;
      sudahJadwal: number;
    }>();

    for (const item of exportList) {
      const jalur = item.jalurPendaftaran || 'Reguler';
      if (!jalurMap.has(jalur)) {
        jalurMap.set(jalur, {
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
      const stat = jalurMap.get(jalur)!;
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

    const summaryRows: any[] = Array.from(jalurMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([jalur, s]) => ({
        'Jalur Pendaftaran': jalur,
        'Total Pendaftar': s.total,
        'Diterima': s.diterima,
        'Cadangan': s.cadangan,
        'Tidak Diterima': s.tidakDiterima,
        'Dalam Proses': s.proses,
        'KK Valid': s.kkValid,
        'Rapor Valid': s.raporValid,
        'Sudah Dijadwalkan': s.sudahJadwal,
      }));

    summaryRows.push({
      'Jalur Pendaftaran': 'TOTAL',
      'Total Pendaftar': exportList.length,
      'Diterima': summaryRows.reduce((a, b) => a + b['Diterima'], 0),
      'Cadangan': summaryRows.reduce((a, b) => a + b['Cadangan'], 0),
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

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, wsData, 'Data Pendaftar SPMB');
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan Rekap');

    const dateStamp = new Date().toISOString().slice(0, 10);
    const suffix = source === 'selected' ? '_Terpilih' : isFiltered ? '_Terfilter' : '';
    XLSX.writeFile(wb, `Rekap_Pendaftar_SPMB_${dateStamp}${suffix}.xlsx`);
  };

  useEffect(() => {
    const userStr = localStorage.getItem('keren_user_data');
    if (!userStr) {
      router.replace('/');
      return;
    }
    try {
      const user = JSON.parse(userStr);
      if (user) {
        const role = (user.role || '').toLowerCase();
        setIsAdmin(role === 'admin' || role.includes('admin'));
        setIsAuthorized(true);
      } else {
        router.replace('/');
        return;
      }
    } catch (e) {
      console.error(e);
      router.replace('/');
      return;
    }

    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const urlSekolah = urlParams.get('sekolah');
      const urlWilayah = urlParams.get('wilayah');
      if (urlSekolah) setFilterSekolah(urlSekolah);
      if (urlWilayah) setFilterWilayah(urlWilayah);
    }

    fetchData();
  }, [router]);

  const fetchData = async () => {
    try {
      const res = await fetch('/api/spmb/rekap');
      const result = await res.json();
      if (result.success) {
        setData(result.data);
      } else {
        setError(result.error);
      }
    } catch (err) {
      setError('Gagal memuat data dari server.');
    } finally {
      setLoading(false);
    }
  };

  const openViewer = (url: string, title: string) => {
    setViewerUrl(url);
    setViewerTitle(title);
  };

  const closeViewer = () => {
    setViewerUrl(null);
    setViewerTitle('');
  };

  if (!isAuthorized) {
    return <LoadingScreen message="Memverifikasi hak akses..." />;
  }

  return (
    <div className={styles.container}>
      


      <div className={styles.header}>
        <div className={styles.title}>
          <div className={styles.titleIcon}>
            <i className="fas fa-list-alt"></i>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span>Rekap Pendaftar SPMB</span>
            {!loading && !error && data && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
                <span style={{ fontSize: '0.85rem', color: '#475569', fontWeight: 600 }}>
                  Total: {data.length}
                </span>
                <span style={{ fontSize: '0.78rem', background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }} title="Verifikasi Dokumen Identitas / KK">
                  KK Valid: {data.filter(d => (d.statusVerifikasi || '').toLowerCase() === 'valid').length}
                </span>
                <span style={{ fontSize: '0.78rem', background: '#e0f2fe', color: '#0369a1', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }} title="Verifikasi Berkas FC Rapor">
                  Rapor Valid: {data.filter(d => (d.statusVerifikasiRapor || '').toLowerCase() === 'valid').length}
                </span>
                <span style={{ fontSize: '0.78rem', background: '#fef3c7', color: '#b45309', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }} title="Berkas Rapor Belum Lengkap / Belum Dikumpulkan">
                  Rapor Belum: {data.filter(d => (d.statusVerifikasiRapor || '').toLowerCase() !== 'valid' && (d.statusVerifikasiRapor || '').toLowerCase() !== 'perbaikan').length}
                </span>
                {data.some(d => (d.statusVerifikasiRapor || '').toLowerCase() === 'perbaikan') && (
                  <span style={{ fontSize: '0.78rem', background: '#fee2e2', color: '#b91c1c', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }}>
                    Rapor Perbaikan: {data.filter(d => (d.statusVerifikasiRapor || '').toLowerCase() === 'perbaikan').length}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {isAdmin && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleKelulusanMassal}
              style={{
                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                color: 'white',
                border: 'none',
                padding: '9px 18px',
                borderRadius: '10px',
                fontSize: '0.88rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 2px 4px rgba(5, 150, 105, 0.25)'
              }}
            >
              <i className="fas fa-user-graduate"></i> Status Penerimaan Massal
            </button>

            <button
              type="button"
              onClick={handleAturJadwalMassal}
              style={{
                background: '#0891b2',
                color: 'white',
                border: 'none',
                padding: '9px 18px',
                borderRadius: '10px',
                fontSize: '0.88rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 2px 4px rgba(8, 145, 178, 0.2)'
              }}
            >
              <i className="fas fa-calendar-alt"></i> Jadwal Wawancara Massal
            </button>

            <button
              type="button"
              onClick={() => setShowPengumumanModal(true)}
              style={{
                background: '#0284c7',
                color: 'white',
                border: 'none',
                padding: '9px 18px',
                borderRadius: '10px',
                fontSize: '0.88rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 2px 4px rgba(2, 132, 199, 0.2)'
              }}
            >
              <i className="fas fa-bullhorn"></i> Pengumuman SPMB
            </button>

            <button
              type="button"
              onClick={() => setShowConfigModal(true)}
              style={{
                background: '#047857',
                color: 'white',
                border: 'none',
                padding: '9px 18px',
                borderRadius: '10px',
                fontSize: '0.88rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 2px 4px rgba(4, 120, 87, 0.2)'
              }}
            >
              <i className="fas fa-sliders-h"></i> Atur Jalur SPMB
            </button>

            <button
              type="button"
              onClick={() => setShowMasterSekolahModal(true)}
              style={{
                background: '#0284c7',
                color: 'white',
                border: 'none',
                padding: '9px 18px',
                borderRadius: '10px',
                fontSize: '0.88rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 2px 4px rgba(2, 132, 199, 0.2)'
              }}
            >
              <i className="fas fa-school"></i> Master Asal Sekolah
            </button>
          </div>
        )}
      </div>

      {/* Sub-menu Tabs SPMB */}
      <div style={{
        display: 'flex',
        gap: '8px',
        marginBottom: '20px',
        borderBottom: '2px solid #e2e8f0',
        paddingBottom: '2px',
        overflowX: 'auto'
      }}>
        <div
          style={{
            padding: '10px 18px',
            fontSize: '0.92rem',
            fontWeight: 700,
            color: '#059669',
            borderBottom: '3px solid #059669',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            whiteSpace: 'nowrap',
            cursor: 'default'
          }}
        >
          <i className="fas fa-list-alt"></i> Rekap Tabel Data Siswa
        </div>
        <Link
          href="/spmb/pemantauan"
          style={{
            padding: '10px 18px',
            fontSize: '0.92rem',
            fontWeight: 600,
            color: '#64748b',
            textDecoration: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            whiteSpace: 'nowrap'
          }}
        >
          <i className="fas fa-chart-pie"></i> Menu Pemantauan Input
        </Link>
        <Link
          href="/spmb/pemetaan-kelas"
          style={{
            padding: '10px 18px',
            fontSize: '0.92rem',
            fontWeight: 600,
            color: '#64748b',
            textDecoration: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            whiteSpace: 'nowrap'
          }}
        >
          <i className="fas fa-layer-group"></i> Pemetaan Kelas
        </Link>
        {isAdmin && (
          <Link
            href="/spmb/pembayaran"
            style={{
              padding: '10px 18px',
              fontSize: '0.92rem',
              fontWeight: 600,
              color: '#64748b',
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              whiteSpace: 'nowrap'
            }}
          >
            <i className="fas fa-wallet"></i> Pembayaran &amp; Daftar Ulang
          </Link>
        )}
      </div>

      {/* Banner Filter Aktif (Sekolah / Wilayah) */}
      {(filterSekolah || filterWilayah) && (
        <div style={{
          background: '#ecfdf5',
          border: '1.5px solid #10b981',
          borderRadius: '14px',
          padding: '14px 20px',
          marginBottom: '20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          boxShadow: '0 2px 8px rgba(16, 185, 129, 0.12)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, color: '#065f46', fontSize: '0.92rem', fontWeight: 600 }}>
            <div style={{ width: 36, height: 36, borderRadius: '50%', background: '#d1fae5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#059669', fontSize: '1rem' }}>
              <i className={filterSekolah ? "fas fa-school" : "fas fa-map-marker-alt"}></i>
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#047857' }}>
                Filter Pemantauan Aktif:
              </div>
              <div style={{ fontSize: '1rem', fontWeight: 800, color: '#064e3b' }}>
                {filterSekolah && <>{filterSekolah} <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#047857' }}>({filteredData.length} siswa ditemukan)</span></>}
                {filterWilayah && <>{filterWilayah} <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#047857' }}>({filteredData.length} siswa ditemukan)</span></>}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClearMonitoringFilters}
            style={{
              background: '#dc2626',
              color: 'white',
              border: 'none',
              padding: '8px 16px',
              borderRadius: '10px',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 2px 6px rgba(220, 38, 38, 0.25)',
              transition: 'all 0.2s'
            }}
          >
            <i className="fas fa-times"></i> Hapus Filter &amp; Tampilkan Semua
          </button>
        </div>
      )}

      {/* Filter & Pencarian Bar */}
      <div id="tabel-pendaftar-spmb" style={{
        background: 'white',
        borderRadius: '16px',
        padding: '18px 20px',
        marginBottom: '20px',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
        border: '1px solid #e2e8f0'
      }}>
        {/* Baris 1: Search Box, Counter & Reset */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          marginBottom: '14px',
          flexWrap: 'wrap'
        }}>
          {/* Input Pencarian */}
          <div style={{
            flex: '1 1 300px',
            position: 'relative'
          }}>
            <i className="fas fa-search" style={{
              position: 'absolute',
              left: '14px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#94a3b8',
              fontSize: '14px'
            }}></i>
            <input
              type="text"
              placeholder="Cari nama siswa, no. pendaftaran, NISN, atau asal sekolah..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 14px 10px 38px',
                borderRadius: '10px',
                border: '1.5px solid #cbd5e1',
                fontSize: '13.5px',
                outline: 'none',
                boxSizing: 'border-box',
                background: '#f8fafc'
              }}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                style={{
                  position: 'absolute',
                  right: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                <i className="fas fa-times"></i>
              </button>
            )}
          </div>

          {/* Counter Badge */}
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '9px 14px',
            borderRadius: '8px',
            background: '#f1f5f9',
            color: '#334155',
            fontSize: '13px',
            fontWeight: 700
          }}>
            <i className="fas fa-users" style={{ color: '#047857' }}></i>
            <span>{filteredData.length} dari {data.length} Pendaftar</span>
          </div>

          {/* Tombol Export Excel */}
          <button
            type="button"
            onClick={() => handleExportExcel('filtered')}
            disabled={filteredData.length === 0}
            style={{
              background: filteredData.length === 0 ? '#cbd5e1' : 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
              border: 'none',
              color: 'white',
              padding: '9px 15px',
              borderRadius: '8px',
              fontSize: '12.5px',
              fontWeight: 700,
              cursor: filteredData.length === 0 ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              boxShadow: filteredData.length === 0 ? 'none' : '0 2px 6px rgba(21, 128, 61, 0.25)'
            }}
            title={isFiltered
              ? `Unduh ${filteredData.length} data pendaftar sesuai filter aktif ke file Excel (.xlsx)`
              : `Unduh seluruh ${filteredData.length} data pendaftar ke file Excel (.xlsx)`}
          >
            <i className="fas fa-file-excel"></i>
            <span>{isFiltered ? `Export Excel (${filteredData.length} Terfilter)` : 'Export Excel'}</span>
          </button>

          {/* Tombol Reset Filter */}
          {isFiltered && (
            <button
              type="button"
              onClick={handleResetFilter}
              style={{
                background: '#fee2e2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                padding: '9px 14px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <i className="fas fa-undo-alt"></i> Reset Filter
            </button>
          )}
        </div>

        {/* Baris 2: Dropdown Filters */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '12px'
        }}>
          {/* Filter Jalur */}
          <div>
            <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
              Jalur Pendaftaran
            </label>
            <select
              value={filterJalur}
              onChange={e => setFilterJalur(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1.5px solid #cbd5e1',
                fontSize: '13px',
                background: filterJalur !== 'semua' ? '#ecfdf5' : 'white',
                fontWeight: filterJalur !== 'semua' ? 700 : 500,
                color: filterJalur !== 'semua' ? '#047857' : '#334155',
                outline: 'none',
                cursor: 'pointer',
                boxSizing: 'border-box'
              }}
            >
              <option value="semua">Semua Jalur</option>
              {allJalurOptions.map(j => (
                <option key={j} value={j}>{j}</option>
              ))}
            </select>
          </div>

          {/* Filter Verifikasi KK */}
          <div>
            <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
              Verifikasi KK / Identitas
            </label>
            <select
              value={filterVerifikasiKk}
              onChange={e => setFilterVerifikasiKk(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1.5px solid #cbd5e1',
                fontSize: '13px',
                background: filterVerifikasiKk !== 'semua' ? '#ecfdf5' : 'white',
                fontWeight: filterVerifikasiKk !== 'semua' ? 700 : 500,
                color: filterVerifikasiKk !== 'semua' ? '#047857' : '#334155',
                outline: 'none',
                cursor: 'pointer',
                boxSizing: 'border-box'
              }}
            >
              <option value="semua">Semua KK</option>
              <option value="menunggu">⏳ Menunggu Verifikasi</option>
              <option value="valid">✅ KK Valid</option>
              <option value="perbaikan">⚠️ Perbaikan KK</option>
            </select>
          </div>

          {/* Filter Verifikasi Rapor */}
          <div>
            <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
              Verifikasi FC Rapor
            </label>
            <select
              value={filterVerifikasiRapor}
              onChange={e => setFilterVerifikasiRapor(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1.5px solid #cbd5e1',
                fontSize: '13px',
                background: filterVerifikasiRapor !== 'semua' ? '#ecfdf5' : 'white',
                fontWeight: filterVerifikasiRapor !== 'semua' ? 700 : 500,
                color: filterVerifikasiRapor !== 'semua' ? '#047857' : '#334155',
                outline: 'none',
                cursor: 'pointer',
                boxSizing: 'border-box'
              }}
            >
              <option value="semua">Semua Rapor</option>
              <option value="menunggu">⏳ Belum Dikumpulkan</option>
              <option value="valid">✅ Rapor Valid</option>
              <option value="perbaikan">⚠️ Perbaikan Rapor</option>
            </select>
          </div>

          {/* Filter Jadwal Wawancara */}
          <div>
            <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
              Jadwal Wawancara
            </label>
            <select
              value={filterJadwal}
              onChange={e => setFilterJadwal(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1.5px solid #cbd5e1',
                fontSize: '13px',
                background: filterJadwal !== 'semua' ? '#e0f2fe' : 'white',
                fontWeight: filterJadwal !== 'semua' ? 700 : 500,
                color: filterJadwal !== 'semua' ? '#0284c7' : '#334155',
                outline: 'none',
                cursor: 'pointer',
                boxSizing: 'border-box'
              }}
            >
              <option value="semua">Semua Jadwal</option>
              <option value="sudah">Sudah Dijadwalkan</option>
              <option value="belum">Belum Dijadwalkan</option>
            </select>
          </div>

          {/* Filter Status Penerimaan */}
          <div>
            <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
              Status Penerimaan
            </label>
            <select
              value={filterKelulusan}
              onChange={e => setFilterKelulusan(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1.5px solid #cbd5e1',
                fontSize: '13px',
                background: filterKelulusan !== 'semua' ? '#ecfdf5' : 'white',
                fontWeight: filterKelulusan !== 'semua' ? 700 : 500,
                color: filterKelulusan !== 'semua' ? '#047857' : '#334155',
                outline: 'none',
                cursor: 'pointer',
                boxSizing: 'border-box'
              }}
            >
              <option value="semua">Semua Status Penerimaan</option>
              <option value="proses">Dalam Proses</option>
              <option value="diterima">Diterima</option>
              <option value="cadangan">Cadangan</option>
              <option value="tidak_diterima">Tidak Diterima</option>
            </select>
          </div>

          {isAdmin && (
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                Pembayaran &amp; DPP
              </label>
              <Link
                href="/spmb/pembayaran"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: '#ecfdf5',
                  color: '#047857',
                  border: '1.5px solid #a7f3d0',
                  fontSize: '13px',
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  boxSizing: 'border-box'
                }}
              >
                <i className="fas fa-wallet"></i> Menu Pembayaran &rarr;
              </Link>
            </div>
          )}

          {/* Urutan Pendaftar */}
          <div>
            <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
              Urutan Pendaftar
            </label>
            <select
              value={sortOrder}
              onChange={e => setSortOrder(e.target.value as any)}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1.5px solid #cbd5e1',
                fontSize: '13px',
                background: sortOrder !== 'terbaru' ? '#eff6ff' : 'white',
                fontWeight: sortOrder !== 'terbaru' ? 700 : 500,
                color: sortOrder !== 'terbaru' ? '#1d4ed8' : '#334155',
                outline: 'none',
                cursor: 'pointer',
                boxSizing: 'border-box'
              }}
            >
              <option value="terbaru">⏰ Pendaftar: Terbaru &rarr; Terlama</option>
              <option value="terlama">⏰ Pendaftar: Terlama &rarr; Terbaru</option>
              <option value="asc">🔢 No. Reg: Kecil &rarr; Besar (A-Z)</option>
              <option value="desc">🔢 No. Reg: Besar &rarr; Kecil (Z-A)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Floating / Sticky Bulk Action Bar for Selected Students */}
      {isAdmin && selectedIds.length > 0 && (
        <div style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
          color: 'white',
          padding: '14px 20px',
          borderRadius: '14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '16px',
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.25)',
          border: '1px solid #334155',
          flexWrap: 'wrap',
          gap: '12px',
          position: 'sticky',
          top: '12px',
          zIndex: 100
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              background: '#0284c7',
              color: 'white',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '13px'
            }}>
              {selectedIds.length}
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '14px' }}>
                {selectedIds.length} Siswa Terpilih
              </div>
              <div style={{ fontSize: '11.5px', color: '#94a3b8' }}>
                Terapkan status penerimaan, jadwal wawancara, atau kosongkan jadwal secara serentak
              </div>
            </div>
            {selectedIds.length < filteredData.length && (
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                style={{
                  background: 'rgba(2, 132, 199, 0.25)',
                  color: '#38bdf8',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                  padding: '5px 12px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  marginLeft: '8px'
                }}
              >
                Pilih Semua {filteredData.length} Siswa
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleSetKelulusanSelected}
              style={{
                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                color: 'white',
                border: 'none',
                padding: '9px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 6px rgba(16, 185, 129, 0.3)'
              }}
            >
              <i className="fas fa-user-graduate"></i> Set Penerimaan ({selectedIds.length} Siswa)
            </button>

            <button
              type="button"
              onClick={handleSetJadwalSelected}
              style={{
                background: '#0284c7',
                color: 'white',
                border: 'none',
                padding: '9px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 6px rgba(2, 132, 199, 0.3)'
              }}
            >
              <i className="fas fa-calendar-check"></i> Atur Jadwal ({selectedIds.length} Siswa)
            </button>

            <button
              type="button"
              onClick={handleClearJadwalSelected}
              style={{
                background: '#ef4444',
                color: 'white',
                border: 'none',
                padding: '9px 14px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <i className="fas fa-calendar-times"></i> Kosongkan Jadwal
            </button>

            <button
              type="button"
              onClick={() => handleExportExcel('selected')}
              style={{
                background: '#15803d',
                color: 'white',
                border: 'none',
                padding: '9px 14px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <i className="fas fa-file-excel"></i> Export Excel ({selectedIds.length})
            </button>

            <button
              type="button"
              onClick={() => setSelectedIds([])}
              style={{
                background: 'rgba(255, 255, 255, 0.1)',
                color: '#e2e8f0',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                padding: '8px 14px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Batal
            </button>
          </div>
        </div>
      )}

      <div className={styles.card}>
        {loading ? (
          <div className={styles.loadingState}>
            <i className={`fas fa-spinner ${styles.loadingSpinner}`}></i>
            Mengambil data pendaftar terbaru...
          </div>
        ) : error ? (
          <div className={styles.emptyState}>
            <i className="fas fa-exclamation-triangle" style={{ fontSize: '3rem', color: '#ef4444' }}></i>
            <p>{error}</p>
          </div>
        ) : data.length === 0 ? (
          <div className={styles.emptyState}>
            <i className="fas fa-folder-open" style={{ fontSize: '3rem' }}></i>
            <p>Belum ada data pendaftar yang masuk.</p>
          </div>
        ) : filteredData.length === 0 ? (
          <div className={styles.emptyState}>
            <i className="fas fa-search" style={{ fontSize: '2.5rem', color: '#94a3b8' }}></i>
            <p style={{ marginTop: '12px', fontSize: '15px', fontWeight: 700, color: '#334155' }}>
              Tidak ada pendaftar yang cocok dengan filter.
            </p>
            <p style={{ margin: '4px 0 16px 0', fontSize: '13px', color: '#64748b' }}>
              Coba sesuaikan kata kunci pencarian atau reset filter.
            </p>
            <button
              type="button"
              onClick={handleResetFilter}
              style={{
                background: '#047857',
                color: 'white',
                border: 'none',
                padding: '8px 18px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <>
            <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  {isAdmin && (
                    <th style={{ width: '40px', textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={isCurrentPageAllSelected}
                        onChange={handleSelectAllCurrentPage}
                        style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#047857' }}
                        title="Pilih Semua Siswa di Halaman Ini"
                      />
                    </th>
                  )}
                  <th
                    onClick={() => setSortOrder(prev => prev === 'terbaru' ? 'terlama' : 'terbaru')}
                    style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}
                    title="Klik untuk mengubah urutan waktu pendaftaran (terbaru/terlama)"
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
                      <span>Waktu Daftar</span>
                      {(sortOrder === 'terbaru' || sortOrder === 'terlama') && (
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: '#ecfdf5',
                          color: '#047857',
                          border: '1px solid #a7f3d0',
                          borderRadius: '4px',
                          padding: '1px 6px',
                          fontSize: '10.5px',
                          fontWeight: 700
                        }}>
                          <i className={`fas fa-sort-amount-${sortOrder === 'terlama' ? 'up' : 'down'}`} style={{ marginRight: '4px' }}></i>
                          {sortOrder === 'terlama' ? 'Terlama' : 'Terbaru'}
                        </span>
                      )}
                    </div>
                  </th>
                  <th
                    onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                    style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}
                    title="Klik untuk mengubah urutan No. Registrasi"
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <span>No. Reg & Nama</span>
                      {(sortOrder === 'asc' || sortOrder === 'desc') && (
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: '#eff6ff',
                          color: '#1d4ed8',
                          border: '1px solid #bfdbfe',
                          borderRadius: '4px',
                          padding: '1px 6px',
                          fontSize: '11px',
                          fontWeight: 700
                        }}>
                          <i className={`fas fa-sort-numeric-${sortOrder === 'asc' ? 'down' : 'up-alt'}`} style={{ marginRight: '4px' }}></i>
                          {sortOrder === 'asc' ? '1-9' : '9-1'}
                        </span>
                      )}
                    </div>
                  </th>
                  <th>Jalur</th>
                  <th>Verifikasi KK</th>
                  <th>Verifikasi Rapor</th>
                  <th>Jadwal Wawancara</th>
                  <th>Status Penerimaan</th>
                  <th>Asal Sekolah</th>
                  <th>No. WA Ayah</th>
                  <th>No. WA Ibu</th>
                  <th>Berkas</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {paginatedData.map((item) => (
                  <tr key={item.id} style={{ background: selectedIds.includes(item.rowNumber) ? '#f0fdf4' : undefined }}>
                    {isAdmin && (
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(item.rowNumber)}
                          onChange={() => handleToggleSelect(item.rowNumber)}
                          style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#047857' }}
                        />
                      </td>
                    )}
                    <td>
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                        {item.timestamp.split(' ')[0]}
                      </div>
                      <div style={{ fontWeight: 600 }}>
                        {item.timestamp.split(' ')[1]}
                      </div>
                    </td>
                    <td>
                      <div style={{
                        display: 'inline-block',
                        background: '#ecfdf5',
                        color: '#047857',
                        border: '1px solid #a7f3d0',
                        padding: '2px 8px',
                        borderRadius: '6px',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        marginBottom: '4px'
                      }}>
                        {item.nomorPendaftaran || '-'}
                      </div>
                      <div style={{ fontWeight: 700 }}>{item.namaLengkap}</div>
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>NISN: {item.nisn}</div>
                    </td>
                    <td>
                      <span className={`${styles.badge} ${styles[item.jalurPendaftaran] || styles.Reguler}`}>
                        {item.jalurPendaftaran}
                      </span>
                    </td>
                    {/* Verifikasi KK / Identitas */}
                    <td style={{ minWidth: '170px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        {isAdmin ? (
                          <select
                            value={item.statusVerifikasi || 'menunggu'}
                            onChange={(e) => handleUpdateVerifikasiKk(item.rowNumber, item.namaLengkap, e.target.value)}
                            style={{
                              padding: '6px 8px',
                              borderRadius: '6px',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              border: '1.5px solid',
                              borderColor: item.statusVerifikasi === 'valid' ? '#86efac' : item.statusVerifikasi === 'perbaikan' ? '#fca5a5' : '#fde68a',
                              background: item.statusVerifikasi === 'valid' ? '#f0fdf4' : item.statusVerifikasi === 'perbaikan' ? '#fef2f2' : '#fffbeb',
                              color: item.statusVerifikasi === 'valid' ? '#15803d' : item.statusVerifikasi === 'perbaikan' ? '#b91c1c' : '#b45309',
                              cursor: 'pointer',
                              outline: 'none'
                            }}
                            title="Klik untuk mengubah status verifikasi identitas / KK"
                          >
                            <option value="menunggu">⏳ Menunggu</option>
                            <option value="valid">✅ Valid</option>
                            <option value="perbaikan">⚠️ Perbaikan</option>
                          </select>
                        ) : (
                          <span style={{
                            padding: '4px 10px',
                            borderRadius: '6px',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            background: item.statusVerifikasi === 'valid' ? '#dcfce7' : item.statusVerifikasi === 'perbaikan' ? '#fee2e2' : '#fef3c7',
                            color: item.statusVerifikasi === 'valid' ? '#15803d' : item.statusVerifikasi === 'perbaikan' ? '#b91c1c' : '#b45309',
                            border: `1px solid ${item.statusVerifikasi === 'valid' ? '#bbf7d0' : item.statusVerifikasi === 'perbaikan' ? '#fecaca' : '#fde68a'}`
                          }}>
                            {item.statusVerifikasi === 'valid' ? '✅ Valid' : item.statusVerifikasi === 'perbaikan' ? '⚠️ Perlu Perbaikan' : '⏳ Menunggu'}
                          </span>
                        )}

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleEditCatatanKk(item.rowNumber, item.namaLengkap, item.catatanVerifikasi || '', item.statusVerifikasi || 'menunggu')}
                            style={{
                              padding: '4px 7px',
                              background: item.catatanVerifikasi ? '#fee2e2' : '#f1f5f9',
                              border: `1px solid ${item.catatanVerifikasi ? '#fca5a5' : '#cbd5e1'}`,
                              borderRadius: '6px',
                              fontSize: '11px',
                              color: item.catatanVerifikasi ? '#b91c1c' : '#475569',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px'
                            }}
                            title="Ubah / Tambah Catatan Perbaikan KK"
                          >
                            <i className="fas fa-edit" style={{ fontSize: '10px' }}></i>
                            {item.catatanVerifikasi ? 'Catatan' : '+ Catatan'}
                          </button>
                        )}
                      </div>

                      {/* Kotak Catatan Perbaikan KK untuk Orang Tua & Admin */}
                      {(item.statusVerifikasi === 'perbaikan' || item.catatanVerifikasi) && (
                        <div style={{
                          marginTop: '6px',
                          padding: '6px 9px',
                          background: item.statusVerifikasi === 'perbaikan' ? '#fff1f2' : '#f8fafc',
                          border: `1px solid ${item.statusVerifikasi === 'perbaikan' ? '#fecdd3' : '#e2e8f0'}`,
                          borderRadius: '6px',
                          fontSize: '0.74rem',
                          color: item.statusVerifikasi === 'perbaikan' ? '#9f1239' : '#334155',
                          lineHeight: 1.45,
                          textAlign: 'left'
                        }}>
                          <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '2px', color: item.statusVerifikasi === 'perbaikan' ? '#be123c' : '#475569' }}>
                            <i className={item.statusVerifikasi === 'perbaikan' ? 'fas fa-exclamation-triangle' : 'fas fa-info-circle'} style={{ fontSize: '11px' }}></i>
                            Catatan Perbaikan KK:
                          </div>
                          <div style={{ wordBreak: 'break-word', fontWeight: 500 }}>
                            {item.catatanVerifikasi || (
                              <span style={{ fontStyle: 'italic', color: '#be123c' }}>
                                Dokumen KK/Akta belum jelas atau perlu dicek ulang. Silakan hubungi Panitia SPMB.
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </td>

                    {/* Verifikasi FC Rapor */}
                    <td style={{ minWidth: '170px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        {isAdmin ? (
                          <select
                            value={item.statusVerifikasiRapor || 'menunggu'}
                            onChange={(e) => handleUpdateVerifikasiRapor(item.rowNumber, item.namaLengkap, e.target.value)}
                            style={{
                              padding: '6px 8px',
                              borderRadius: '6px',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              border: '1.5px solid',
                              borderColor: item.statusVerifikasiRapor === 'valid' ? '#86efac' : item.statusVerifikasiRapor === 'perbaikan' ? '#fca5a5' : '#fde68a',
                              background: item.statusVerifikasiRapor === 'valid' ? '#f0fdf4' : item.statusVerifikasiRapor === 'perbaikan' ? '#fef2f2' : '#fffbeb',
                              color: item.statusVerifikasiRapor === 'valid' ? '#15803d' : item.statusVerifikasiRapor === 'perbaikan' ? '#b91c1c' : '#b45309',
                              cursor: 'pointer',
                              outline: 'none'
                            }}
                            title="Klik untuk mengubah status verifikasi berkas FC Rapor Kelas 5"
                          >
                            <option value="menunggu">⏳ Belum</option>
                            <option value="valid">✅ Valid</option>
                            <option value="perbaikan">⚠️ Perbaikan</option>
                          </select>
                        ) : (
                          <span style={{
                            padding: '4px 10px',
                            borderRadius: '6px',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            background: item.statusVerifikasiRapor === 'valid' ? '#dcfce7' : item.statusVerifikasiRapor === 'perbaikan' ? '#fee2e2' : '#fef3c7',
                            color: item.statusVerifikasiRapor === 'valid' ? '#15803d' : item.statusVerifikasiRapor === 'perbaikan' ? '#b91c1c' : '#b45309',
                            border: `1px solid ${item.statusVerifikasiRapor === 'valid' ? '#bbf7d0' : item.statusVerifikasiRapor === 'perbaikan' ? '#fecaca' : '#fde68a'}`
                          }}>
                            {item.statusVerifikasiRapor === 'valid' ? '✅ Valid' : item.statusVerifikasiRapor === 'perbaikan' ? '⚠️ Perlu Perbaikan' : '⏳ Belum'}
                          </span>
                        )}

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleEditCatatanRapor(item.rowNumber, item.namaLengkap, item.catatanVerifikasiRapor || '', item.statusVerifikasiRapor || 'menunggu')}
                            style={{
                              padding: '4px 7px',
                              background: item.catatanVerifikasiRapor ? '#fee2e2' : '#f1f5f9',
                              border: `1px solid ${item.catatanVerifikasiRapor ? '#fca5a5' : '#cbd5e1'}`,
                              borderRadius: '6px',
                              fontSize: '11px',
                              color: item.catatanVerifikasiRapor ? '#b91c1c' : '#475569',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px'
                            }}
                            title="Ubah / Tambah Catatan Perbaikan Rapor"
                          >
                            <i className="fas fa-edit" style={{ fontSize: '10px' }}></i>
                            {item.catatanVerifikasiRapor ? 'Catatan' : '+ Catatan'}
                          </button>
                        )}
                      </div>

                      {/* Kotak Catatan Perbaikan Rapor untuk Orang Tua & Admin */}
                      {(item.statusVerifikasiRapor === 'perbaikan' || item.catatanVerifikasiRapor) && (
                        <div style={{
                          marginTop: '6px',
                          padding: '6px 9px',
                          background: item.statusVerifikasiRapor === 'perbaikan' ? '#fff1f2' : '#f8fafc',
                          border: `1px solid ${item.statusVerifikasiRapor === 'perbaikan' ? '#fecdd3' : '#e2e8f0'}`,
                          borderRadius: '6px',
                          fontSize: '0.74rem',
                          color: item.statusVerifikasiRapor === 'perbaikan' ? '#9f1239' : '#334155',
                          lineHeight: 1.45,
                          textAlign: 'left'
                        }}>
                          <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '2px', color: item.statusVerifikasiRapor === 'perbaikan' ? '#be123c' : '#475569' }}>
                            <i className={item.statusVerifikasiRapor === 'perbaikan' ? 'fas fa-exclamation-triangle' : 'fas fa-info-circle'} style={{ fontSize: '11px' }}></i>
                            Catatan Perbaikan Rapor:
                          </div>
                          <div style={{ wordBreak: 'break-word', fontWeight: 500 }}>
                            {item.catatanVerifikasiRapor || (
                              <span style={{ fontStyle: 'italic', color: '#be123c' }}>
                                Berkas FC Rapor kelas 5 belum lengkap atau kurang jelas. Silakan hubungi Panitia SPMB.
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </td>
                    <td>
                      {isAdmin ? (
                        <div>
                          {item.jadwalTes ? (
                            <button
                              type="button"
                              onClick={() => handleEditJadwalTes(item.rowNumber, item.namaLengkap, item.jadwalTes)}
                              style={{
                                padding: '4px 8px',
                                borderRadius: '6px',
                                fontSize: '0.78rem',
                                fontWeight: 700,
                                background: '#e0f2fe',
                                color: '#0369a1',
                                border: '1px solid #bae6fd',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                textAlign: 'left',
                                maxWidth: '180px'
                              }}
                              title="Klik untuk mengubah atau menghapus jadwal wawancara"
                            >
                              <i className="fas fa-calendar-alt"></i>
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.jadwalTes}</span>
                              <i className="fas fa-pen" style={{ fontSize: '9px', opacity: 0.7 }}></i>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleEditJadwalTes(item.rowNumber, item.namaLengkap, '')}
                              style={{
                                padding: '4px 8px',
                                borderRadius: '6px',
                                fontSize: '0.78rem',
                                fontWeight: 600,
                                background: '#f8fafc',
                                color: '#64748b',
                                border: '1px dashed #cbd5e1',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                              title="Klik untuk menentukan jadwal wawancara"
                            >
                              <i className="fas fa-plus-circle" style={{ color: '#0284c7' }}></i>
                              <span>Atur Jadwal</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: item.jadwalTes ? '#0369a1' : '#94a3b8', fontWeight: item.jadwalTes ? 700 : 400 }}>
                          {item.jadwalTes || '-'}
                        </span>
                      )}
                    </td>
                    <td style={{ minWidth: '165px' }}>
                      {isAdmin ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <select
                              value={item.statusKelulusan || 'proses'}
                              onChange={(e) => handleUpdateStatus(item.rowNumber, 'statusKelulusan', e.target.value)}
                              style={{
                                padding: '5px 8px',
                                borderRadius: '6px',
                                fontSize: '0.78rem',
                                fontWeight: 700,
                                border: '1.5px solid',
                                borderColor:
                                  item.statusKelulusan === 'diterima' ? '#86efac' :
                                  item.statusKelulusan === 'cadangan' ? '#fcd34d' :
                                  item.statusKelulusan === 'tidak_diterima' ? '#fca5a5' : '#cbd5e1',
                                background:
                                  item.statusKelulusan === 'diterima' ? '#f0fdf4' :
                                  item.statusKelulusan === 'cadangan' ? '#fffbeb' :
                                  item.statusKelulusan === 'tidak_diterima' ? '#fef2f2' : '#f8fafc',
                                color:
                                  item.statusKelulusan === 'diterima' ? '#15803d' :
                                  item.statusKelulusan === 'cadangan' ? '#b45309' :
                                  item.statusKelulusan === 'tidak_diterima' ? '#b91c1c' : '#475569',
                                cursor: 'pointer',
                                outline: 'none'
                              }}
                            >
                              <option value="proses">Dalam Proses</option>
                              <option value="diterima">Diterima</option>
                              <option value="cadangan">Cadangan</option>
                              <option value="tidak_diterima">Tidak Diterima</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => handleEditCatatanPenerimaan(item.rowNumber, item.namaLengkap, item.catatanKelulusan || '')}
                              style={{
                                padding: '4px 7px',
                                background: item.catatanKelulusan ? '#ecfdf5' : '#f1f5f9',
                                border: `1px solid ${item.catatanKelulusan ? '#6ee7b7' : '#cbd5e1'}`,
                                borderRadius: '6px',
                                fontSize: '11px',
                                color: item.catatanKelulusan ? '#047857' : '#475569',
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px'
                              }}
                              title={item.catatanKelulusan ? `Catatan: ${item.catatanKelulusan}` : 'Tambah catatan penerimaan'}
                            >
                              <i className="fas fa-comment-dots" style={{ fontSize: '10px' }}></i>
                            </button>
                          </div>
                          {item.catatanKelulusan && (
                            <div
                              style={{
                                fontSize: '0.72rem',
                                color: '#475569',
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0',
                                borderRadius: '5px',
                                padding: '4px 7px',
                                maxWidth: '190px',
                                lineHeight: 1.35,
                                wordBreak: 'break-word'
                              }}
                              title={item.catatanKelulusan}
                            >
                              {item.catatanKelulusan.length > 60 ? `${item.catatanKelulusan.slice(0, 60)}...` : item.catatanKelulusan}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <span style={{
                            display: 'inline-block',
                            width: 'fit-content',
                            padding: '4px 8px',
                            borderRadius: '6px',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            background:
                              item.statusKelulusan === 'diterima' ? '#dcfce7' :
                              item.statusKelulusan === 'cadangan' ? '#fef3c7' :
                              item.statusKelulusan === 'tidak_diterima' ? '#fee2e2' : '#f1f5f9',
                            color:
                              item.statusKelulusan === 'diterima' ? '#15803d' :
                              item.statusKelulusan === 'cadangan' ? '#b45309' :
                              item.statusKelulusan === 'tidak_diterima' ? '#b91c1c' : '#64748b'
                          }}>
                            {item.statusKelulusan === 'diterima' ? 'Diterima' : item.statusKelulusan === 'tidak_diterima' ? 'Tidak Diterima' : item.statusKelulusan === 'cadangan' ? 'Cadangan' : 'Proses'}
                          </span>
                          {item.catatanKelulusan && (
                            <span style={{ fontSize: '0.72rem', color: '#64748b', maxWidth: '180px' }} title={item.catatanKelulusan}>
                              {item.catatanKelulusan.length > 55 ? `${item.catatanKelulusan.slice(0, 55)}...` : item.catatanKelulusan}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.asalSekolah}</div>
                      {item.npsnSekolahAsal && (
                        <div style={{ fontSize: '11px', color: '#0369a1', fontFamily: 'monospace', marginTop: '2px' }}>
                          NPSN: {item.npsnSekolahAsal}
                        </div>
                      )}
                    </td>
                    <td>
                      {item.nomorWaAyah ? (
                        <a href={`https://wa.me/${item.nomorWaAyah.replace(/\D/g,'')}`} target="_blank" rel="noreferrer" style={{ color: '#16a34a', fontWeight: 600, textDecoration: 'none' }}>
                          <i className="fab fa-whatsapp" style={{ marginRight: 4 }}></i>{item.nomorWaAyah}
                        </a>
                      ) : '-'}
                    </td>
                    <td>
                      {item.nomorWaIbu ? (
                        <a href={`https://wa.me/${item.nomorWaIbu.replace(/\D/g,'')}`} target="_blank" rel="noreferrer" style={{ color: '#16a34a', fontWeight: 600, textDecoration: 'none' }}>
                          <i className="fab fa-whatsapp" style={{ marginRight: 4 }}></i>{item.nomorWaIbu}
                        </a>
                      ) : '-'}
                    </td>
                    <td>
                      <div className={styles.actionGroup}>
                        {item.linkKk ? (
                          <button onClick={() => openViewer(item.linkKk, `KK - ${item.namaLengkap}`)} className={styles.btnView} title="Lihat KK">
                            <i className="fas fa-id-card"></i> KK
                          </button>
                        ) : null}
                        {item.linkAkta ? (
                          <button onClick={() => openViewer(item.linkAkta, `Akta - ${item.namaLengkap}`)} className={styles.btnView} title="Lihat Akta">
                            <i className="fas fa-child"></i> Akta
                          </button>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      {isAdmin ? (
                        <div style={{ display: 'flex', gap: '8px', flexDirection: 'column' }}>
                          <button onClick={() => openViewer(`/spmb/cetak/${item.rowNumber}`, `Cetak Kartu - ${item.namaLengkap}`)} className={styles.btnPrint}>
                            <i className="fas fa-id-card"></i> Cetak / Unduh Kartu
                          </button>
                          <a
                            href={`/spmb/cetak/${item.rowNumber}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              fontSize: '0.74rem',
                              color: '#047857',
                              textAlign: 'center',
                              textDecoration: 'none',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '4px',
                              fontWeight: 500,
                              marginTop: '-4px',
                              marginBottom: '2px'
                            }}
                            title="Buka langsung di tab baru"
                          >
                            <i className="fas fa-external-link-alt" style={{ fontSize: '10px' }}></i> Buka di Tab Baru
                          </a>
                          <button 
                            onClick={() => router.push(`/spmb/edit/${item.rowNumber}`)} 
                            style={{ padding: '6px 12px', background: '#f59e0b', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '0.8rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', marginBottom: '6px' }}
                          >
                            <i className="fas fa-edit"></i> Edit Data
                          </button>
                          <button 
                            onClick={() => handleDelete(item.rowNumber, item.namaLengkap)} 
                            style={{ padding: '6px 12px', background: '#ef4444', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '0.8rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                          >
                            <i className="fas fa-trash"></i> Hapus
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: '6px', flexDirection: 'column', minWidth: '130px' }}>
                          <button 
                            onClick={() => openViewer(`/spmb/cetak/${item.rowNumber}`, `Kartu Pendaftaran - ${item.namaLengkap}`)} 
                            className={styles.btnPrint}
                            style={{
                              padding: '8px 12px',
                              fontSize: '0.82rem',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              width: '100%',
                              cursor: 'pointer',
                              background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                              color: '#ffffff',
                              fontWeight: 600,
                              borderRadius: '8px',
                              boxShadow: '0 2px 5px rgba(4, 120, 87, 0.25)',
                              border: 'none',
                              whiteSpace: 'nowrap'
                            }}
                            title={`Unduh / Cetak Kartu Pendaftaran ${item.namaLengkap}`}
                          >
                            <i className="fas fa-id-card"></i> Unduh Kartu
                          </button>
                          <a 
                            href={`/spmb/cetak/${item.rowNumber}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              fontSize: '0.74rem',
                              color: '#047857',
                              textAlign: 'center',
                              textDecoration: 'none',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '4px',
                              fontWeight: 500,
                              padding: '2px 4px'
                            }}
                            title="Buka langsung di tab baru untuk unduh JPG atau cetak"
                          >
                            <i className="fas fa-external-link-alt" style={{ fontSize: '10px' }}></i> Buka di Tab Baru
                          </a>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {filteredData.length > 0 && (
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '14px 20px',
              borderTop: '1px solid #e2e8f0',
              background: '#f8fafc',
              flexWrap: 'wrap',
              gap: '12px'
            }}>
              <div style={{ fontSize: '13px', color: '#475569', display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontWeight: 600 }}>Tampilkan:</span>
                  <select
                    value={itemsPerPage}
                    onChange={(e) => {
                      setItemsPerPage(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '6px',
                      border: '1.5px solid #cbd5e1',
                      outline: 'none',
                      background: 'white',
                      color: '#334155',
                      fontWeight: 600,
                      fontSize: '13px',
                      cursor: 'pointer'
                    }}
                  >
                    <option value={10}>10 per halaman</option>
                    <option value={20}>20 per halaman</option>
                    <option value={50}>50 per halaman</option>
                    <option value={100}>100 per halaman</option>
                  </select>
                </div>
                <span>
                  Menampilkan <b>{startIndex + 1} - {endIndex}</b> dari <b>{filteredData.length}</b> pendaftar
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={safeCurrentPage === 1}
                  style={{
                    padding: '6px 12px',
                    border: '1px solid #cbd5e1',
                    borderRadius: '6px',
                    background: safeCurrentPage === 1 ? '#f1f5f9' : 'white',
                    cursor: safeCurrentPage === 1 ? 'not-allowed' : 'pointer',
                    color: safeCurrentPage === 1 ? '#94a3b8' : '#334155',
                    fontSize: '13px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <i className="fas fa-chevron-left" style={{ fontSize: '11px' }}></i> Sebelumnya
                </button>

                {getPageNumbers().map((page, idx) => (
                  typeof page === 'number' ? (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setCurrentPage(page)}
                      style={{
                        minWidth: '34px',
                        height: '34px',
                        padding: '0 8px',
                        border: safeCurrentPage === page ? 'none' : '1px solid #cbd5e1',
                        borderRadius: '6px',
                        background: safeCurrentPage === page ? '#047857' : 'white',
                        color: safeCurrentPage === page ? 'white' : '#334155',
                        cursor: 'pointer',
                        fontSize: '13px',
                        fontWeight: safeCurrentPage === page ? 700 : 500,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: safeCurrentPage === page ? '0 2px 4px rgba(4, 120, 87, 0.25)' : 'none'
                      }}
                    >
                      {page}
                    </button>
                  ) : (
                    <span key={idx} style={{ padding: '0 6px', color: '#94a3b8', fontSize: '13px', userSelect: 'none' }}>
                      {page}
                    </span>
                  )
                ))}

                <button
                  type="button"
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={safeCurrentPage >= totalPages}
                  style={{
                    padding: '6px 12px',
                    border: '1px solid #cbd5e1',
                    borderRadius: '6px',
                    background: safeCurrentPage >= totalPages ? '#f1f5f9' : 'white',
                    cursor: safeCurrentPage >= totalPages ? 'not-allowed' : 'pointer',
                    color: safeCurrentPage >= totalPages ? '#94a3b8' : '#334155',
                    fontSize: '13px',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  Selanjutnya <i className="fas fa-chevron-right" style={{ fontSize: '11px' }}></i>
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>

      {/* Document Viewer Modal */}
      {viewerUrl && (
        <div className={styles.modalOverlay} onClick={closeViewer}>
          <div className={styles.modalContent} style={{ maxWidth: viewerUrl.includes('/cetak') ? '800px' : '1000px' }} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <div className={styles.modalTitle}>{viewerTitle}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {viewerUrl.includes('/cetak') && (
                  <a
                    href={viewerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 12px',
                      background: '#ecfdf5',
                      color: '#047857',
                      border: '1px solid #a7f3d0',
                      borderRadius: '8px',
                      fontSize: '12px',
                      fontWeight: 600,
                      textDecoration: 'none'
                    }}
                    title="Buka penuh di tab baru untuk cetak / unduh JPG langsung"
                  >
                    <i className="fas fa-external-link-alt"></i> Tab Baru
                  </a>
                )}
                <button className={styles.closeBtn} onClick={closeViewer}>
                  <i className="fas fa-times"></i>
                </button>
              </div>
            </div>
            <div className={styles.modalBody}>
              <iframe 
                src={viewerUrl.includes('/cetak') ? viewerUrl : viewerUrl.replace('/view?usp=drivesdk', '/preview')} 
                className={styles.iframe}
                allow="autoplay; clipboard-write"
              ></iframe>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pengaturan Jalur SPMB */}
      <ModalAturJalur
        isOpen={showConfigModal}
        onClose={() => setShowConfigModal(false)}
      />

      {/* Modal Pengumuman SPMB */}
      <ModalPengumumanSpmb
        isOpen={showPengumumanModal}
        onClose={() => setShowPengumumanModal(false)}
      />

      {/* Modal Master Asal Sekolah */}
      <ModalMasterSekolah
        isOpen={showMasterSekolahModal}
        onClose={() => setShowMasterSekolahModal(false)}
      />

      {/* Modal Pemetaan Jadwal Tes & Sesi Cerdas */}
      <ModalPemetaanJadwalTes
        isOpen={showPemetaanJadwalModal}
        onClose={() => setShowPemetaanJadwalModal(false)}
        applicants={data}
        onSaved={() => fetchData()}
      />

      {/* Modal Konfigurasi Status Penerimaan Massal */}
      <ModalPenerimaanMassal
        isOpen={showPenerimaanMassalModal}
        onClose={() => setShowPenerimaanMassalModal(false)}
        applicants={data}
        filteredApplicants={filteredData}
        selectedIds={selectedIds}
        initialSourceMode={penerimaanMassalSource}
        onSaved={() => {
          setSelectedIds([]);
          fetchData();
        }}
      />

      {/* Modal Validasi & Kelola Daftar Ulang */}
      {showDaftarUlangModal && selectedForDaftarUlang && (
        <ModalDaftarUlang
          isOpen={showDaftarUlangModal}
          onClose={() => {
            setShowDaftarUlangModal(false);
            setSelectedForDaftarUlang(null);
          }}
          student={selectedForDaftarUlang}
          onSuccess={(updatedStudent: any) => {
            setData(prev => prev.map(d => d.rowNumber === updatedStudent.rowNumber ? { ...d, ...updatedStudent } : d));
          }}
          onOpenViewer={openViewer}
        />
      )}

    </div>
  );
}
