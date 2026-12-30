'use client';
import { useState, useEffect, useRef } from 'react';
import Swal from 'sweetalert2';
import styles from './Persuratan.module.css';
import * as XLSX from 'xlsx';
import InlineLoading from '@/components/InlineLoading';
import { compressDocumentImage, formatFileSize } from '@/lib/image-compression';

interface SuratKeluar {
  id: number;
  rowNumber: number;
  no: string;
  tanggal: string;
  namaSurat: string;
  yangDitugaskan: string;
  topik: string;
  pj: string;
  noSurat: string;
  fileScan: string;
  batasWaktu?: string;
}

interface SuratMasuk {
  id: number;
  rowNumber: number;
  tanggal: string;
  namaSurat: string;
  pengirim: string;
  fileScan: string;
}

interface KodeSurat {
  id: number;
  kode: string;
  topik: string;
}

export default function PersuratanPage() {
  const [activeTab, setActiveTab] = useState<'keluar' | 'masuk' | 'tagihan' | 'tugas' | 'generate' | 'topik'>('keluar');
  const [dataKeluar, setDataKeluar] = useState<SuratKeluar[]>([]);
  const [dataMasuk, setDataMasuk] = useState<SuratMasuk[]>([]);
  const [topikList, setTopikList] = useState<string[]>([]);
  const [kodeSuratList, setKodeSuratList] = useState<KodeSurat[]>([]);
  const [instansiList, setInstansiList] = useState<string[]>([]);
  const [guruList, setGuruList] = useState<{ id: string, nama: string }[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);

  // Kelola Topik Surat states
  const [showTopikModal, setShowTopikModal] = useState(false);
  const [editingTopik, setEditingTopik] = useState<KodeSurat | null>(null);
  const [topikKodeInput, setTopikKodeInput] = useState('');
  const [topikNamaInput, setTopikNamaInput] = useState('');
  const [savingTopik, setSavingTopik] = useState(false);

  // Filter states tambahan (Topik Surat & Surat Keluar)
  const [filterKodeGrup, setFilterKodeGrup] = useState<string>('semua');
  const [filterTopikPemakaian, setFilterTopikPemakaian] = useState<'semua' | 'dipakai' | 'belum'>('semua');
  const [sortTopik, setSortTopik] = useState<'default' | 'kode' | 'terbanyak'>('default');
  const [filterSuratTopik, setFilterSuratTopik] = useState<string>('semua');
  const [filterStatusArsip, setFilterStatusArsip] = useState<'semua' | 'sudah' | 'belum'>('semua');
  
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [filterRiwayatDate, setFilterRiwayatDate] = useState('');
  const [error, setError] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Modal states
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [successNoSurat, setSuccessNoSurat] = useState<string | null>(null);
  const [uploadTarget, setUploadTarget] = useState<{ id: number, rowNumber: number, type: 'keluar' | 'masuk' } | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Cache semua siswa aktif sekali — digunakan untuk search tanpa refetch
  const allSiswaRef = useRef<any[]>([]);

  // Add Surat Masuk states
  const [showAddMasukModal, setShowAddMasukModal] = useState(false);
  const [addMasukTanggal, setAddMasukTanggal] = useState(new Date().toISOString().split('T')[0]);
  const [addMasukNama, setAddMasukNama] = useState('');
  const [addMasukPengirim, setAddMasukPengirim] = useState('');
  const [addingMasuk, setAddingMasuk] = useState(false);
  const addMasukFileRef = useRef<HTMLInputElement>(null);

  // Edit Surat States
  const [editingItem, setEditingItem] = useState<{
    type: 'keluar' | 'masuk';
    id: number;
    rowNumber: number;
    no?: string;
    noSurat?: string;
    tanggal: string;
    namaSurat: string;
    yangDitugaskan?: string;
    topik?: string;
    pj?: string;
    batasWaktu?: string;
    fileScan?: string;
    pengirim?: string;
  } | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editSearchTopik, setEditSearchTopik] = useState('');
  const [editSearchPj, setEditSearchPj] = useState('');
  const [editSearchGuru, setEditSearchGuru] = useState('');
  const [editDitugaskanList, setEditDitugaskanList] = useState<string[]>([]);
  const [editSasaran, setEditSasaran] = useState<'Guru' | 'Siswa'>('Guru');

  // Custom Toast State
  const [toast, setToast] = useState<{message: string, type: 'success' | 'error'} | null>(null);

  const showToast = (message: string, type: 'success' | 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Form Generate States
  const [formTanggal, setFormTanggal] = useState(new Date().toISOString().split('T')[0]);
  const [formNamaSurat, setFormNamaSurat] = useState('');
  const [formSasaran, setFormSasaran] = useState<'Guru' | 'Siswa'>('Guru');
  const [formDitugaskan, setFormDitugaskan] = useState<string[]>([]);
  const [formTopik, setFormTopik] = useState('');
  const [formPj, setFormPj] = useState('');
  const [formBatasWaktu, setFormBatasWaktu] = useState('');
  const [generating, setGenerating] = useState(false);
  const [searchGuru, setSearchGuru] = useState('');
  const [searchPj, setSearchPj] = useState('');
  const [searchTopik, setSearchTopik] = useState('');

  // Generate Surat state
  const [generateJenis, setGenerateJenis] = useState('Surat Keterangan Aktif Siswa');
  const [generateNomor, setGenerateNomor] = useState('');
  const [generateSiswa, setGenerateSiswa] = useState<any>(null); // For Keterangan Aktif
  const [generateSiswaList, setGenerateSiswaList] = useState<any[]>([]); // For Permohonan Izin
  
  // New States for Surat Permohonan Izin
  const [generateTujuan, setGenerateTujuan] = useState('');
  const [generateKegiatan, setGenerateKegiatan] = useState('');
  const [generateKonteks, setGenerateKonteks] = useState('');
  const [generateHariTanggal, setGenerateHariTanggal] = useState('');
  const [generateWaktu, setGenerateWaktu] = useState('');
  const [generateTempat, setGenerateTempat] = useState('');
  const [generateHari, setGenerateHari] = useState('');
  const [generateTanggalPelaksanaan, setGenerateTanggalPelaksanaan] = useState('');
  const [generateAcara, setGenerateAcara] = useState('');
  
  // New States for Surat Tugas
  const [generateDasarSurat, setGenerateDasarSurat] = useState('');
  const [generateTugasTtdScan, setGenerateTugasTtdScan] = useState(false);
  const [generateGuruTugas, setGenerateGuruTugas] = useState<{guru: any, tugas: string}[]>([]);
  const [searchGuruTerm, setSearchGuruTerm] = useState('');
  const [guruOptions, setGuruOptions] = useState<any[]>([]);
  const [isSearchingGuru, setIsSearchingGuru] = useState(false);
  const [showGuruDropdown, setShowGuruDropdown] = useState(false);

  const [generateTanggal, setGenerateTanggal] = useState(
    new Date().toLocaleDateString('id-ID', { year: 'numeric', month: 'long', day: 'numeric' })
  );

  // New States for Surat Keterangan Pindah / Mutasi
  const [mutasiKelas, setMutasiKelas] = useState('');
  const [mutasiNamaOrtu, setMutasiNamaOrtu] = useState('');
  const [mutasiPekerjaanOrtu, setMutasiPekerjaanOrtu] = useState('');
  const [mutasiAlamatOrtu, setMutasiAlamatOrtu] = useState('');
  const [mutasiTanggalMasuk, setMutasiTanggalMasuk] = useState('');
  const [mutasiTanggalKeluar, setMutasiTanggalKeluar] = useState(
    new Date().toLocaleDateString('id-ID', { year: 'numeric', month: 'long', day: 'numeric' })
  );
  const [mutasiPindahKe, setMutasiPindahKe] = useState('');
  const [mutasiAlasan, setMutasiAlasan] = useState('Permintaan Orang Tua');

  // New States for Surat Kesediaan Menerima Mutasi Siswa (Mutasi Masuk)
  const [masukNama, setMasukNama] = useState('');
  const [masukJk, setMasukJk] = useState('Perempuan');
  const [masukNisn, setMasukNisn] = useState('');
  const [masukTtl, setMasukTtl] = useState('');
  const [masukAlamat, setMasukAlamat] = useState('');
  const [masukKelas, setMasukKelas] = useState('VII (Tujuh)');
  const [masukAsalSekolah, setMasukAsalSekolah] = useState('');

  const formatKelasMutasi = (rombelRaw?: string) => {
    const r = String(rombelRaw || '').trim().toUpperCase();
    if (!r) return '';
    if (r.startsWith('9') || r.startsWith('IX')) return 'IX (Sembilan)';
    if (r.startsWith('8') || r.startsWith('VIII')) return 'VIII (Delapan)';
    if (r.startsWith('7') || r.startsWith('VII')) return 'VII (Tujuh)';
    return String(rombelRaw || '').trim();
  };

  const formatJenisKelaminMutasi = (jkRaw?: string) => {
    const jk = String(jkRaw || '').trim().toUpperCase();
    if (jk === 'L' || jk.startsWith('LAKI')) return 'Laki-Laki';
    if (jk === 'P' || jk.startsWith('PEREMPUAN')) return 'Perempuan';
    return String(jkRaw || '').trim() || '-';
  };

  // Riwayat cetak
  const [riwayatCetak, setRiwayatCetak] = useState<any[]>([]);
  const [showRiwayat, setShowRiwayat] = useState(true);
  const [searchRiwayat, setSearchRiwayat] = useState('');
  
  const [searchSiswaTerm, setSearchSiswaTerm] = useState('');
  const [siswaOptions, setSiswaOptions] = useState<any[]>([]);
  const [isSearchingSiswa, setIsSearchingSiswa] = useState(false);
  const [showSiswaDropdown, setShowSiswaDropdown] = useState(false);

  // Search siswa — filter lokal dari data yang sudah di-preload saat mount
  useEffect(() => {
    if (!searchSiswaTerm || searchSiswaTerm.length < 3 || (generateSiswa && generateSiswa.nama === searchSiswaTerm)) {
      setSiswaOptions([]);
      setShowSiswaDropdown(false);
      return;
    }

    const doSearch = () => {
      if (allSiswaRef.current.length > 0) {
        // Data sudah tersedia — filter lokal, nol request ke server
        const filtered = allSiswaRef.current
          .filter((s: any) => s.nama.toLowerCase().includes(searchSiswaTerm.toLowerCase()))
          .slice(0, 50);
        setSiswaOptions(filtered);
        setShowSiswaDropdown(filtered.length > 0);
      } else {
        // Fallback jika preload belum selesai
        setIsSearchingSiswa(true);
        fetch('/api/siswa').then(res => res.json()).then(json => {
          if (json.success) {
            allSiswaRef.current = json.data.filter((s: any) => s.isLatest);
            const filtered = allSiswaRef.current
              .filter((s: any) => s.nama.toLowerCase().includes(searchSiswaTerm.toLowerCase()))
              .slice(0, 50);
            setSiswaOptions(filtered);
            setShowSiswaDropdown(filtered.length > 0);
          }
        }).catch(console.error).finally(() => setIsSearchingSiswa(false));
      }
    };

    const delay = setTimeout(doSearch, 300);
    return () => clearTimeout(delay);
  }, [searchSiswaTerm, generateSiswa]);

  // Debounced search for Guru in Surat Tugas
  useEffect(() => {
    if (!searchGuruTerm || searchGuruTerm.length < 3) {
      setGuruOptions([]);
      setShowGuruDropdown(false);
      return;
    }

    const searchGuruAction = async () => {
      setIsSearchingGuru(true);
      try {
        const filtered = guruList.filter((g: any) => 
          g.nama.toLowerCase().includes(searchGuruTerm.toLowerCase())
        ).slice(0, 50);
        
        if ("nama terlampir".includes(searchGuruTerm.toLowerCase())) {
          filtered.push({ id: 'terlampir', nama: 'Nama Terlampir' });
        }
        setGuruOptions(filtered);
        setShowGuruDropdown(true);
      } catch (error) {
        console.error('Error searching guru:', error);
      } finally {
        setIsSearchingGuru(false);
      }
    };

    const delay = setTimeout(searchGuruAction, 500);
    return () => clearTimeout(delay);
  }, [searchGuruTerm, guruList]);

  const fetchData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [resPersuratan, resGuru] = await Promise.all([
        fetch('/api/persuratan', { cache: 'no-store' }),
        fetch('/api/guru')
      ]);
      const result = await resPersuratan.json();
      const guruResult = await resGuru.json();

      if (result.success) {
        const sortedKeluar = result.suratKeluar.sort((a: any, b: any) => b.rowNumber - a.rowNumber);
        const sortedMasuk = result.suratMasuk.sort((a: any, b: any) => {
          // Parse dd/mm/yyyy to yyyy-mm-dd for proper date comparison
          const dateA = a.tanggal ? new Date(a.tanggal.split('/').reverse().join('-')).getTime() : 0;
          const dateB = b.tanggal ? new Date(b.tanggal.split('/').reverse().join('-')).getTime() : 0;
          return dateB - dateA; // Descending (terbaru di atas)
        });
        setDataKeluar(sortedKeluar);
        setDataMasuk(sortedMasuk);
        setTopikList(result.topikList || []);
        if (Array.isArray(result.kodeSuratList)) {
          setKodeSuratList(result.kodeSuratList);
        }
        if (result.instansiList) setInstansiList(result.instansiList);
        // Load riwayat dari API (cross-device)
        if (result.riwayatCetak) setRiwayatCetak(result.riwayatCetak);
      } else {
        setError(result.error);
      }

      if (guruResult.success) {
        setGuruList(guruResult.data);
      }
    } catch (err) {
      if (!silent) setError('Gagal memuat data persuratan.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam === 'keluar' || tabParam === 'masuk' || tabParam === 'tagihan' || tabParam === 'tugas' || tabParam === 'generate' || tabParam === 'topik') {
        setActiveTab(tabParam);
      }
    }

    const userStr = localStorage.getItem('keren_user_data');
    if (userStr) {
      try {
        const user = JSON.parse(userStr);
        if (user) {
          const role = (user.role || '').toLowerCase();
          setIsAdmin(role === 'admin' || role.includes('admin'));
        }
      } catch (e) {
        console.error(e);
      }
    }
    fetchData();
    // Preload semua siswa aktif ke memori — search lokal tanpa refetch
    fetch('/api/siswa').then(r => r.json()).then(d => {
      if (d.success && d.data) {
        allSiswaRef.current = d.data.filter((s: any) => s.isLatest);
      }
    }).catch(() => {});
  }, []);

  const repopulateForm = (record: any) => {
    setActiveTab('generate');
    setGenerateJenis(record.jenis);
    setGenerateNomor(record.nomor);
    setGenerateTanggal(record.tanggal);
    setGenerateSiswa(record.siswa || null);
    setSearchSiswaTerm(record.siswa?.nama || '');
    setGenerateSiswaList(record.siswaList || []);
    setGenerateGuruTugas(record.guruTugas || []);
    setGenerateTujuan(record.tujuan || '');
    setGenerateKegiatan(record.kegiatan || '');
    setGenerateKonteks(record.konteks || '');
    setGenerateHariTanggal(record.hariTanggal || '');
    setGenerateWaktu(record.waktu || '');
    setGenerateTempat(record.tempat || '');
    setGenerateHari(record.hari || '');
    setGenerateTanggalPelaksanaan(record.tanggalPelaksanaan || '');
    setGenerateAcara(record.acara || '');
    setGenerateDasarSurat(record.dasarSurat || '');
    setGenerateTugasTtdScan(Boolean(record.pakaiTtdScan));
    setMutasiKelas(record.mutasiKelas || formatKelasMutasi(record.siswa?.rombel));
    setMutasiNamaOrtu(record.mutasiNamaOrtu || record.siswa?.namaAyah || record.siswa?.namaIbu || '');
    setMutasiPekerjaanOrtu(record.mutasiPekerjaanOrtu || record.siswa?.pekerjaanAyah || record.siswa?.pekerjaanIbu || '');
    setMutasiAlamatOrtu(record.mutasiAlamatOrtu || record.siswa?.alamat || '');
    setMutasiTanggalMasuk(record.mutasiTanggalMasuk || record.siswa?.tanggalDiterima || '');
    setMutasiTanggalKeluar(record.mutasiTanggalKeluar || record.tanggal || '');
    setMutasiPindahKe(record.mutasiPindahKe || '');
    setMutasiAlasan(record.mutasiAlasan || 'Permintaan Orang Tua');
    setMasukNama(record.masukNama || record.siswa?.nama || '');
    setMasukJk(record.masukJk || formatJenisKelaminMutasi(record.siswa?.jenisKelamin));
    setMasukNisn(record.masukNisn || record.siswa?.nisn || '');
    setMasukTtl(record.masukTtl || '');
    setMasukAlamat(record.masukAlamat || record.siswa?.alamat || '');
    setMasukKelas(record.masukKelas || 'VII (Tujuh)');
    setMasukAsalSekolah(record.masukAsalSekolah || record.siswa?.sekolahSebelumnya || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    
    // Otomatis langsung membuka dialog print setelah form terisi 
    // (tanpa memanggil fungsi save_riwayat ke sheet)
    setTimeout(() => {
      window.print();
    }, 500);
  };

  const handleSaveAndPrint = async () => {
    const record = {
      id: Date.now().toString(),
      jenis: generateJenis,
      nomor: generateNomor,
      tanggal: generateTanggal,
      tglCetak: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
      siswa: generateSiswa,
      siswaList: generateSiswaList,
      guruTugas: generateGuruTugas,
      tujuan: generateTujuan,
      kegiatan: generateKegiatan,
      konteks: generateKonteks,
      hariTanggal: generateHariTanggal,
      waktu: generateWaktu,
      tempat: generateTempat,
      hari: generateHari,
      tanggalPelaksanaan: generateTanggalPelaksanaan,
      acara: generateAcara,
      dasarSurat: generateDasarSurat,
      pakaiTtdScan: generateTugasTtdScan,
      mutasiKelas,
      mutasiNamaOrtu,
      mutasiPekerjaanOrtu,
      mutasiAlamatOrtu,
      mutasiTanggalMasuk,
      mutasiTanggalKeluar,
      mutasiPindahKe,
      mutasiAlasan,
      masukNama,
      masukJk,
      masukNisn,
      masukTtl,
      masukAlamat,
      masukKelas,
      masukAsalSekolah,
    };
    // Simpan ke Google Sheets (cross-device)
    fetch('/api/persuratan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save_riwayat', payload: record }),
    }).then(() => fetchData()); // refresh riwayat setelah simpan
    window.print();
  };

  const handleGenerateSurat = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await fetch('/api/persuratan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate',
          payload: {
            tanggal: formTanggal,
            namaSurat: formNamaSurat,
            yangDitugaskan: formSasaran === 'Siswa' ? 'Siswa' : formDitugaskan.join('; '),
            topik: formTopik,
            pj: formPj,
            batasWaktu: formBatasWaktu
          }
        })
      });
      const result = await res.json();
      if (result.success) {
        setShowGenerateModal(false);
        setSuccessNoSurat(result.noSurat);
        // Optimistic update — tambah baris baru ke state lokal
        const realRowId = result.id || result.rowNumber || result.newRowNumber || (dataKeluar.length > 0 ? dataKeluar[0].rowNumber + 1 : 1);
        const extractedNo = result.no || (result.noSurat ? result.noSurat.split('/')[0].replace(/^0+/, '') : '');
        const newEntry: SuratKeluar = {
          id: realRowId,
          rowNumber: realRowId,
          no: String(extractedNo || ''),
          tanggal: formTanggal,
          namaSurat: formNamaSurat,
          yangDitugaskan: formSasaran === 'Siswa' ? 'Siswa' : formDitugaskan.join('; '),
          topik: formTopik,
          pj: formPj,
          noSurat: result.noSurat || '',
          fileScan: '',
          batasWaktu: formBatasWaktu,
        };
        setDataKeluar(prev => [newEntry, ...prev.filter(item => item.noSurat !== result.noSurat)]);
        setCurrentPage(1);
        setSearchTerm('');
        // Reset form
        setFormNamaSurat('');
        setFormSasaran('Guru');
        setFormDitugaskan([]);
        setFormTopik('');
        setFormPj('');
        setFormBatasWaktu('');
        setSearchGuru('');
        setSearchPj('');
        setSearchTopik('');
      } else {
        showToast(`Gagal: ${result.error}`, 'error');
      }
    } catch (err) {
      showToast('Terjadi kesalahan saat membuat nomor surat.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleUploadClick = (id: number, rowNumber: number, type: 'keluar' | 'masuk') => {
    setUploadTarget({ id, rowNumber, type });
    setShowUploadModal(true);
  };

  const MAX_DIRECT_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB
  const SERVER_UPLOAD_THRESHOLD_BYTES = 3.5 * 1024 * 1024; // 3.5 MB (batas aman Vercel Serverless 4.5 MB)

  const inferPersuratanMimeType = (file: File): string => {
    if (file.type && file.type.trim()) return file.type.trim();
    const lower = (file.name || '').toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
    if (lower.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (lower.endsWith('.doc')) return 'application/msword';
    return 'application/octet-stream';
  };

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const commaIdx = res.indexOf(',');
        resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
      };
      reader.onerror = () => reject(new Error('Gagal membaca file dari perangkat.'));
      reader.readAsDataURL(file);
    });

  const safeParseJsonResponse = async (res: Response): Promise<{ ok: boolean; status: number; json: any; rawText: string }> => {
    const rawText = await res.text();
    try {
      const json = JSON.parse(rawText);
      return { ok: res.ok, status: res.status, json, rawText };
    } catch {
      return { ok: false, status: res.status, json: null, rawText };
    }
  };

  const uploadDirectToGoogleDrive = async (file: File): Promise<string> => {
    const cfgRes = await fetch('/api/persuratan/upload', { method: 'GET', cache: 'no-store' });
    const cfgParsed = await safeParseJsonResponse(cfgRes);
    if (!cfgParsed.ok || !cfgParsed.json?.success || !cfgParsed.json?.uploadUrl || !cfgParsed.json?.folderId) {
      throw new Error(cfgParsed.json?.error || `Gagal mengambil konfigurasi upload (HTTP ${cfgParsed.status}).`);
    }

    const { uploadUrl, folderId } = cfgParsed.json;
    const base64Data = await fileToBase64(file);
    const mimeType = inferPersuratanMimeType(file);

    let lastErr: any = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const params = new URLSearchParams();
        params.append('fileData', base64Data);
        params.append('fileName', file.name);
        params.append('mimeType', mimeType);
        params.append('folderId', folderId);

        const driveRes = await fetch(uploadUrl, {
          method: 'POST',
          body: params,
        });
        const driveParsed = await safeParseJsonResponse(driveRes);
        if (driveParsed.json?.success && driveParsed.json?.url) {
          return driveParsed.json.url;
        }
        throw new Error(
          driveParsed.json?.error ||
            `Google Drive menolak file (HTTP ${driveParsed.status}). Coba perkecil ukuran file jika terlalu besar.`
        );
      } catch (err: any) {
        lastErr = err;
        if (attempt < 2) {
          await new Promise(resolve => setTimeout(resolve, 1500));
        }
      }
    }
    throw lastErr || new Error('Gagal mengunggah langsung ke Google Drive.');
  };

  const preparePersuratanFile = async (rawFile: File): Promise<File> => {
    if (rawFile.size > MAX_DIRECT_UPLOAD_BYTES) {
      throw new Error(
        `Ukuran file (${formatFileSize(rawFile.size)}) melebihi batas maksimal 25 MB. Silakan kompres PDF terlebih dahulu.`
      );
    }
    if (rawFile.type.startsWith('image/')) {
      const compressed = await compressDocumentImage(rawFile, {
        maxDimension: 2200,
        initialQuality: 0.85,
        maxFileSizeBytes: 2.5 * 1024 * 1024,
      });
      return compressed.file;
    }
    return rawFile;
  };

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTarget) return;
    const rawFile = fileInputRef.current?.files?.[0];
    if (!rawFile) {
      showToast("Silakan pilih file terlebih dahulu", 'error');
      return;
    }

    setUploading(true);
    try {
      const fileToUpload = await preparePersuratanFile(rawFile);
      let result: any = null;

      const saveViaDirectDrive = async () => {
        const uploadedUrl = await uploadDirectToGoogleDrive(fileToUpload);
        const saveRes = await fetch('/api/persuratan/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rowNumber: uploadTarget.rowNumber,
            type: uploadTarget.type,
            fileUrl: uploadedUrl,
          }),
        });
        const saveParsed = await safeParseJsonResponse(saveRes);
        if (!saveParsed.json) {
          throw new Error(`Server tidak merespons JSON saat menyimpan arsip (HTTP ${saveParsed.status}).`);
        }
        return saveParsed.json;
      };

      if (fileToUpload.size > SERVER_UPLOAD_THRESHOLD_BYTES) {
        // File besar (> 3.5 MB) langsung ke Google Drive agar bebas dari batas payload 4.5 MB Vercel
        result = await saveViaDirectDrive();
      } else {
        const formData = new FormData();
        formData.append('file', fileToUpload);
        formData.append('rowNumber', String(uploadTarget.rowNumber));
        formData.append('type', uploadTarget.type);

        const res = await fetch('/api/persuratan/upload', {
          method: 'POST',
          body: formData,
        });
        const parsed = await safeParseJsonResponse(res);

        // Jika server terkena limit payload (413), timeout (504), atau respon non-JSON, otomatis fallback upload langsung
        if (!parsed.json && (parsed.status === 413 || parsed.status === 504 || parsed.status >= 500)) {
          result = await saveViaDirectDrive();
        } else if (!parsed.json) {
          throw new Error(`Respon server tidak valid (HTTP ${parsed.status}). Silakan coba lagi atau login ulang.`);
        } else {
          result = parsed.json;
        }
      }

      if (result?.success) {
        showToast('File berhasil diarsipkan ke Google Drive!', 'success');
        setShowUploadModal(false);
        const fileUrl = result.url || result.fileUrl || '#';
        if (uploadTarget.type === 'keluar') {
          setDataKeluar(prev => prev.map(s => s.rowNumber === uploadTarget.rowNumber ? { ...s, fileScan: fileUrl } : s));
        } else {
          setDataMasuk(prev => prev.map(s => s.rowNumber === uploadTarget.rowNumber ? { ...s, fileScan: fileUrl } : s));
        }
        if (fileInputRef.current) fileInputRef.current.value = '';
        setUploadTarget(null);
      } else {
        showToast(`Gagal upload: ${result?.error || 'Kesalahan tidak diketahui'}`, 'error');
      }
    } catch (error: any) {
      console.error('Upload Arsip Error:', error);
      showToast(error?.message || 'Terjadi kesalahan sistem saat upload file.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleAddMasukSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawFile = addMasukFileRef.current?.files?.[0];
    if (!rawFile) {
      showToast("File scan/arsip surat wajib diupload", 'error');
      return;
    }
    if (!addMasukTanggal || !addMasukNama || !addMasukPengirim) {
      showToast("Pastikan semua form sudah terisi", 'error');
      return;
    }

    setAddingMasuk(true);
    try {
      const fileToUpload = await preparePersuratanFile(rawFile);
      let result: any = null;

      const saveMasukViaDirectDrive = async () => {
        const uploadedUrl = await uploadDirectToGoogleDrive(fileToUpload);
        const saveRes = await fetch('/api/persuratan/add-masuk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tanggal: addMasukTanggal,
            namaSurat: addMasukNama,
            asalSurat: addMasukPengirim,
            fileUrl: uploadedUrl,
          }),
        });
        const saveParsed = await safeParseJsonResponse(saveRes);
        if (!saveParsed.json) {
          throw new Error(`Server tidak merespons JSON saat menyimpan surat masuk (HTTP ${saveParsed.status}).`);
        }
        return saveParsed.json;
      };

      if (fileToUpload.size > SERVER_UPLOAD_THRESHOLD_BYTES) {
        result = await saveMasukViaDirectDrive();
      } else {
        const formData = new FormData();
        formData.append('tanggal', addMasukTanggal);
        formData.append('namaSurat', addMasukNama);
        formData.append('asalSurat', addMasukPengirim);
        formData.append('file', fileToUpload);

        const res = await fetch('/api/persuratan/add-masuk', {
          method: 'POST',
          body: formData,
        });
        const parsed = await safeParseJsonResponse(res);

        if (!parsed.json && (parsed.status === 413 || parsed.status === 504 || parsed.status >= 500)) {
          result = await saveMasukViaDirectDrive();
        } else if (!parsed.json) {
          throw new Error(`Respon server tidak valid (HTTP ${parsed.status}).`);
        } else {
          result = parsed.json;
        }
      }

      if (result?.success) {
        showToast('Surat Masuk berhasil ditambahkan dan diarsipkan!', 'success');
        setShowAddMasukModal(false);
        const newMasuk: SuratMasuk = {
          id: result.rowNumber || Date.now(),
          rowNumber: result.rowNumber || (dataMasuk.length > 0 ? dataMasuk[0].rowNumber + 1 : 1),
          tanggal: addMasukTanggal,
          namaSurat: addMasukNama,
          pengirim: addMasukPengirim,
          fileScan: result.url || result.fileUrl || '',
        };
        setDataMasuk(prev => [newMasuk, ...prev]);
        setAddMasukNama('');
        setAddMasukPengirim('');
        if (addMasukFileRef.current) addMasukFileRef.current.value = '';
      } else {
        showToast(`Gagal menambahkan surat: ${result?.error || 'Kesalahan tidak diketahui'}`, 'error');
      }
    } catch (error: any) {
      console.error('Add Surat Masuk Error:', error);
      showToast(error?.message || 'Terjadi kesalahan sistem saat menyimpan surat.', 'error');
    } finally {
      setAddingMasuk(false);
    }
  };

  const handleOpenEdit = (surat: any, type: 'keluar' | 'masuk') => {
    if (!isAdmin) return;
    if (type === 'keluar') {
      const ditugaskanStr = surat.yangDitugaskan || '';
      const isSiswa = ditugaskanStr.toLowerCase() === 'siswa';
      setEditSasaran(isSiswa ? 'Siswa' : 'Guru');
      setEditDitugaskanList(isSiswa || !ditugaskanStr ? [] : ditugaskanStr.split(';').map((s: string) => s.trim()).filter(Boolean));
    }
    setEditSearchTopik('');
    setEditSearchPj('');
    setEditSearchGuru('');
    setEditingItem({
      type,
      id: surat.id,
      rowNumber: surat.rowNumber,
      no: surat.no || '',
      noSurat: surat.noSurat || '',
      tanggal: surat.tanggal || '',
      namaSurat: surat.namaSurat || '',
      yangDitugaskan: surat.yangDitugaskan || '',
      topik: surat.topik || '',
      pj: surat.pj || '',
      batasWaktu: surat.batasWaktu || '',
      fileScan: surat.fileScan || '',
      pengirim: surat.pengirim || '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setIsSavingEdit(true);

    const finalDitugaskan = editingItem.type === 'keluar'
      ? (editSasaran === 'Siswa' ? 'Siswa' : (editDitugaskanList.length > 0 ? editDitugaskanList.join('; ') : (editingItem.yangDitugaskan || '')))
      : '';

    try {
      const res = await fetch('/api/persuratan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'edit',
          id: editingItem.id,
          type: editingItem.type,
          payload: editingItem.type === 'keluar' ? {
            tanggal: editingItem.tanggal,
            noSurat: editingItem.noSurat,
            namaSurat: editingItem.namaSurat,
            yangDitugaskan: finalDitugaskan,
            topik: editingItem.topik,
            pj: editingItem.pj,
            batasWaktu: editingItem.batasWaktu,
            fileScan: editingItem.fileScan,
          } : {
            tanggal: editingItem.tanggal,
            namaSurat: editingItem.namaSurat,
            pengirim: editingItem.pengirim,
            fileScan: editingItem.fileScan,
          }
        })
      });
      const result = await res.json();
      if (result.success) {
        showToast('Data surat berhasil diperbarui!', 'success');
        if (editingItem.type === 'keluar') {
          setDataKeluar(prev => prev.map(s => s.id === editingItem.id ? {
            ...s,
            tanggal: editingItem.tanggal,
            noSurat: editingItem.noSurat || s.noSurat,
            namaSurat: editingItem.namaSurat,
            yangDitugaskan: finalDitugaskan,
            topik: editingItem.topik || s.topik,
            pj: editingItem.pj || s.pj,
            batasWaktu: editingItem.batasWaktu || '',
            fileScan: editingItem.fileScan || s.fileScan,
          } : s));
        } else {
          setDataMasuk(prev => prev.map(s => s.id === editingItem.id ? {
            ...s,
            tanggal: editingItem.tanggal,
            namaSurat: editingItem.namaSurat,
            pengirim: editingItem.pengirim || s.pengirim,
            fileScan: editingItem.fileScan || s.fileScan,
          } : s));
        }
        setEditingItem(null);
      } else {
        showToast(`Gagal update: ${result.error}`, 'error');
      }
    } catch (err: any) {
      showToast('Terjadi kesalahan saat menyimpan perubahan.', 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteSurat = async (id: number, namaSurat: string, type: 'keluar' | 'masuk') => {
    if (!isAdmin) return;
    const result = await Swal.fire({
      title: 'Hapus Surat?',
      html: `Yakin ingin menghapus surat: <br/><b>${namaSurat || 'Surat ini'}</b>?<br/><span style="font-size: 12px; color: #ef4444;">Data yang sudah dihapus tidak dapat dipulihkan.</span>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#94a3b8',
      confirmButtonText: '<i class="fas fa-trash-alt"></i> Ya, Hapus!',
      cancelButtonText: 'Batal'
    });

    if (result.isConfirmed) {
      try {
        const res = await fetch('/api/persuratan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'delete',
            id,
            type
          })
        });
        const resJson = await res.json();
        if (resJson.success) {
          Swal.fire({
            icon: 'success',
            title: 'Terhapus!',
            text: 'Surat telah berhasil dihapus.',
            timer: 1500,
            showConfirmButton: false
          });
          if (type === 'keluar') {
            setDataKeluar(prev => prev.filter(s => s.id !== id));
          } else {
            setDataMasuk(prev => prev.filter(s => s.id !== id));
          }
        } else {
          Swal.fire('Gagal', resJson.error || 'Gagal menghapus surat', 'error');
        }
      } catch (err: any) {
        Swal.fire('Error', 'Terjadi kesalahan sistem saat menghapus surat.', 'error');
      }
    }
  };

  const handleExportExcel = () => {
    let dataToExport: any[] = [];
    if (activeTab === 'keluar' || activeTab === 'tagihan') {
      const source = activeTab === 'keluar' ? filteredKeluar : filteredTagihan;
      dataToExport = source.map(s => ({
        'No': s.no,
        'Tanggal': s.tanggal,
        'Nama Surat': s.namaSurat,
        'Yang Ditugaskan': s.yangDitugaskan,
        'Topik': s.topik,
        'Pembuat Surat': s.pj,
        'No Surat': s.noSurat,
        'Status Arsip': s.fileScan ? 'Diarsipkan' : 'Belum Diarsipkan'
      }));
    } else if (activeTab === 'masuk') {
      dataToExport = filteredMasuk.map(s => ({
        'Tanggal Masuk': s.tanggal,
        'Nama Surat': s.namaSurat,
        'Pengirim / Asal Surat': s.pengirim,
        'Status Arsip': s.fileScan ? 'Diarsipkan' : 'Belum Diarsipkan'
      }));
    } else if (activeTab === 'tugas') {
      dataToExport = filteredTugas.map(t => ({
        'Nama Guru': t.nama,
        'Total Penugasan': t.total,
        'Daftar Surat': t.surat.map(s => `${s.noSurat} - ${s.namaSurat}`).join(' || ')
      }));
    } else if (activeTab === 'topik') {
      const yr = new Date().getFullYear();
      dataToExport = filteredTopik.map((t, idx) => ({
        'No': idx + 1,
        'Kode Surat': t.kode,
        'Nama Topik Surat': t.topik,
        'Contoh Format Nomor': `001/YPA/MTs-01.${t.kode}/XII/${yr}`,
        'Dipakai (Surat)': topikUsageMap[t.topik.toLowerCase()] || 0
      }));
    }

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, `Data ${activeTab}`);
    XLSX.writeFile(workbook, `Data_Persuratan_${activeTab}_${new Date().getTime()}.xlsx`);
  };

  // === KELOLA TOPIK SURAT HANDLERS ===
  const handleOpenAddTopik = () => {
    if (!isAdmin) return;
    setEditingTopik(null);
    setTopikKodeInput('');
    setTopikNamaInput('');
    setShowTopikModal(true);
  };

  const handleOpenEditTopik = (item: KodeSurat) => {
    if (!isAdmin) return;
    setEditingTopik(item);
    setTopikKodeInput(item.kode);
    setTopikNamaInput(item.topik);
    setShowTopikModal(true);
  };

  const handleSaveTopik = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const kode = topikKodeInput.trim();
    const topik = topikNamaInput.trim();
    if (!kode || !topik) {
      showToast('Kode surat dan nama topik wajib diisi.', 'error');
      return;
    }

    setSavingTopik(true);
    try {
      const res = await fetch('/api/persuratan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editingTopik
            ? { action: 'edit_topik', id: editingTopik.id, kode, topik }
            : { action: 'add_topik', kode, topik }
        )
      });
      const result = await res.json();
      if (!result.success) {
        showToast(result.error || 'Gagal menyimpan topik surat.', 'error');
        return;
      }

      if (editingTopik) {
        const updatedList = kodeSuratList.map((k) =>
          k.id === editingTopik.id ? { id: k.id, kode, topik } : k
        );
        setKodeSuratList(updatedList);
        setTopikList(updatedList.map((k) => k.topik));
        showToast('Topik surat berhasil diperbarui.', 'success');
      } else {
        const newItem: KodeSurat = result.item || { id: Date.now(), kode, topik };
        const updatedList = [...kodeSuratList, newItem];
        setKodeSuratList(updatedList);
        setTopikList(updatedList.map((k) => k.topik));
        showToast('Topik surat baru berhasil ditambahkan.', 'success');
      }

      setShowTopikModal(false);
      setEditingTopik(null);
      setTopikKodeInput('');
      setTopikNamaInput('');
    } catch {
      showToast('Terjadi kesalahan sistem saat menyimpan topik surat.', 'error');
    } finally {
      setSavingTopik(false);
    }
  };

  const handleDeleteTopik = async (item: KodeSurat) => {
    if (!isAdmin) return;
    const usedCount = topikUsageMap[item.topik.toLowerCase()] || 0;
    const confirmRes = await Swal.fire({
      icon: 'warning',
      title: 'Hapus Topik Surat?',
      html: `
        <div style="text-align:left; font-size:0.9rem; color:#334155;">
          Topik <strong>${item.topik}</strong> (Kode: <strong>${item.kode}</strong>) akan dihapus dari daftar pilihan topik.
          ${usedCount > 0 ? `<div style="margin-top:10px; padding:8px 12px; background:#fffbeb; border:1px solid #fde68a; border-radius:8px; color:#92400e; font-size:0.84rem;"><i class="fas fa-info-circle"></i> Saat ini terdapat <strong>${usedCount} surat keluar</strong> yang pernah memakai topik ini. Riwayat surat lama tetap aman dan tidak ikut terhapus.</div>` : ''}
        </div>
      `,
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Ya, Hapus',
      cancelButtonText: 'Batal'
    });
    if (!confirmRes.isConfirmed) return;

    try {
      const res = await fetch('/api/persuratan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_topik', id: item.id })
      });
      const result = await res.json();
      if (!result.success) {
        showToast(result.error || 'Gagal menghapus topik surat.', 'error');
        return;
      }

      const updatedList = kodeSuratList.filter((k) => k.id !== item.id);
      setKodeSuratList(updatedList);
      setTopikList(updatedList.map((k) => k.topik));
      showToast('Topik surat berhasil dihapus.', 'success');
    } catch {
      showToast('Terjadi kesalahan sistem saat menghapus topik surat.', 'error');
    }
  };

  // Normalisasi berbagai format tanggal surat (YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, "30 November 2026") -> YYYY-MM-DD
  const normalizeDateToIso = (raw?: string): string => {
    const str = String(raw || '').trim();
    if (!str) return '';

    // 1. YYYY-MM-DD atau YYYY/MM/DD (dengan/tanpa waktu)
    const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (isoMatch) {
      return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
    }

    // 2. DD/MM/YYYY atau DD-MM-YYYY (dengan/tanpa waktu, misal "07/04/2026" atau "30/11/2026, 09.15.00")
    const dmyMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (dmyMatch) {
      return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
    }

    // 3. Format teks Indonesia: "30 November 2026"
    const bulanMap: Record<string, string> = {
      januari: '01', jan: '01',
      februari: '02', feb: '02',
      maret: '03', mar: '03',
      april: '04', apr: '04',
      mei: '05',
      juni: '06', jun: '06',
      juli: '07', jul: '07',
      agustus: '08', agu: '08', agt: '08',
      september: '09', sep: '09',
      oktober: '10', okt: '10',
      november: '11', nov: '11',
      desember: '12', des: '12',
    };
    const indoMatch = str.toLowerCase().match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
    if (indoMatch && bulanMap[indoMatch[2]]) {
      return `${indoMatch[3]}-${bulanMap[indoMatch[2]]}-${indoMatch[1].padStart(2, '0')}`;
    }

    return '';
  };

  const isDateFilterActive = Boolean(filterStartDate || filterEndDate);

  const matchesDateRange = (rawDate?: string): boolean => {
    if (!filterStartDate && !filterEndDate) return true;
    const iso = normalizeDateToIso(rawDate);
    if (!iso) return false;
    if (filterStartDate && iso < filterStartDate) return false;
    if (filterEndDate && iso > filterEndDate) return false;
    return true;
  };

  const toLocalIsoDate = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const applyDatePreset = (preset: 'today' | 'month' | 'year' | 'clear') => {
    const now = new Date();
    if (preset === 'clear') {
      setFilterStartDate('');
      setFilterEndDate('');
      return;
    }
    if (preset === 'today') {
      const todayIso = toLocalIsoDate(now);
      setFilterStartDate(todayIso);
      setFilterEndDate(todayIso);
      return;
    }
    if (preset === 'month') {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      setFilterStartDate(toLocalIsoDate(firstDay));
      setFilterEndDate(toLocalIsoDate(lastDay));
      return;
    }
    if (preset === 'year') {
      const firstDay = new Date(now.getFullYear(), 0, 1);
      const lastDay = new Date(now.getFullYear(), 11, 31);
      setFilterStartDate(toLocalIsoDate(firstDay));
      setFilterEndDate(toLocalIsoDate(lastDay));
    }
  };

  // Filter Data
  const qSearch = searchTerm.toLowerCase();
  const filteredKeluarBase = dataKeluar.filter(s => {
    const matchText =
      (s.namaSurat || '').toLowerCase().includes(qSearch) ||
      (s.yangDitugaskan || '').toLowerCase().includes(qSearch) ||
      (s.noSurat || '').toLowerCase().includes(qSearch) ||
      (s.topik || '').toLowerCase().includes(qSearch) ||
      (s.pj || '').toLowerCase().includes(qSearch) ||
      (s.tanggal || '').toLowerCase().includes(qSearch);
    const matchTopik =
      filterSuratTopik === 'semua' ||
      (s.topik || '').trim().toLowerCase() === filterSuratTopik.toLowerCase();
    return matchText && matchTopik && matchesDateRange(s.tanggal);
  });

  const filteredKeluar = filteredKeluarBase.filter(s => {
    if (filterStatusArsip === 'sudah') return Boolean(s.fileScan);
    if (filterStatusArsip === 'belum') return !s.fileScan;
    return true;
  });

  const filteredMasuk = dataMasuk.filter(s => {
    const matchText =
      (s.namaSurat || '').toLowerCase().includes(qSearch) ||
      (s.pengirim || '').toLowerCase().includes(qSearch) ||
      (s.tanggal || '').toLowerCase().includes(qSearch);
    return matchText && matchesDateRange(s.tanggal);
  });

  const filteredTagihan = filteredKeluarBase.filter(s => !s.fileScan);

  const tugasMap: Record<string, typeof filteredKeluar> = {};
  filteredKeluar.forEach(s => {
    if (s.yangDitugaskan) {
      const persons = s.yangDitugaskan.split(';').map(p => p.trim()).filter(Boolean).filter(p => p.toLowerCase() !== 'nama terlampir' && p.toLowerCase() !== 'siswa');
      persons.forEach(p => {
        if (!tugasMap[p]) tugasMap[p] = [];
        tugasMap[p].push(s);
      });
    }
  });
  
  const filteredTugas = Object.keys(tugasMap).map(nama => ({
    nama,
    total: tugasMap[nama].length,
    surat: tugasMap[nama]
  })).sort((a, b) => b.total - a.total);

  // Hitung pemakaian setiap topik di surat keluar
  const topikUsageMap: Record<string, number> = {};
  dataKeluar.forEach(s => {
    const key = (s.topik || '').trim().toLowerCase();
    if (key) topikUsageMap[key] = (topikUsageMap[key] || 0) + 1;
  });

  const KODE_GRUP_LABELS: Record<string, string> = {
    A: 'Kesiswaan',
    P: 'Kepegawaian',
    U: 'Keuangan',
    E: 'Akademik',
    SR: 'Sarpras',
    H: 'Humas',
    M: 'Umum',
    L: 'Yayasan',
  };

  const getKodePrefix = (kode: string) => {
    const clean = String(kode || '').trim().toUpperCase();
    const m = clean.match(/^([A-Z]+)/);
    return m ? m[1] : clean.split('.')[0] || 'LAIN';
  };

  const kodeGrupCounts: Record<string, number> = {};
  const kodeGrupOrder: string[] = [];
  kodeSuratList.forEach(t => {
    const prefix = getKodePrefix(t.kode);
    if (!(prefix in kodeGrupCounts)) kodeGrupOrder.push(prefix);
    kodeGrupCounts[prefix] = (kodeGrupCounts[prefix] || 0) + 1;
  });

  const filteredTopik = kodeSuratList
    .filter(t => {
      const q = searchTerm.trim().toLowerCase();
      const matchText = !q || t.kode.toLowerCase().includes(q) || t.topik.toLowerCase().includes(q);
      const matchGrup = filterKodeGrup === 'semua' || getKodePrefix(t.kode) === filterKodeGrup;
      const used = topikUsageMap[t.topik.toLowerCase()] || 0;
      const matchPemakaian =
        filterTopikPemakaian === 'semua' ||
        (filterTopikPemakaian === 'dipakai' && used > 0) ||
        (filterTopikPemakaian === 'belum' && used === 0);
      return matchText && matchGrup && matchPemakaian;
    })
    .sort((a, b) => {
      if (sortTopik === 'kode') {
        return a.kode.localeCompare(b.kode, undefined, { numeric: true, sensitivity: 'base' });
      }
      if (sortTopik === 'terbanyak') {
        const ua = topikUsageMap[a.topik.toLowerCase()] || 0;
        const ub = topikUsageMap[b.topik.toLowerCase()] || 0;
        if (ub !== ua) return ub - ua;
      }
      return a.id - b.id;
    });

  const isTopikFilterActive =
    filterKodeGrup !== 'semua' || filterTopikPemakaian !== 'semua' || sortTopik !== 'default';
  const isSuratExtraFilterActive =
    (activeTab === 'keluar' && (filterSuratTopik !== 'semua' || filterStatusArsip !== 'semua')) ||
    ((activeTab === 'tagihan' || activeTab === 'tugas') && filterSuratTopik !== 'semua');

  const getActiveDataLength = () => {
    if (activeTab === 'keluar') return filteredKeluar.length;
    if (activeTab === 'masuk') return filteredMasuk.length;
    if (activeTab === 'tagihan') return filteredTagihan.length;
    if (activeTab === 'tugas') return filteredTugas.length;
    if (activeTab === 'topik') return filteredTopik.length;
    return 0;
  };

  const activeDataLength = getActiveDataLength();
  const totalPages = Math.ceil(activeDataLength / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  
  const currentKeluar = filteredKeluar.slice(startIndex, startIndex + itemsPerPage);
  const currentMasuk = filteredMasuk.slice(startIndex, startIndex + itemsPerPage);
  const currentTagihan = filteredTagihan.slice(startIndex, startIndex + itemsPerPage);
  const currentTugas = filteredTugas.slice(startIndex, startIndex + itemsPerPage);
  const currentTopik = filteredTopik.slice(startIndex, startIndex + itemsPerPage);

  // Statistics
  const totalKeluar = dataKeluar.length;
  const totalBelumArsipKeluar = dataKeluar.filter(s => !s.fileScan).length;
  
  // Calculate who has the most assignments (Rekap Guru Ditugaskan)
  const guruCounts: Record<string, number> = {};
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  dataKeluar.forEach(s => {
    if (s.yangDitugaskan) {
      let isExpired = false;
      if (s.batasWaktu) {
        let batasDate: Date | null = null;
        if (s.batasWaktu.includes('-')) {
          const parts = s.batasWaktu.split('-');
          if (parts.length === 3) {
            if (parts[0].length === 4) {
              batasDate = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
            } else {
              batasDate = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
            }
          }
        } else if (s.batasWaktu.includes('/')) {
          const parts = s.batasWaktu.split('/');
          if (parts.length === 3) {
            if (parts[2].length === 4) {
              batasDate = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
            } else if (parts[0].length === 4) {
              batasDate = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
            }
          }
        }

        if (batasDate && !isNaN(batasDate.getTime()) && batasDate < today) {
          isExpired = true;
        }
      }

      if (!isExpired) {
        // Split by semicolon if multiple people
        const persons = s.yangDitugaskan.split(';').map(p => p.trim()).filter(Boolean).filter(p => p.toLowerCase() !== 'nama terlampir' && p.toLowerCase() !== 'siswa');
        persons.forEach(p => {
          guruCounts[p] = (guruCounts[p] || 0) + 1;
        });
      }
    }
  });
  const topGuru = Object.entries(guruCounts).sort((a, b) => b[1] - a[1]);

  // Reset page when switching tabs, searching, or filtering
  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchTerm,
    activeTab,
    filterStartDate,
    filterEndDate,
    filterKodeGrup,
    filterTopikPemakaian,
    sortTopik,
    filterSuratTopik,
    filterStatusArsip
  ]);

  return (
    <div className={styles.container}>
      {/* Toast Notification */}
      {toast && (
        <div className={styles.toastContainer}>
          <div className={`${styles.toast} ${styles[toast.type]}`}>
            <i className={`fas ${toast.type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'} ${styles.toastIcon}`}></i>
            {toast.message}
          </div>
        </div>
      )}

      {/* Upload Modal */}
      {showUploadModal && (
        <div className={styles.modalOverlay} onClick={() => !uploading && setShowUploadModal(false)}>
          <div className={styles.modalCard} onClick={e => e.stopPropagation()} style={{ maxWidth: '400px' }}>
            <div className={styles.modalHeader}>
              <h2><i className="fas fa-cloud-upload-alt"></i> Upload Arsip Surat</h2>
              <button className={styles.closeBtn} onClick={() => !uploading && setShowUploadModal(false)}>
                <i className="fas fa-times"></i>
              </button>
            </div>
            <div className={styles.modalBody} style={{ display: 'block' }}>
              <p style={{ marginBottom: '20px', color: '#64748b', fontSize: '0.9rem' }}>
                Pilih file PDF, Excel, atau Gambar dari perangkat Anda. Sistem akan otomatis mengunggah file ini ke folder Google Drive Madrasah dan melampirkan tautannya.
              </p>
              <form onSubmit={handleFileUpload}>
                <div className={styles.infoGroup} style={{ marginBottom: '20px' }}>
                  <label className={styles.infoLabel}>Pilih File (PDF/Excel/Gambar)</label>
                  <input 
                    type="file" 
                    ref={fileInputRef}
                    accept=".pdf,image/*,.doc,.docx,.xls,.xlsx"
                    style={{ 
                      width: '100%', 
                      padding: '10px', 
                      border: '2px dashed #cbd5e1', 
                      borderRadius: '8px',
                      background: '#f8fafc',
                      cursor: 'pointer'
                    }}
                    required
                  />
                  <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '6px' }}>
                    Maksimal 25 MB. File PDF besar otomatis diunggah langsung ke Google Drive.
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn" style={{ background: '#f1f5f9', color: '#475569' }} onClick={() => setShowUploadModal(false)} disabled={uploading}>
                    Batal
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={uploading}>
                    {uploading ? <><i className="fas fa-spinner fa-spin"></i> Mengunggah...</> : <><i className="fas fa-upload"></i> Upload & Simpan</>}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Tambah Surat Masuk Modal */}
      {showAddMasukModal && (
        <div className={styles.modalOverlay} onClick={() => !addingMasuk && setShowAddMasukModal(false)}>
          <div className={styles.modalCard} onClick={e => e.stopPropagation()} style={{ maxWidth: '500px' }}>
            <div className={styles.modalHeader}>
              <h3 className={styles.modalTitle}><i className="fas fa-inbox"></i> Tambah Surat Masuk</h3>
              <button className={styles.closeBtn} onClick={() => !addingMasuk && setShowAddMasukModal(false)}>
                <i className="fas fa-times"></i>
              </button>
            </div>
            <div className={styles.modalBody}>
              <form onSubmit={handleAddMasukSubmit}>
                <div className={styles.infoGroup} style={{ marginBottom: '16px' }}>
                  <label className={styles.infoLabel}>Tanggal Terima <span style={{ color: 'red' }}>*</span></label>
                  <input type="date" className={styles.searchInput} value={addMasukTanggal} onChange={e => setAddMasukTanggal(e.target.value)} required />
                </div>
                <div className={styles.infoGroup} style={{ marginBottom: '16px' }}>
                  <label className={styles.infoLabel}>Nama Surat <span style={{ color: 'red' }}>*</span></label>
                  <input type="text" className={styles.searchInput} value={addMasukNama} onChange={e => setAddMasukNama(e.target.value)} placeholder="Contoh: Undangan Rapat Komite" required />
                </div>
                <div className={styles.infoGroup} style={{ marginBottom: '16px' }}>
                  <label className={styles.infoLabel}>Nama Pengirim / Asal Surat <span style={{ color: 'red' }}>*</span></label>
                  <input type="text" className={styles.searchInput} value={addMasukPengirim} onChange={e => setAddMasukPengirim(e.target.value)} placeholder="Contoh: Dinas Pendidikan Kabupaten" list="instansi-list" required />
                  <datalist id="instansi-list">
                    {instansiList.map((instansi, i) => <option key={i} value={instansi} />)}
                  </datalist>
                </div>
                <div className={styles.infoGroup} style={{ marginBottom: '20px' }}>
                  <label className={styles.infoLabel}>Upload File Scan (Wajib) <span style={{ color: 'red' }}>*</span></label>
                  <input 
                    type="file" 
                    ref={addMasukFileRef}
                    accept=".pdf,image/*,.doc,.docx,.xls,.xlsx"
                    style={{ 
                      width: '100%', 
                      padding: '10px', 
                      border: '2px dashed #cbd5e1', 
                      borderRadius: '8px',
                      background: '#f8fafc',
                      cursor: 'pointer'
                    }}
                    required
                  />
                </div>
                <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn" style={{ background: '#f1f5f9', color: '#475569' }} onClick={() => setShowAddMasukModal(false)} disabled={addingMasuk}>
                    Batal
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={addingMasuk}>
                    {addingMasuk ? <><i className="fas fa-spinner fa-spin"></i> Menyimpan...</> : <><i className="fas fa-save"></i> Simpan & Upload</>}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Generate Nomor Surat Modal */}
      {showGenerateModal && (
        <div className={styles.modalOverlay} onClick={() => !generating && setShowGenerateModal(false)}>
          <div className={styles.modalCard} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2><i className="fas fa-magic"></i> Ambil Nomor Surat Baru</h2>
              <button className={styles.closeBtn} onClick={() => !generating && setShowGenerateModal(false)}>
                <i className="fas fa-times"></i>
              </button>
            </div>
            <div className={styles.modalBody}>
              <form onSubmit={handleGenerateSurat}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                  <div className={styles.infoGroup}>
                    <label className={styles.infoLabel}>Tanggal</label>
                    <input type="date" className={styles.searchInput} value={formTanggal} onChange={e => setFormTanggal(e.target.value)} required />
                  </div>
                  <div className={styles.infoGroup}>
                    <label className={styles.infoLabel}>Tanggal Akhir Tugas</label>
                    <input 
                      type="date" 
                      className={styles.searchInput} 
                      value={formBatasWaktu} 
                      onChange={e => setFormBatasWaktu(e.target.value)} 
                    />
                  </div>
                  <div className={styles.infoGroup} style={{ position: 'relative' }}>
                    <label className={styles.infoLabel}>Topik (Kode Surat)</label>
                    <input 
                      type="text" 
                      className={styles.searchInput} 
                      value={formTopik} 
                      onChange={e => { setFormTopik(e.target.value); setSearchTopik(e.target.value); }} 
                      placeholder="Ketik topik surat..." 
                      required 
                    />
                    {searchTopik && topikList.filter(t => t.toLowerCase().includes(searchTopik.toLowerCase())).length > 0 && (
                      <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'white', border: '1px solid #cbd5e1', borderRadius: '8px', maxHeight: '150px', overflowY: 'auto', zIndex: 10, boxShadow: '0 4px 6px rgba(0,0,0,0.1)' }}>
                        {topikList.filter(t => t.toLowerCase().includes(searchTopik.toLowerCase())).map((t, i) => (
                          <div key={i} style={{ padding: '10px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9' }} onClick={() => {
                            setFormTopik(t);
                            setSearchTopik('');
                          }}>
                            {t}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className={styles.infoGroup} style={{ marginBottom: '16px' }}>
                  <label className={styles.infoLabel}>Nama Surat / Perihal</label>
                  <input type="text" className={styles.searchInput} value={formNamaSurat} onChange={e => setFormNamaSurat(e.target.value)} placeholder="Contoh: Surat Edaran Kegiatan..." required />
                </div>
                <div className={styles.infoGroup} style={{ marginBottom: '16px' }}>
                  <label className={styles.infoLabel}>Sasaran Surat</label>
                  <div style={{ display: 'flex', gap: '16px', fontSize: '0.9rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                      <input type="radio" name="sasaran" value="Guru" checked={formSasaran === 'Guru'} onChange={() => setFormSasaran('Guru')} />
                      Surat untuk Guru / Staf
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                      <input type="radio" name="sasaran" value="Siswa" checked={formSasaran === 'Siswa'} onChange={() => setFormSasaran('Siswa')} />
                      Surat untuk Siswa / Eksternal
                    </label>
                  </div>
                </div>
                {formSasaran === 'Guru' && (
                  <div className={styles.infoGroup} style={{ marginBottom: '16px', position: 'relative' }}>
                    <label className={styles.infoLabel} style={{ marginBottom: '4px' }}>Yang Ditugaskan / Kepada</label>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginBottom: '8px', textTransform: 'none', letterSpacing: 'normal' }}>(Ketik "Terlampir" jika delegasi lebih dari 10 orang)</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', padding: formDitugaskan.length > 0 ? '8px' : '0', border: '1px solid #cbd5e1', borderRadius: '8px', minHeight: '42px', alignItems: 'center' }}>
                      {formDitugaskan.map((guru, idx) => (
                        <span key={idx} style={{ background: 'var(--primary)', color: 'white', padding: '4px 10px', borderRadius: '16px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {guru}
                          <i className="fas fa-times" style={{ cursor: 'pointer' }} onClick={() => setFormDitugaskan(prev => prev.filter(g => g !== guru))}></i>
                        </span>
                      ))}
                      <input 
                        type="text" 
                        style={{ border: 'none', outline: 'none', flex: 1, minWidth: '150px', padding: formDitugaskan.length > 0 ? '4px' : '10px' }} 
                        value={searchGuru} 
                        onChange={e => setSearchGuru(e.target.value)} 
                        placeholder={formDitugaskan.length === 0 ? "Ketik nama guru..." : ""}
                      />
                    </div>
                    {searchGuru && (
                      <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'white', border: '1px solid #cbd5e1', borderRadius: '8px', maxHeight: '150px', overflowY: 'auto', zIndex: 10, boxShadow: '0 4px 6px rgba(0,0,0,0.1)' }}>
                        {[...guruList, { id: 'terlampir', nama: 'Nama Terlampir' }].filter(g => g.nama.toLowerCase().includes(searchGuru.toLowerCase()) && !formDitugaskan.includes(g.nama)).map(g => (
                          <div key={g.id} style={{ padding: '10px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9' }} onClick={() => {
                            if (g.id === 'terlampir') {
                              setFormDitugaskan(['Nama Terlampir']);
                            } else {
                              setFormDitugaskan(prev => {
                                const prevFiltered = prev.filter(p => p !== 'Nama Terlampir');
                                return [...prevFiltered, g.nama];
                              });
                            }
                            setSearchGuru('');
                          }}>
                            {g.nama}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <div className={styles.infoGroup} style={{ marginBottom: '24px', position: 'relative' }}>
                  <label className={styles.infoLabel}>Nama Pembuat Surat</label>
                  <input 
                    type="text" 
                    className={styles.searchInput} 
                    value={formPj} 
                    onChange={e => { setFormPj(e.target.value); setSearchPj(e.target.value); }} 
                    placeholder="Contoh: Ahmad, S.Pd" 
                    required 
                  />
                  {searchPj && guruList.filter(g => g.nama.toLowerCase().includes(searchPj.toLowerCase())).length > 0 && (
                    <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'white', border: '1px solid #cbd5e1', borderRadius: '8px', maxHeight: '150px', overflowY: 'auto', zIndex: 10, boxShadow: '0 4px 6px rgba(0,0,0,0.1)' }}>
                      {guruList.filter(g => g.nama.toLowerCase().includes(searchPj.toLowerCase())).map(g => (
                        <div key={g.id} style={{ padding: '10px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9' }} onClick={() => {
                          setFormPj(g.nama);
                          setSearchPj('');
                        }}>
                          {g.nama}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                
                <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', borderTop: '1px solid #e2e8f0', paddingTop: '16px' }}>
                  <button type="button" className="btn" style={{ background: '#f1f5f9', color: '#475569' }} onClick={() => setShowGenerateModal(false)} disabled={generating}>
                    Batal
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={generating}>
                    {generating ? <><i className="fas fa-spinner fa-spin"></i> Memproses...</> : <><i className="fas fa-bolt"></i> Generate Nomor Surat</>}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Edit Surat Modal (Khusus Admin) */}
      {isAdmin && editingItem && (
        <div className={styles.modalOverlay} onClick={() => !isSavingEdit && setEditingItem(null)}>
          <div className={styles.modalCard} onClick={e => e.stopPropagation()} style={{ maxWidth: '650px' }}>
            <div className={styles.modalHeader}>
              <h2>
                <i className="fas fa-edit" style={{ color: '#fbbf24' }}></i>
                <span>Edit {editingItem.type === 'keluar' ? 'Surat Keluar' : 'Surat Masuk'}</span>
              </h2>
              <button className={styles.closeBtn} onClick={() => !isSavingEdit && setEditingItem(null)}>
                <i className="fas fa-times"></i>
              </button>
            </div>
            <div className={styles.modalBody} style={{ display: 'block', maxHeight: '78vh', overflowY: 'auto' }}>
              <form onSubmit={handleSaveEdit}>
                {editingItem.type === 'keluar' ? (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
                      <div className={styles.infoGroup}>
                        <label className={styles.infoLabel}>Nomor Surat</label>
                        <input
                          type="text"
                          className={styles.searchInput}
                          value={editingItem.noSurat || ''}
                          onChange={e => setEditingItem({ ...editingItem, noSurat: e.target.value })}
                          placeholder="Contoh: 532/YPA/MTs-01.H.4/X/2026"
                          required
                        />
                      </div>
                      <div className={styles.infoGroup}>
                        <label className={styles.infoLabel}>Tanggal Surat</label>
                        <input
                          type="date"
                          className={styles.searchInput}
                          value={editingItem.tanggal}
                          onChange={e => setEditingItem({ ...editingItem, tanggal: e.target.value })}
                          required
                        />
                      </div>
                    </div>

                    <div className={styles.infoGroup} style={{ marginBottom: '14px' }}>
                      <label className={styles.infoLabel}>Nama Surat / Perihal</label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        value={editingItem.namaSurat}
                        onChange={e => setEditingItem({ ...editingItem, namaSurat: e.target.value })}
                        placeholder="Contoh: Surat Edaran Kegiatan..."
                        required
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
                      <div className={styles.infoGroup} style={{ position: 'relative' }}>
                        <label className={styles.infoLabel}>Topik (Kode Surat)</label>
                        <input
                          type="text"
                          className={styles.searchInput}
                          value={editingItem.topik || ''}
                          onChange={e => {
                            setEditingItem({ ...editingItem, topik: e.target.value });
                            setEditSearchTopik(e.target.value);
                          }}
                          placeholder="Pilih atau ketik topik..."
                          required
                        />
                        {editSearchTopik && topikList.filter(t => t.toLowerCase().includes(editSearchTopik.toLowerCase())).length > 0 && (
                          <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'white', border: '1px solid #cbd5e1', borderRadius: '8px', maxHeight: '140px', overflowY: 'auto', zIndex: 20, boxShadow: '0 4px 6px rgba(0,0,0,0.1)' }}>
                            {topikList.filter(t => t.toLowerCase().includes(editSearchTopik.toLowerCase())).map((t, i) => (
                              <div
                                key={i}
                                style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9', fontSize: '13px' }}
                                onClick={() => {
                                  setEditingItem({ ...editingItem, topik: t });
                                  setEditSearchTopik('');
                                }}
                              >
                                {t}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className={styles.infoGroup} style={{ position: 'relative' }}>
                        <label className={styles.infoLabel}>Nama Pembuat Surat (PJ)</label>
                        <input
                          type="text"
                          className={styles.searchInput}
                          value={editingItem.pj || ''}
                          onChange={e => {
                            setEditingItem({ ...editingItem, pj: e.target.value });
                            setEditSearchPj(e.target.value);
                          }}
                          placeholder="Pilih atau ketik nama guru..."
                          required
                        />
                        {editSearchPj && guruList.filter(g => g.nama.toLowerCase().includes(editSearchPj.toLowerCase())).length > 0 && (
                          <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'white', border: '1px solid #cbd5e1', borderRadius: '8px', maxHeight: '140px', overflowY: 'auto', zIndex: 20, boxShadow: '0 4px 6px rgba(0,0,0,0.1)' }}>
                            {guruList.filter(g => g.nama.toLowerCase().includes(editSearchPj.toLowerCase())).map(g => (
                              <div
                                key={g.id}
                                style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9', fontSize: '13px' }}
                                onClick={() => {
                                  setEditingItem({ ...editingItem, pj: g.nama });
                                  setEditSearchPj('');
                                }}
                              >
                                {g.nama}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
                      <div className={styles.infoGroup}>
                        <label className={styles.infoLabel}>Sasaran Surat</label>
                        <div style={{ display: 'flex', gap: '16px', fontSize: '0.88rem', marginTop: '6px' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                            <input
                              type="radio"
                              name="editSasaran"
                              value="Guru"
                              checked={editSasaran === 'Guru'}
                              onChange={() => setEditSasaran('Guru')}
                            />
                            Guru / Staf
                          </label>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                            <input
                              type="radio"
                              name="editSasaran"
                              value="Siswa"
                              checked={editSasaran === 'Siswa'}
                              onChange={() => setEditSasaran('Siswa')}
                            />
                            Siswa / Eksternal
                          </label>
                        </div>
                      </div>

                      <div className={styles.infoGroup}>
                        <label className={styles.infoLabel}>Tanggal Akhir Tugas (Opsional)</label>
                        <input
                          type="date"
                          className={styles.searchInput}
                          value={editingItem.batasWaktu || ''}
                          onChange={e => setEditingItem({ ...editingItem, batasWaktu: e.target.value })}
                        />
                      </div>
                    </div>

                    {editSasaran === 'Guru' && (
                      <div className={styles.infoGroup} style={{ marginBottom: '14px', position: 'relative' }}>
                        <label className={styles.infoLabel}>Yang Ditugaskan</label>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', padding: editDitugaskanList.length > 0 ? '8px' : '0', border: '1px solid #cbd5e1', borderRadius: '8px', minHeight: '40px', alignItems: 'center' }}>
                          {editDitugaskanList.map((guru, idx) => (
                            <span key={idx} style={{ background: 'var(--primary)', color: 'white', padding: '3px 8px', borderRadius: '14px', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              {guru}
                              <i className="fas fa-times" style={{ cursor: 'pointer' }} onClick={() => setEditDitugaskanList(prev => prev.filter(g => g !== guru))}></i>
                            </span>
                          ))}
                          <input
                            type="text"
                            style={{ border: 'none', outline: 'none', flex: 1, minWidth: '150px', padding: editDitugaskanList.length > 0 ? '4px' : '8px 10px', fontSize: '13px' }}
                            value={editSearchGuru}
                            onChange={e => setEditSearchGuru(e.target.value)}
                            placeholder={editDitugaskanList.length === 0 ? "Ketik nama guru atau 'Nama Terlampir'..." : ""}
                          />
                        </div>
                        {editSearchGuru && (
                          <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'white', border: '1px solid #cbd5e1', borderRadius: '8px', maxHeight: '140px', overflowY: 'auto', zIndex: 20, boxShadow: '0 4px 6px rgba(0,0,0,0.1)' }}>
                            {[...guruList, { id: 'terlampir', nama: 'Nama Terlampir' }].filter(g => g.nama.toLowerCase().includes(editSearchGuru.toLowerCase()) && !editDitugaskanList.includes(g.nama)).map(g => (
                              <div
                                key={g.id}
                                style={{ padding: '8px 12px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9', fontSize: '13px' }}
                                onClick={() => {
                                  if (g.id === 'terlampir') {
                                    setEditDitugaskanList(['Nama Terlampir']);
                                  } else {
                                    setEditDitugaskanList(prev => [...prev.filter(p => p !== 'Nama Terlampir'), g.nama]);
                                  }
                                  setEditSearchGuru('');
                                }}
                              >
                                {g.nama}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className={styles.infoGroup} style={{ marginBottom: '18px' }}>
                      <label className={styles.infoLabel}>Link File Scan / PDF Surat (Opsional)</label>
                      <input
                        type="url"
                        className={styles.searchInput}
                        value={editingItem.fileScan || ''}
                        onChange={e => setEditingItem({ ...editingItem, fileScan: e.target.value })}
                        placeholder="https://drive.google.com/..."
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
                      <div className={styles.infoGroup}>
                        <label className={styles.infoLabel}>Tanggal Masuk</label>
                        <input
                          type="date"
                          className={styles.searchInput}
                          value={editingItem.tanggal}
                          onChange={e => setEditingItem({ ...editingItem, tanggal: e.target.value })}
                          required
                        />
                      </div>
                      <div className={styles.infoGroup}>
                        <label className={styles.infoLabel}>Pengirim / Instansi Asal</label>
                        <input
                          type="text"
                          className={styles.searchInput}
                          value={editingItem.pengirim || ''}
                          onChange={e => setEditingItem({ ...editingItem, pengirim: e.target.value })}
                          placeholder="Nama instansi / pengirim..."
                          required
                        />
                      </div>
                    </div>

                    <div className={styles.infoGroup} style={{ marginBottom: '14px' }}>
                      <label className={styles.infoLabel}>Nama Surat / Perihal</label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        value={editingItem.namaSurat}
                        onChange={e => setEditingItem({ ...editingItem, namaSurat: e.target.value })}
                        placeholder="Perihal surat masuk..."
                        required
                      />
                    </div>

                    <div className={styles.infoGroup} style={{ marginBottom: '18px' }}>
                      <label className={styles.infoLabel}>Link File Scan / PDF Surat (Opsional)</label>
                      <input
                        type="url"
                        className={styles.searchInput}
                        value={editingItem.fileScan || ''}
                        onChange={e => setEditingItem({ ...editingItem, fileScan: e.target.value })}
                        placeholder="https://drive.google.com/..."
                      />
                    </div>
                  </>
                )}

                <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', borderTop: '1px solid #e2e8f0', paddingTop: '16px' }}>
                  <button type="button" className="btn" style={{ background: '#f1f5f9', color: '#475569' }} onClick={() => setEditingItem(null)} disabled={isSavingEdit}>
                    Batal
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={isSavingEdit}>
                    {isSavingEdit ? <><i className="fas fa-spinner fa-spin"></i> Menyimpan...</> : <><i className="fas fa-save"></i> Simpan Perubahan</>}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Topik Surat */}
      {isAdmin && showTopikModal && (
        <div className={styles.modalOverlay} onClick={() => !savingTopik && setShowTopikModal(false)}>
          <div className={styles.modalCard} style={{ maxWidth: '500px' }} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2>
                <i className={`fas ${editingTopik ? 'fa-edit' : 'fa-tags'}`} style={{ marginRight: '8px' }}></i>
                {editingTopik ? 'Edit Topik & Kode Surat' : 'Tambah Topik Surat Baru'}
              </h2>
              <button className={styles.closeBtn} onClick={() => !savingTopik && setShowTopikModal(false)}>
                <i className="fas fa-times"></i>
              </button>
            </div>
            <div className={styles.modalBody} style={{ padding: '22px' }}>
              <form onSubmit={handleSaveTopik} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label className={styles.infoLabel}>Kode Klasifikasi Surat <span style={{ color: '#ef4444' }}>*</span></label>
                  <input
                    type="text"
                    className={styles.formInput}
                    value={topikKodeInput}
                    onChange={(e) => setTopikKodeInput(e.target.value)}
                    placeholder="Contoh: A.11, P.2, B.3"
                    required
                    autoFocus
                  />
                </div>
                <div>
                  <label className={styles.infoLabel}>Nama Topik Surat <span style={{ color: '#ef4444' }}>*</span></label>
                  <input
                    type="text"
                    className={styles.formInput}
                    value={topikNamaInput}
                    onChange={(e) => setTopikNamaInput(e.target.value)}
                    placeholder="Contoh: Surat Keterangan Kelakuan Baik"
                    required
                  />
                </div>
                <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '10px', padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#0369a1', marginBottom: '4px' }}>
                    <i className="fas fa-eye" style={{ marginRight: '5px' }}></i> Pratinjau Format Nomor Surat Otomatis:
                  </div>
                  <div style={{ fontFamily: 'monospace', fontSize: '0.92rem', fontWeight: 700, color: '#0c4a6e' }}>
                    001/YPA/MTs-01.{topikKodeInput.trim() || 'KODE'}/XII/{new Date().getFullYear()}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', borderTop: '1px solid #e2e8f0', paddingTop: '14px' }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ background: '#f1f5f9', color: '#475569' }}
                    onClick={() => setShowTopikModal(false)}
                    disabled={savingTopik}
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={savingTopik}>
                    {savingTopik ? (
                      <><i className="fas fa-spinner fa-spin"></i> Menyimpan...</>
                    ) : (
                      <><i className="fas fa-save"></i> {editingTopik ? 'Simpan Perubahan' : 'Tambah Topik'}</>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      <div className={styles.stickyTop}>
        <div className={styles.header}>
          <div className={styles.title}>
            <div className={styles.titleIcon}>
              <i className="fas fa-envelope-open-text"></i>
            </div>
            Sistem Persuratan Digital
          </div>
          
          <div className={styles.actions}>
            <div className={styles.searchBox}>
              <i className={`fas fa-search ${styles.searchIcon}`}></i>
              <input 
                type="text" 
                placeholder="Cari surat, perihal, atau nama..." 
                className={styles.searchInput}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <button onClick={handleExportExcel} className="btn btn-gold" style={{ marginRight: '8px' }}>
              <i className="fas fa-file-excel"></i> Export Excel
            </button>
            {activeTab === 'keluar' && (
              <button className="btn btn-primary" onClick={() => setShowGenerateModal(true)}>
                <i className="fas fa-plus"></i> Ambil Nomor Surat
              </button>
            )}
            {activeTab === 'masuk' && (
              <button className="btn btn-primary" onClick={() => setShowAddMasukModal(true)}>
                <i className="fas fa-plus"></i> Tambah Surat Masuk
              </button>
            )}
            {activeTab === 'topik' && isAdmin && (
              <button className="btn btn-primary" onClick={handleOpenAddTopik}>
                <i className="fas fa-plus"></i> Tambah Topik Surat
              </button>
            )}
          </div>
        </div>

        {/* Tab Navigation */}
        <div style={{ display: 'flex', gap: '8px', padding: '0 24px', background: 'white', borderBottom: '1px solid #e2e8f0', overflowX: 'auto' }}>
          <button 
            style={{ padding: '16px 24px', border: 'none', background: 'transparent', fontWeight: 600, fontSize: '0.95rem', color: activeTab === 'keluar' ? 'var(--primary)' : '#64748b', borderBottom: activeTab === 'keluar' ? '3px solid var(--primary)' : '3px solid transparent', cursor: 'pointer', transition: 'all 0.2s', whiteSpace: 'nowrap' }}
            onClick={() => setActiveTab('keluar')}
          >
            <i className="fas fa-paper-plane" style={{ marginRight: '8px' }}></i> Surat Keluar
          </button>
          <button 
            style={{ padding: '16px 24px', border: 'none', background: 'transparent', fontWeight: 600, fontSize: '0.95rem', color: activeTab === 'masuk' ? 'var(--primary)' : '#64748b', borderBottom: activeTab === 'masuk' ? '3px solid var(--primary)' : '3px solid transparent', cursor: 'pointer', transition: 'all 0.2s', whiteSpace: 'nowrap' }}
            onClick={() => setActiveTab('masuk')}
          >
            <i className="fas fa-inbox" style={{ marginRight: '8px' }}></i> Surat Masuk
          </button>
          <button 
            style={{ padding: '16px 24px', border: 'none', background: 'transparent', fontWeight: 600, fontSize: '0.95rem', color: activeTab === 'tagihan' ? '#ef4444' : '#64748b', borderBottom: activeTab === 'tagihan' ? '3px solid #ef4444' : '3px solid transparent', cursor: 'pointer', transition: 'all 0.2s', whiteSpace: 'nowrap' }}
            onClick={() => setActiveTab('tagihan')}
          >
            <i className="fas fa-exclamation-triangle" style={{ marginRight: '8px' }}></i> Tagihan Arsip
          </button>
          <button 
            style={{ padding: '16px 24px', border: 'none', background: 'transparent', fontWeight: 600, fontSize: '0.95rem', color: activeTab === 'tugas' ? '#10b981' : '#64748b', borderBottom: activeTab === 'tugas' ? '3px solid #10b981' : '3px solid transparent', cursor: 'pointer', transition: 'all 0.2s', whiteSpace: 'nowrap' }}
            onClick={() => setActiveTab('tugas')}
          >
            <i className="fas fa-users-cog" style={{ marginRight: '8px' }}></i> Delegasi Tugas
          </button>
          <button 
            style={{ padding: '16px 24px', border: 'none', background: 'transparent', fontWeight: 600, fontSize: '0.95rem', color: activeTab === 'generate' ? '#8b5cf6' : '#64748b', borderBottom: activeTab === 'generate' ? '3px solid #8b5cf6' : '3px solid transparent', cursor: 'pointer', transition: 'all 0.2s', whiteSpace: 'nowrap' }}
            onClick={() => setActiveTab('generate')}
          >
            <i className="fas fa-print" style={{ marginRight: '8px' }}></i> Generate Surat
          </button>
          <button 
            style={{ padding: '16px 24px', border: 'none', background: 'transparent', fontWeight: 600, fontSize: '0.95rem', color: activeTab === 'topik' ? '#0284c7' : '#64748b', borderBottom: activeTab === 'topik' ? '3px solid #0284c7' : '3px solid transparent', cursor: 'pointer', transition: 'all 0.2s', whiteSpace: 'nowrap' }}
            onClick={() => setActiveTab('topik')}
          >
            <i className="fas fa-tags" style={{ marginRight: '8px' }}></i> Topik Surat
          </button>
        </div>
        </div>

        {/* Filter Tanggal Bar (Surat Keluar, Surat Masuk, Tagihan Arsip, Delegasi Tugas) */}
        {!loading && !error && activeTab !== 'generate' && activeTab !== 'topik' && (
          <div style={{ padding: '0 24px' }}>
            <div
              style={{
                background: 'white',
                borderRadius: '12px',
                padding: '12px 16px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                boxShadow: '0 2px 4px rgba(0, 0, 0, 0.04)',
                border: isDateFilterActive ? '1.5px solid #0ea5e9' : '1px solid #e2e8f0',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#334155', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <i className="fas fa-calendar-alt" style={{ color: '#0284c7' }}></i>
                  Filter Tanggal:
                </span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <input
                    type="date"
                    aria-label="Tanggal Mulai"
                    value={filterStartDate}
                    onChange={(e) => setFilterStartDate(e.target.value)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.83rem',
                      color: '#1e293b',
                      background: filterStartDate ? '#f0f9ff' : '#f8fafc',
                      fontWeight: filterStartDate ? 600 : 400,
                      outline: 'none',
                    }}
                  />
                  <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>s/d</span>
                  <input
                    type="date"
                    aria-label="Tanggal Akhir"
                    value={filterEndDate}
                    min={filterStartDate || undefined}
                    onChange={(e) => setFilterEndDate(e.target.value)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.83rem',
                      color: '#1e293b',
                      background: filterEndDate ? '#f0f9ff' : '#f8fafc',
                      fontWeight: filterEndDate ? 600 : 400,
                      outline: 'none',
                    }}
                  />
                </div>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => applyDatePreset('today')}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '999px',
                      border: '1px solid #cbd5e1',
                      background: '#f8fafc',
                      color: '#334155',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Hari Ini
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset('month')}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '999px',
                      border: '1px solid #cbd5e1',
                      background: '#f8fafc',
                      color: '#334155',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Bulan Ini
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset('year')}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '999px',
                      border: '1px solid #cbd5e1',
                      background: '#f8fafc',
                      color: '#334155',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Tahun Ini
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {(activeTab === 'keluar' || activeTab === 'tagihan' || activeTab === 'tugas') && (
                  <select
                    aria-label="Filter Topik Surat"
                    value={filterSuratTopik}
                    onChange={(e) => setFilterSuratTopik(e.target.value)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '8px',
                      border: '1px solid',
                      borderColor: filterSuratTopik !== 'semua' ? '#0284c7' : '#cbd5e1',
                      background: filterSuratTopik !== 'semua' ? '#f0f9ff' : '#f8fafc',
                      color: filterSuratTopik !== 'semua' ? '#0369a1' : '#334155',
                      fontSize: '0.8rem',
                      fontWeight: filterSuratTopik !== 'semua' ? 700 : 500,
                      maxWidth: '240px',
                      outline: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    <option value="semua">Semua Topik Surat</option>
                    {kodeSuratList.map((k) => (
                      <option key={k.id} value={k.topik}>
                        [{k.kode}] {k.topik}
                      </option>
                    ))}
                  </select>
                )}

                {activeTab === 'keluar' && (
                  <select
                    aria-label="Filter Status Arsip"
                    value={filterStatusArsip}
                    onChange={(e) => setFilterStatusArsip(e.target.value as 'semua' | 'sudah' | 'belum')}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '8px',
                      border: '1px solid',
                      borderColor: filterStatusArsip !== 'semua' ? '#059669' : '#cbd5e1',
                      background: filterStatusArsip !== 'semua' ? '#ecfdf5' : '#f8fafc',
                      color: filterStatusArsip !== 'semua' ? '#047857' : '#334155',
                      fontSize: '0.8rem',
                      fontWeight: filterStatusArsip !== 'semua' ? 700 : 500,
                      outline: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    <option value="semua">Semua Status Arsip</option>
                    <option value="sudah">Sudah Diarsipkan</option>
                    <option value="belum">Belum Diarsipkan</option>
                  </select>
                )}

                {(isDateFilterActive || isSuratExtraFilterActive) && (
                  <>
                    <span
                      style={{
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        color: '#0369a1',
                        background: '#e0f2fe',
                        padding: '4px 10px',
                        borderRadius: '999px',
                      }}
                    >
                      {activeDataLength} data cocok
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        applyDatePreset('clear');
                        setFilterSuratTopik('semua');
                        setFilterStatusArsip('semua');
                      }}
                      style={{
                        padding: '5px 11px',
                        borderRadius: '8px',
                        border: '1px solid #fecaca',
                        background: '#fee2e2',
                        color: '#dc2626',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                      }}
                    >
                      <i className="fas fa-times"></i> Reset Filter
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Dashboard Analytics for Surat Keluar */}
        {!loading && !error && activeTab === 'keluar' && (
          <div style={{ padding: '4px 24px 0 24px' }}>
            <div style={{ 
              background: 'white', 
              borderRadius: '12px', 
              padding: '16px 24px', 
              display: 'flex', 
              flexWrap: 'wrap',
              gap: '24px', 
              boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
              border: '1px solid #e2e8f0',
              borderLeft: '4px solid #3b82f6'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: '220px', flex: 1 }}>
                <div className={styles.statIcon} style={{ color: '#3b82f6', background: '#eff6ff' }}>
                  <i className="fas fa-envelope"></i>
                </div>
                <div className={styles.statInfo}>
                  <span className={styles.statLabel}>{isDateFilterActive ? 'SURAT KELUAR (TERFILTER)' : 'TOTAL SURAT KELUAR'}</span>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className={styles.statValue}>{isDateFilterActive ? filteredKeluar.length : totalKeluar}</span>
                    {isDateFilterActive && (
                      <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Dari total {totalKeluar} surat keluar</span>
                    )}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: '220px', flex: 1 }}>
                <div className={styles.statIcon} style={{ color: '#ef4444', background: '#fef2f2' }}>
                  <i className="fas fa-exclamation-triangle"></i>
                </div>
                <div className={styles.statInfo}>
                  <span className={styles.statLabel}>{isDateFilterActive ? 'BELUM DIARSIPKAN (TERFILTER)' : 'BELUM DIARSIPKAN'}</span>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className={styles.statValue} style={{ color: '#ef4444' }}>{isDateFilterActive ? filteredTagihan.length : totalBelumArsipKeluar}</span>
                    <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Menunggu upload scan/PDF</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      

        {/* Info & Summary Bar for Topik Surat */}
        {!loading && !error && activeTab === 'topik' && (
          <div style={{ padding: '4px 24px 0 24px' }}>
            <div style={{
              background: 'white',
              borderRadius: '12px',
              padding: '14px 20px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '14px',
              boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
              border: '1px solid #e2e8f0',
              borderLeft: '4px solid #0284c7'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                <div className={styles.statIcon} style={{ color: '#0284c7', background: '#e0f2fe' }}>
                  <i className="fas fa-tags"></i>
                </div>
                <div>
                  <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#0f172a' }}>
                    Master Topik &amp; Kode Klasifikasi Surat ({kodeSuratList.length} Topik)
                  </div>
                  <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '2px' }}>
                    Digunakan otomatis saat mengambil nomor surat: <code style={{ background: '#f1f5f9', padding: '2px 6px', borderRadius: '4px', color: '#0369a1', fontWeight: 700 }}>001/YPA/MTs-01.[KODE]/XII/{new Date().getFullYear()}</code>
                  </div>
                </div>
              </div>
              {isAdmin && (
                <button type="button" className="btn btn-primary" onClick={handleOpenAddTopik}>
                  <i className="fas fa-plus"></i> Tambah Topik Baru
                </button>
              )}
            </div>

            {/* Filter Bar khusus Tab Topik Surat */}
            <div style={{
              marginTop: '12px',
              background: 'white',
              borderRadius: '12px',
              padding: '12px 16px',
              boxShadow: '0 2px 4px rgba(0, 0, 0, 0.04)',
              border: isTopikFilterActive ? '1.5px solid #0284c7' : '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}>
              {/* Baris 1: Chip Kelompok Kode Klasifikasi */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#475569', marginRight: '4px' }}>
                  <i className="fas fa-filter" style={{ color: '#0284c7', marginRight: '5px' }}></i>
                  Kelompok Kode:
                </span>
                <button
                  type="button"
                  onClick={() => setFilterKodeGrup('semua')}
                  style={{
                    padding: '4px 11px',
                    borderRadius: '999px',
                    border: '1px solid',
                    borderColor: filterKodeGrup === 'semua' ? '#0284c7' : '#cbd5e1',
                    background: filterKodeGrup === 'semua' ? '#0284c7' : '#f8fafc',
                    color: filterKodeGrup === 'semua' ? '#ffffff' : '#334155',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Semua ({kodeSuratList.length})
                </button>
                {kodeGrupOrder.map((prefix) => {
                  const isActive = filterKodeGrup === prefix;
                  const label = KODE_GRUP_LABELS[prefix] ? `${prefix} - ${KODE_GRUP_LABELS[prefix]}` : `Kode ${prefix}`;
                  return (
                    <button
                      key={prefix}
                      type="button"
                      onClick={() => setFilterKodeGrup(prefix)}
                      style={{
                        padding: '4px 11px',
                        borderRadius: '999px',
                        border: '1px solid',
                        borderColor: isActive ? '#0284c7' : '#cbd5e1',
                        background: isActive ? '#0284c7' : '#f8fafc',
                        color: isActive ? '#ffffff' : '#334155',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      {label} ({kodeGrupCounts[prefix]})
                    </button>
                  );
                })}
              </div>

              {/* Baris 2: Filter Pemakaian, Urutkan & Reset */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', borderTop: '1px dashed #e2e8f0', paddingTop: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <select
                    aria-label="Filter Pemakaian Topik"
                    value={filterTopikPemakaian}
                    onChange={(e) => setFilterTopikPemakaian(e.target.value as 'semua' | 'dipakai' | 'belum')}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '8px',
                      border: '1px solid',
                      borderColor: filterTopikPemakaian !== 'semua' ? '#059669' : '#cbd5e1',
                      background: filterTopikPemakaian !== 'semua' ? '#ecfdf5' : '#f8fafc',
                      color: filterTopikPemakaian !== 'semua' ? '#047857' : '#334155',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      outline: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    <option value="semua">Semua Pemakaian</option>
                    <option value="dipakai">Sudah Dipakai (&gt; 0 surat)</option>
                    <option value="belum">Belum Pernah Dipakai (0 surat)</option>
                  </select>

                  <select
                    aria-label="Urutkan Topik Surat"
                    value={sortTopik}
                    onChange={(e) => setSortTopik(e.target.value as 'default' | 'kode' | 'terbanyak')}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      background: '#f8fafc',
                      color: '#334155',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      outline: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    <option value="default">Urutan Bawaan</option>
                    <option value="kode">Urut Kode (A → Z)</option>
                    <option value="terbanyak">Paling Sering Dipakai</option>
                  </select>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0369a1', background: '#e0f2fe', padding: '4px 10px', borderRadius: '999px' }}>
                    Menampilkan {filteredTopik.length} dari {kodeSuratList.length} topik
                  </span>
                  {isTopikFilterActive && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterKodeGrup('semua');
                        setFilterTopikPemakaian('semua');
                        setSortTopik('default');
                      }}
                      style={{
                        padding: '5px 11px',
                        borderRadius: '8px',
                        border: '1px solid #fecaca',
                        background: '#fee2e2',
                        color: '#dc2626',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px'
                      }}
                    >
                      <i className="fas fa-times"></i> Reset Filter
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

      <div className={styles.card} style={{ marginTop: activeTab === 'masuk' ? '20px' : '0' }}>
        {loading ? (
          <InlineLoading message="Memuat Data Persuratan..." />
        ) : error ? (
          <div className={styles.loading} style={{ color: 'var(--danger)' }}>
            <i className="fas fa-exclamation-triangle" style={{ fontSize: '2rem' }}></i>
            <p>{error}</p>
          </div>
        ) : (
          <>
          {activeTab === 'generate' ? (
            <div className={styles.generateContainer} style={{ padding: '24px' }}>

              {/* Riwayat Cetak */}
              <div style={{ marginBottom: '28px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden' }}>
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', cursor: 'pointer', background: '#f1f5f9', borderBottom: showRiwayat ? '1px solid #e2e8f0' : 'none' }}
                  onClick={() => setShowRiwayat(v => !v)}
                >
                  <span style={{ fontWeight: 700, color: '#334155', fontSize: '0.95rem' }}>
                    <i className="fas fa-history" style={{ marginRight: '8px', color: '#8b5cf6' }}></i>
                    Riwayat Cetak ({riwayatCetak.length})
                  </span>
                  <i className={`fas fa-chevron-${showRiwayat ? 'up' : 'down'}`} style={{ color: '#64748b' }}></i>
                </div>
                {showRiwayat && (
                  riwayatCetak.length === 0 ? (
                    <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8', fontSize: '0.9rem' }}>
                      <i className="fas fa-clock" style={{ fontSize: '1.8rem', display: 'block', marginBottom: '8px' }}></i>
                      Belum ada riwayat cetak. Setiap kali klik <strong>"Generate &amp; Cetak Surat"</strong>, rekaman akan muncul di sini.
                      <div style={{ fontSize: '0.78rem', marginTop: '6px', color: '#cbd5e1' }}>⚠️ Riwayat tersimpan di browser ini saja</div>
                    </div>
                  ) : (() => {
                    const q = searchRiwayat.toLowerCase().trim();
                    const filtered = riwayatCetak.filter(r => {
                      const matchText = !q ||
                        (r.nomor || '').toLowerCase().includes(q) ||
                        (r.jenis || '').toLowerCase().includes(q) ||
                        (r.siswa?.nama || '').toLowerCase().includes(q) ||
                        (r.guruTugas || []).some((g: any) => (g.guru?.nama || '').toLowerCase().includes(q));
                      if (!matchText) return false;
                      if (filterRiwayatDate) {
                        const isoSurat = normalizeDateToIso(r.tanggal);
                        const isoCetak = normalizeDateToIso(r.tglCetak);
                        return isoSurat === filterRiwayatDate || isoCetak === filterRiwayatDate;
                      }
                      return true;
                    });
                    return (
                      <>
                        {/* Search & Date Filter */}
                        <div style={{ padding: '10px 14px', borderBottom: '1px solid #e2e8f0', background: 'white', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                          <div style={{ position: 'relative', flex: 1, minWidth: '200px' }}>
                            <i className="fas fa-search" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8', fontSize: '0.8rem' }}></i>
                            <input
                              type="text"
                              placeholder="Cari nomor surat atau nama surat..."
                              value={searchRiwayat}
                              onChange={(e) => setSearchRiwayat(e.target.value)}
                              style={{
                                width: '100%', padding: '8px 12px 8px 34px', border: '1px solid #e2e8f0',
                                borderRadius: '8px', fontSize: '0.82rem', outline: 'none',
                                background: '#f8fafc', transition: 'border-color 0.2s', boxSizing: 'border-box'
                              }}
                              onFocus={(e) => e.currentTarget.style.borderColor = '#8b5cf6'}
                              onBlur={(e) => e.currentTarget.style.borderColor = '#e2e8f0'}
                            />
                          </div>
                          <input
                            type="date"
                            aria-label="Filter Tanggal Riwayat Cetak"
                            value={filterRiwayatDate}
                            onChange={(e) => setFilterRiwayatDate(e.target.value)}
                            style={{
                              padding: '7px 10px', border: '1px solid #e2e8f0', borderRadius: '8px',
                              fontSize: '0.82rem', background: filterRiwayatDate ? '#f5f3ff' : '#f8fafc',
                              color: '#334155', outline: 'none'
                            }}
                          />
                          {filterRiwayatDate && (
                            <button
                              type="button"
                              onClick={() => setFilterRiwayatDate('')}
                              style={{
                                padding: '7px 10px', border: '1px solid #fecaca', borderRadius: '8px',
                                background: '#fee2e2', color: '#dc2626', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer'
                              }}
                            >
                              Reset
                            </button>
                          )}
                        </div>
                        {filtered.length === 0 ? (
                          <div style={{ padding: '20px', textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem' }}>
                            <i className="fas fa-search" style={{ display: 'block', marginBottom: 6, fontSize: '1.2rem' }}></i>
                            Tidak ditemukan riwayat untuk "{searchRiwayat}"
                          </div>
                        ) : (
                          <div style={{ maxHeight: '155px', overflowY: 'auto' }}>
                            {filtered.map((r, i) => (
                              <div key={r.id} style={{ padding: '12px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', background: i % 2 === 0 ? 'white' : '#fafafa' }}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ fontWeight: 600, fontSize: '0.85rem', color: '#1e293b', marginBottom: '3px' }}>{r.nomor}</div>
                                  <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                                    <span style={{ background: '#e0e7ff', color: '#4338ca', padding: '2px 8px', borderRadius: '10px', fontSize: '0.75rem', marginRight: '6px' }}>{r.jenis}</span>
                                    {r.siswa?.nama && <span style={{ marginRight: '4px' }}>• {r.siswa.nama}</span>}
                                    {!r.siswa?.nama && r.masukNama && <span style={{ marginRight: '4px' }}>• {r.masukNama}</span>}
                                    {r.siswaList?.length > 0 && <span style={{ marginRight: '4px' }}>• {r.siswaList.length} siswa</span>}
                                    {r.guruTugas?.length > 0 && <span style={{ marginRight: '4px' }}>• {r.guruTugas.map((g: any) => g.guru.nama).join(', ')}</span>}
                                  </div>
                                  <div style={{ fontSize: '0.73rem', color: '#94a3b8', marginTop: '3px' }}>Dicetak: {r.tglCetak}</div>
                                </div>
                                <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                                  <button
                                    className="btn"
                                    style={{ background: '#ede9fe', color: '#7c3aed', padding: '6px 12px', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
                                    onClick={() => repopulateForm(r)}
                                  >
                                    <i className="fas fa-redo"></i> Cetak Ulang
                                  </button>
                                  <button
                                    className="btn"
                                    style={{ background: '#fee2e2', color: '#ef4444', padding: '6px 10px', fontSize: '0.78rem' }}
                                    onClick={() => {
                                      const updated = riwayatCetak.filter(x => x.id !== r.id);
                                      setRiwayatCetak(updated);
                                      localStorage.setItem('keren_riwayat_cetak', JSON.stringify(updated));
                                    }}
                                    title="Hapus dari riwayat"
                                  >
                                    <i className="fas fa-trash"></i>
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    );
                  })()
                )}
              </div>

              <h3 style={{ marginBottom: '20px', color: '#1e293b' }}><i className="fas fa-print" style={{ marginRight: '8px' }}></i> Form Generate Surat</h3>
              
              <div style={{ display: 'grid', gap: '20px', maxWidth: '600px' }}>
                <div className={styles.infoGroup}>
                  <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Jenis Surat <span style={{ color: 'red' }}>*</span></label>
                  <select 
                    className={styles.searchInput} 
                    value={generateJenis}
                    onChange={(e) => {
                      setGenerateJenis(e.target.value);
                      setSearchSiswaTerm('');
                      setGenerateSiswa(null);
                      setGenerateSiswaList([]);
                      setGenerateGuruTugas([]);
                      setSearchGuruTerm('');
                      setGenerateHari('');
                      setGenerateTanggalPelaksanaan('');
                      setGenerateAcara('');
                      setGenerateDasarSurat('');
                      setGenerateTugasTtdScan(false);
                      setMutasiKelas('');
                      setMutasiNamaOrtu('');
                      setMutasiPekerjaanOrtu('');
                      setMutasiAlamatOrtu('');
                      setMutasiTanggalMasuk('');
                      setMutasiTanggalKeluar(generateTanggal);
                      setMutasiPindahKe('');
                      setMutasiAlasan('Permintaan Orang Tua');
                      setMasukNama('');
                      setMasukJk('Perempuan');
                      setMasukNisn('');
                      setMasukTtl('');
                      setMasukAlamat('');
                      setMasukKelas('VII (Tujuh)');
                      setMasukAsalSekolah('');
                    }}
                  >
                    <option value="Surat Keterangan Aktif Siswa">Surat Keterangan Aktif Siswa</option>
                    <option value="Surat Keterangan Pindah / Mutasi">Surat Keterangan Pindah / Mutasi</option>
                    <option value="Surat Kesediaan Menerima Mutasi Siswa">Surat Kesediaan Menerima Mutasi Siswa</option>
                    <option value="Surat Permohonan Izin">Surat Permohonan Izin</option>
                    <option value="Surat Tugas">Surat Tugas</option>
                    <option value="Surat Undangan GTK">Surat Undangan GTK</option>
                  </select>
                </div>

                {generateJenis === 'Surat Permohonan Izin' && (
                  <div className={styles.infoGroup}>
                    <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Tujuan Surat (Kepada Yth) <span style={{ color: 'red' }}>*</span></label>
                    <textarea 
                      className={styles.searchInput}
                      style={{ resize: 'vertical', minHeight: '80px', padding: '10px 14px' }}
                      placeholder="Contoh:&#10;Bapak Pengasuh PP. Al-Hikmah&#10;Bapak Pengasuh PP. An-Naslihah"
                      value={generateTujuan}
                      onChange={(e) => setGenerateTujuan(e.target.value)}
                    />
                  </div>
                )}

                <div className={styles.infoGroup}>
                  <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Nomor Surat <span style={{ color: 'red' }}>*</span></label>
                  <input 
                    type="text" 
                    className={styles.searchInput}
                    placeholder={
                      generateJenis === 'Surat Keterangan Aktif Siswa' 
                        ? "Contoh: 115/YPA/MTs-01.A.1/VI/2026" 
                        : generateJenis === 'Surat Keterangan Pindah / Mutasi'
                        ? "Contoh: 535/YPA/MTs-01.A.3/X/2026"
                        : generateJenis === 'Surat Kesediaan Menerima Mutasi Siswa'
                        ? "Contoh: 594/YPA/MTs.S.2/XI/2026"
                        : generateJenis === 'Surat Undangan GTK'
                        ? "Contoh: 329/YPA/MTs-01.P.8/VII/2026"
                        : generateJenis === 'Surat Tugas'
                        ? "Contoh: 642/YPA/MTs-01.P.2/XII/2026"
                        : "Contoh: 309/YPA/MTs-01.A.8/VII/2026"
                    }
                    value={generateNomor}
                    onChange={(e) => setGenerateNomor(e.target.value)}
                  />
                </div>

                {generateJenis === 'Surat Undangan GTK' && (
                  <>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Hari <span style={{ color: 'red' }}>*</span></label>
                      <input 
                        type="text" 
                        className={styles.searchInput}
                        placeholder="Contoh: Jum'at"
                        value={generateHari}
                        onChange={(e) => setGenerateHari(e.target.value)}
                      />
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Tanggal Pelaksanaan <span style={{ color: 'red' }}>*</span></label>
                      <input 
                        type="text" 
                        className={styles.searchInput}
                        placeholder="Contoh: 24 Juli 2027"
                        value={generateTanggalPelaksanaan}
                        onChange={(e) => setGenerateTanggalPelaksanaan(e.target.value)}
                      />
                    </div>
                  </>
                )}

                {generateJenis === 'Surat Tugas' && (
                  <div className={styles.infoGroup}>
                    <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>
                      Dasar Surat <span style={{ fontWeight: 400, color: '#64748b', fontSize: '0.8rem' }}>(Opsional — kosongkan jika tidak ada)</span>
                    </label>
                    <textarea
                      className={styles.searchInput}
                      rows={2}
                      style={{ resize: 'vertical', minHeight: '64px', padding: '10px 14px', borderRadius: '14px', lineHeight: '1.45', fontFamily: 'inherit' }}
                      placeholder="Contoh: Surat Undangan Kepala Kantor Kemenag Kab. Malang Nomor B-123/Kk.13.35/2/PP.00/XII/2026 tanggal 20 Desember 2026"
                      value={generateDasarSurat}
                      onChange={(e) => setGenerateDasarSurat(e.target.value)}
                    />
                  </div>
                )}

                {(generateJenis === 'Surat Permohonan Izin' || generateJenis === 'Surat Tugas') && (
                  <>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>{generateJenis === 'Surat Tugas' ? 'Konteks / Nama Tugas' : 'Konteks / Nama Kegiatan'} <span style={{ color: 'red' }}>*</span></label>
                      <input 
                        type="text" 
                        className={styles.searchInput}
                        placeholder={generateJenis === 'Surat Tugas' ? "Contoh: mengikuti Bimtek Satuan Pendidikan Ramah Anak / menjadi Panitia Expo" : "Contoh: MATAMUDA Tahun Ajaran 2026/2027"}
                        value={generateKonteks}
                        onChange={(e) => setGenerateKonteks(e.target.value)}
                      />
                    </div>
                    {generateJenis === 'Surat Permohonan Izin' && (
                      <div className={styles.infoGroup}>
                        <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Kegiatan yang Diikuti <span style={{ color: 'red' }}>*</span></label>
                        <input 
                          type="text" 
                          className={styles.searchInput}
                          placeholder="Contoh: Latihan PBB dan Tampilan Matamuda"
                          value={generateKegiatan}
                          onChange={(e) => setGenerateKegiatan(e.target.value)}
                        />
                      </div>
                    )}
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Hari, Tanggal Pelaksanaan <span style={{ color: 'red' }}>*</span></label>
                      <input 
                        type="text" 
                        className={styles.searchInput}
                        placeholder={generateJenis === 'Surat Tugas' ? "Contoh: Selasa - Kamis, 30 Juni - 02 Juli 2026" : "Contoh: Selasa - Jumat, 14-17 Juli 2026"}
                        value={generateHariTanggal}
                        onChange={(e) => setGenerateHariTanggal(e.target.value)}
                      />
                    </div>
                  </>
                )}

                {(generateJenis === 'Surat Permohonan Izin' || generateJenis === 'Surat Undangan GTK' || generateJenis === 'Surat Tugas') && (
                  <div className={styles.infoGroup}>
                    <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>
                      {generateJenis === 'Surat Tugas' ? (
                        <>Waktu / Pukul <span style={{ fontWeight: 400, color: '#64748b', fontSize: '0.8rem' }}>(Opsional)</span></>
                      ) : (
                        <>Pukul <span style={{ color: 'red' }}>*</span></>
                      )}
                    </label>
                    <input 
                      type="text" 
                      className={styles.searchInput}
                      placeholder={generateJenis === 'Surat Undangan GTK' ? "Contoh: 13.00 - selesai" : generateJenis === 'Surat Tugas' ? "Contoh: 08.00 WIB - selesai (kosongkan jika tidak perlu)" : "Contoh: Pukul 12.00 - 15.30 WIB"}
                      value={generateWaktu}
                      onChange={(e) => setGenerateWaktu(e.target.value)}
                    />
                  </div>
                )}

                {(generateJenis === 'Surat Permohonan Izin' || generateJenis === 'Surat Tugas' || generateJenis === 'Surat Undangan GTK') && (
                  <div className={styles.infoGroup}>
                    <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Tempat <span style={{ color: 'red' }}>*</span></label>
                    <input 
                      type="text" 
                      className={styles.searchInput}
                      placeholder="Contoh: Kantor MTs Almaarif 01 Singosari"
                      value={generateTempat}
                      onChange={(e) => setGenerateTempat(e.target.value)}
                    />
                  </div>
                )}

                {generateJenis === 'Surat Undangan GTK' && (
                  <div className={styles.infoGroup}>
                    <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Acara <span style={{ color: 'red' }}>*</span></label>
                    <textarea
                      className={styles.searchInput}
                      rows={3}
                      style={{
                        resize: 'vertical',
                        minHeight: '84px',
                        padding: '10px 14px',
                        borderRadius: '14px',
                        lineHeight: '1.5',
                        fontFamily: 'inherit'
                      }}
                      placeholder={"Contoh (tekan Enter untuk menambah acara ke bawah):\n1. Rapat Rutin Awal Tahun Ajaran Baru 2026/2027\n2. Pembagian Tugas Mengajar"}
                      value={generateAcara}
                      onChange={(e) => setGenerateAcara(e.target.value)}
                    />
                    <span style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '4px', display: 'block' }}>
                      <i className="fas fa-info-circle" style={{ marginRight: '4px', color: '#0284c7' }}></i>
                      Tekan <strong>Enter</strong> untuk menambahkan beberapa poin acara ke bawah.
                    </span>
                  </div>
                )}

                {(generateJenis === 'Surat Keterangan Aktif Siswa' || generateJenis === 'Surat Keterangan Pindah / Mutasi' || generateJenis === 'Surat Kesediaan Menerima Mutasi Siswa' || generateJenis === 'Surat Permohonan Izin') && (
                  <div className={styles.infoGroup} style={{ position: 'relative' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem', marginBottom: 0 }}>
                        {generateJenis === 'Surat Kesediaan Menerima Mutasi Siswa' ? 'Cari Siswa dari Buku Induk (Opsional — bisa langsung isi manual di bawah)' : <>Pilih Siswa <span style={{ color: 'red' }}>*</span></>}
                      </label>
                      {generateJenis === 'Surat Permohonan Izin' && (
                        <button 
                          type="button"
                          className="btn"
                          style={{ background: '#e0e7ff', color: '#4338ca', padding: '2px 8px', fontSize: '0.75rem', borderRadius: '4px', border: 'none', cursor: 'pointer', fontWeight: 600 }}
                          onClick={() => {
                            if (!generateSiswaList.find(s => s.id === 'terlampir')) {
                              setGenerateSiswaList(prev => [...prev, { id: 'terlampir', nama: 'Nama-Nama Terlampir', rombel: '-', domisili: '-' }]);
                              setSearchSiswaTerm('');
                            }
                          }}
                        >
                          + Klik Tambah "Nama-Nama Terlampir"
                        </button>
                      )}
                    </div>
                  
                  {generateJenis === 'Surat Permohonan Izin' && generateSiswaList.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '8px' }}>
                      {generateSiswaList.map((siswa, idx) => (
                        <div key={siswa.id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', padding: '8px 12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{idx + 1}. {siswa.nama}</div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{siswa.rombel} ({siswa.domisili})</div>
                          </div>
                          <button className="btn btn-sm btn-danger" onClick={() => setGenerateSiswaList(prev => prev.filter(s => s.id !== siswa.id))}>
                            <i className="fas fa-times"></i>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <input 
                    type="text" 
                    className={styles.searchInput}
                    placeholder={(generateJenis === 'Surat Keterangan Aktif Siswa' || generateJenis === 'Surat Keterangan Pindah / Mutasi') ? "Ketik minimal 3 huruf nama siswa..." : "Cari dan klik siswa untuk ditambahkan..."}
                    value={searchSiswaTerm}
                    onChange={(e) => {
                      setSearchSiswaTerm(e.target.value);
                      if ((generateJenis === 'Surat Keterangan Aktif Siswa' || generateJenis === 'Surat Keterangan Pindah / Mutasi') && (!generateSiswa || e.target.value !== generateSiswa.nama)) {
                        setGenerateSiswa(null);
                      }
                    }}
                  />
                  {isSearchingSiswa && (
                    <div style={{ position: 'absolute', right: '16px', top: (generateJenis === 'Surat Permohonan Izin' && generateSiswaList.length > 0) ? 'auto' : '38px', bottom: (generateJenis === 'Surat Permohonan Izin' && generateSiswaList.length > 0) ? '12px' : 'auto', color: '#64748b' }}>
                      <i className="fas fa-spinner fa-spin"></i>
                    </div>
                  )}
                  {showSiswaDropdown && siswaOptions.length > 0 && (
                    <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'white', border: '1px solid #e2e8f0', borderRadius: '12px', marginTop: '4px', zIndex: 10, boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)', maxHeight: '250px', overflowY: 'auto' }}>
                      {siswaOptions.map(siswa => (
                        <div 
                          key={siswa.id} 
                          style={{ padding: '12px 16px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9' }}
                          onClick={() => {
                            if (generateJenis === 'Surat Keterangan Aktif Siswa' || generateJenis === 'Surat Keterangan Pindah / Mutasi' || generateJenis === 'Surat Kesediaan Menerima Mutasi Siswa') {
                              setGenerateSiswa(siswa);
                              setSearchSiswaTerm(siswa.nama);
                              if (generateJenis === 'Surat Keterangan Pindah / Mutasi') {
                                setMutasiKelas(formatKelasMutasi(siswa.rombel));
                                setMutasiNamaOrtu(siswa.namaAyah || siswa.namaIbu || siswa.namaWali || '');
                                setMutasiPekerjaanOrtu(siswa.pekerjaanAyah || siswa.pekerjaanIbu || siswa.pekerjaanWali || '');
                                setMutasiAlamatOrtu(siswa.alamat || siswa.alamatWali || '');
                                setMutasiTanggalMasuk(siswa.tanggalDiterima || '');
                                setMutasiTanggalKeluar(generateTanggal || new Date().toLocaleDateString('id-ID', { year: 'numeric', month: 'long', day: 'numeric' }));
                              } else if (generateJenis === 'Surat Kesediaan Menerima Mutasi Siswa') {
                                setMasukNama(siswa.nama || '');
                                setMasukJk(formatJenisKelaminMutasi(siswa.jenisKelamin));
                                setMasukNisn(siswa.nisn || '');
                                setMasukTtl([siswa.tempatLahir, siswa.tanggalLahir].filter(Boolean).join(', '));
                                setMasukAlamat(siswa.alamat || siswa.alamatWali || '');
                                setMasukKelas(formatKelasMutasi(siswa.rombel) || 'VII (Tujuh)');
                                setMasukAsalSekolah(siswa.sekolahSebelumnya || siswa.asalSekolah || '');
                              }
                            } else {
                              if (!generateSiswaList.find(s => s.id === siswa.id)) {
                                setGenerateSiswaList(prev => [...prev, siswa]);
                              }
                              setSearchSiswaTerm('');
                            }
                            setShowSiswaDropdown(false);
                          }}
                        >
                          <div style={{ fontWeight: 600, color: '#1e293b' }}>{siswa.nama}</div>
                          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Kelas {siswa.rombel} • NIS: {siswa.nis} • {siswa.domisili}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  </div>
                )}

                {generateJenis === 'Surat Keterangan Pindah / Mutasi' && (
                  <>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Kelas <span style={{ color: 'red' }}>*</span></label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Contoh: IX (Sembilan)"
                        value={mutasiKelas}
                        onChange={(e) => setMutasiKelas(e.target.value)}
                      />
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Nama Orang Tua <span style={{ color: 'red' }}>*</span></label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Contoh: Muhammad Zainal Arifin"
                        value={mutasiNamaOrtu}
                        onChange={(e) => setMutasiNamaOrtu(e.target.value)}
                      />
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Pekerjaan Orang Tua / Wali</label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Contoh: Wiraswasta"
                        value={mutasiPekerjaanOrtu}
                        onChange={(e) => setMutasiPekerjaanOrtu(e.target.value)}
                      />
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Alamat Orang Tua</label>
                      <textarea
                        className={styles.searchInput}
                        style={{ resize: 'vertical', minHeight: '72px', padding: '10px 14px', borderRadius: '14px' }}
                        placeholder="Contoh: DSN. CUKAL BENDOSARI PUJON, RT005, RW001, BENDOSARI, KEC. PUJON, KABUPATEN MALANG, JAWA TIMUR"
                        value={mutasiAlamatOrtu}
                        onChange={(e) => setMutasiAlamatOrtu(e.target.value)}
                      />
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Mulai Masuk Sekolah Tanggal <span style={{ color: 'red' }}>*</span></label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Contoh: 14 Juli 2024"
                        value={mutasiTanggalMasuk}
                        onChange={(e) => setMutasiTanggalMasuk(e.target.value)}
                      />
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Tanggal Pindah / Keluar <span style={{ color: 'red' }}>*</span></label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Contoh: 27 Oktober 2026"
                        value={mutasiTanggalKeluar}
                        onChange={(e) => setMutasiTanggalKeluar(e.target.value)}
                      />
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Pindah ke (Sekolah / Madrasah Tujuan) <span style={{ color: 'red' }}>*</span></label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Contoh: SMP NEGERI 4 PUJON SATU ATAP"
                        value={mutasiPindahKe}
                        onChange={(e) => setMutasiPindahKe(e.target.value)}
                      />
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Pindah / Keluar karena <span style={{ color: 'red' }}>*</span></label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Contoh: Permintaan Orang Tua"
                        value={mutasiAlasan}
                        onChange={(e) => setMutasiAlasan(e.target.value)}
                      />
                    </div>
                  </>
                )}

                {generateJenis === 'Surat Kesediaan Menerima Mutasi Siswa' && (
                  <>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Nama Siswa <span style={{ color: 'red' }}>*</span></label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Contoh: BILLATUS ZAHYATIL ILYA"
                        value={masukNama}
                        onChange={(e) => setMasukNama(e.target.value)}
                      />
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Jenis Kelamin <span style={{ color: 'red' }}>*</span></label>
                      <select
                        className={styles.searchInput}
                        value={masukJk}
                        onChange={(e) => setMasukJk(e.target.value)}
                      >
                        <option value="Laki-Laki">Laki-Laki</option>
                        <option value="Perempuan">Perempuan</option>
                      </select>
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>NISN <span style={{ color: 'red' }}>*</span></label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Contoh: 0134334994"
                        value={masukNisn}
                        onChange={(e) => setMasukNisn(e.target.value)}
                      />
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Tempat, Tanggal Lahir <span style={{ color: 'red' }}>*</span></label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Contoh: Malang, 26 Agustus 2013"
                        value={masukTtl}
                        onChange={(e) => setMasukTtl(e.target.value)}
                      />
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Alamat <span style={{ color: 'red' }}>*</span></label>
                      <textarea
                        className={styles.searchInput}
                        style={{ resize: 'vertical', minHeight: '72px', padding: '10px 14px', borderRadius: '14px' }}
                        placeholder="Contoh: Dsn. Songsong RT 04 RW 02 Ardimulyo, Singosari, Malang, Jawa Timur"
                        value={masukAlamat}
                        onChange={(e) => setMasukAlamat(e.target.value)}
                      />
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Kelas <span style={{ color: 'red' }}>*</span></label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Contoh: VII (Tujuh) atau 7"
                        value={masukKelas}
                        onChange={(e) => setMasukKelas(e.target.value)}
                      />
                    </div>
                    <div className={styles.infoGroup}>
                      <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Asal Sekolah / Madrasah <span style={{ color: 'red' }}>*</span></label>
                      <input
                        type="text"
                        className={styles.searchInput}
                        placeholder="Contoh: SMP ISLAM NAILUL FAALAH"
                        value={masukAsalSekolah}
                        onChange={(e) => setMasukAsalSekolah(e.target.value)}
                      />
                    </div>
                  </>
                )}

                {generateJenis === 'Surat Tugas' && (
                  <div className={styles.infoGroup} style={{ position: 'relative' }}>
                    <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem', display: 'block', marginBottom: '4px' }}>Pilih Guru yang Ditugaskan <span style={{ color: 'red' }}>*</span></label>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginBottom: '8px' }}>(Ketik "Terlampir" jika delegasi lebih dari 10 orang)</div>
                    
                    {generateGuruTugas.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '8px' }}>
                        {generateGuruTugas.map((item, idx) => (
                          <div key={item.guru.id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', padding: '8px 12px', borderRadius: '8px', border: '1px solid #e2e8f0', gap: '10px' }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{item.guru.id === 'terlampir' ? item.guru.nama : `${idx + 1}. ${item.guru.nama}`}</div>
                              {item.guru.id !== 'terlampir' && (
                                <input 
                                  type="text"
                                  style={{ width: '100%', padding: '4px 8px', marginTop: '4px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '0.8rem' }}
                                  placeholder="Tugas sebagai (contoh: Ketua/Perlengkapan/Dokumentasi)"
                                  value={item.tugas}
                                  onChange={(e) => {
                                    const newGuru = [...generateGuruTugas];
                                    newGuru[idx].tugas = e.target.value;
                                    setGenerateGuruTugas(newGuru);
                                  }}
                                />
                              )}
                            </div>
                            <button className="btn btn-sm btn-danger" onClick={() => setGenerateGuruTugas(prev => prev.filter((_, i) => i !== idx))}>
                              <i className="fas fa-times"></i>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {!generateGuruTugas.some(g => g.guru.id === 'terlampir') && (
                      <>
                        <input 
                          type="text" 
                          className={styles.searchInput}
                          placeholder="Cari dan klik guru untuk ditambahkan..."
                          value={searchGuruTerm}
                          onChange={(e) => setSearchGuruTerm(e.target.value)}
                        />
                        {isSearchingGuru && (
                          <div style={{ position: 'absolute', right: '16px', top: (generateGuruTugas.length > 0) ? 'auto' : '38px', bottom: (generateGuruTugas.length > 0) ? '12px' : 'auto', color: '#64748b' }}>
                            <i className="fas fa-spinner fa-spin"></i>
                          </div>
                        )}
                        {showGuruDropdown && guruOptions.length > 0 && (
                          <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'white', border: '1px solid #e2e8f0', borderRadius: '12px', marginTop: '4px', zIndex: 10, boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)', maxHeight: '250px', overflowY: 'auto' }}>
                            {guruOptions.map(guru => (
                              <div 
                                key={guru.id} 
                                style={{ padding: '12px 16px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9' }}
                                onClick={() => {
                                  if (guru.id === 'terlampir') {
                                    setGenerateGuruTugas([{ guru: guru, tugas: '-' }]);
                                  } else if (!generateGuruTugas.find(g => g.guru.id === guru.id)) {
                                    setGenerateGuruTugas(prev => [...prev, { guru: guru, tugas: '' }]);
                                  }
                                  setSearchGuruTerm('');
                                  setShowGuruDropdown(false);
                                }}
                              >
                                <div style={{ fontWeight: 600, color: '#1e293b' }}>{guru.nama}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {generateJenis === 'Surat Tugas' && (
                  <div style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '10px',
                    padding: '10px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px'
                  }}>
                    <input
                      id="tugas-ttd-scan"
                      type="checkbox"
                      checked={generateTugasTtdScan}
                      onChange={(e) => setGenerateTugasTtdScan(e.target.checked)}
                      style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#059669' }}
                    />
                    <label htmlFor="tugas-ttd-scan" style={{ fontSize: '0.86rem', fontWeight: 600, color: '#334155', cursor: 'pointer', margin: 0 }}>
                      Sertakan Tanda Tangan Scan Kepala Madrasah <span style={{ fontWeight: 400, color: '#64748b' }}>(jika tidak dicentang, kosong untuk TTD basah)</span>
                    </label>
                  </div>
                )}

                <div className={styles.infoGroup}>
                  <label style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>Tanggal Surat <span style={{ color: 'red' }}>*</span></label>
                  <input 
                    type="text" 
                    className={styles.searchInput}
                    placeholder="Contoh: 17 Juli 2026"
                    value={generateTanggal}
                    onChange={(e) => setGenerateTanggal(e.target.value)}
                  />
                </div>

                <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <button 
                    className="btn btn-primary" 
                    style={{ width: '100%', padding: '12px' }}
                    onClick={handleSaveAndPrint}
                    disabled={
                      !generateNomor || 
                      !generateTanggal || 
                      (generateJenis === 'Surat Keterangan Aktif Siswa' && !generateSiswa) ||
                      (generateJenis === 'Surat Keterangan Pindah / Mutasi' && (
                        !generateSiswa ||
                        !mutasiKelas ||
                        !mutasiNamaOrtu ||
                        !mutasiTanggalMasuk ||
                        !mutasiTanggalKeluar ||
                        !mutasiPindahKe ||
                        !mutasiAlasan
                      )) ||
                      (generateJenis === 'Surat Kesediaan Menerima Mutasi Siswa' && (
                        !masukNama ||
                        !masukNisn ||
                        !masukTtl ||
                        !masukAlamat ||
                        !masukKelas ||
                        !masukAsalSekolah
                      )) ||
                      (generateJenis === 'Surat Permohonan Izin' && (
                        generateSiswaList.length === 0 || 
                        !generateTujuan || 
                        !generateKegiatan || 
                        !generateKonteks ||
                        !generateHariTanggal ||
                        !generateWaktu ||
                        !generateTempat
                      )) ||
                      (generateJenis === 'Surat Tugas' && (
                        generateGuruTugas.length === 0 || 
                        !generateKonteks || 
                        !generateHariTanggal || 
                        !generateTempat
                      )) ||
                      (generateJenis === 'Surat Undangan GTK' && (
                        !generateHari || 
                        !generateTanggalPelaksanaan || 
                        !generateWaktu || 
                        !generateTempat || 
                        !generateAcara
                      ))
                    }                  >
                    <i className="fas fa-print"></i> Generate & Cetak Surat
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
            <div className={styles.tableContainer}>
              <table className={styles.table}>
              <thead>
                {activeTab === 'keluar' || activeTab === 'tagihan' ? (
                  <tr>
                    <th style={{ width: '60px', textAlign: 'center' }}>No</th>
                    <th>Tanggal</th>
                    <th>Nomor Surat</th>
                    <th>Nama Surat</th>
                    <th>Yang Ditugaskan</th>
                    <th>Topik</th>
                    <th>Pembuat Surat</th>
                    <th style={{ textAlign: 'center' }}>Status / Arsip</th>
                    {isAdmin && <th style={{ textAlign: 'center', width: '135px' }}>Aksi</th>}
                  </tr>
                ) : activeTab === 'masuk' ? (
                  <tr>
                    <th>Tanggal Masuk</th>
                    <th>Nama Surat</th>
                    <th>Pengirim / Asal Surat</th>
                    <th style={{ textAlign: 'center' }}>Status / Arsip</th>
                    {isAdmin && <th style={{ textAlign: 'center', width: '135px' }}>Aksi</th>}
                  </tr>
                ) : activeTab === 'topik' ? (
                  <tr>
                    <th style={{ width: '60px', textAlign: 'center' }}>No</th>
                    <th style={{ width: '130px', textAlign: 'center' }}>Kode Surat</th>
                    <th>Nama Topik Surat</th>
                    <th>Contoh Format Nomor</th>
                    <th style={{ width: '120px', textAlign: 'center' }}>Dipakai</th>
                    {isAdmin && <th style={{ textAlign: 'center', width: '145px' }}>Aksi</th>}
                  </tr>
                ) : (
                  <tr>
                    <th>Nama Guru</th>
                    <th style={{ textAlign: 'center' }}>Total Penugasan</th>
                    <th>Daftar Surat Tugas</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {activeTab === 'keluar' || activeTab === 'tagihan' ? (
                  (activeTab === 'keluar' ? currentKeluar : currentTagihan).length > 0 ? (
                    (activeTab === 'keluar' ? currentKeluar : currentTagihan).map(surat => (
                      <tr key={surat.id}>
                        <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{surat.no}</td>
                        <td>{surat.tanggal}</td>
                        <td><span style={{ fontWeight: 600, color: 'var(--primary)', background: '#f1f5f9', padding: '4px 8px', borderRadius: '4px', fontSize: '0.85rem' }}>{surat.noSurat || '-'}</span></td>
                        <td>{surat.namaSurat}</td>
                        <td style={{ maxWidth: '250px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={surat.yangDitugaskan || '-'}>{surat.yangDitugaskan || '-'}</td>
                        <td><span className={styles.badge} style={{ background: '#e0e7ff', color: '#4338ca' }}>{surat.topik || '-'}</span></td>
                        <td>{surat.pj}</td>
                        <td style={{ textAlign: 'center' }}>
                          {surat.fileScan ? (
                            <a href={surat.fileScan} target="_blank" rel="noopener noreferrer" className="btn" style={{ background: '#dcfce7', color: '#16a34a', padding: '6px 12px', fontSize: '0.8rem' }}>
                              <i className="fas fa-file-pdf"></i> Buka Surat
                            </a>
                          ) : (
                            <button onClick={() => handleUploadClick(surat.id, surat.rowNumber, 'keluar')} className="btn" style={{ background: '#fee2e2', color: '#ef4444', padding: '6px 12px', fontSize: '0.8rem' }}>
                              <i className="fas fa-exclamation-circle"></i> Upload Arsip
                            </button>
                          )}
                        </td>
                        {isAdmin && (
                        <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', gap: '6px', justifyContent: 'center', alignItems: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(surat, 'keluar')}
                              className="btn"
                              style={{
                                background: '#fef3c7',
                                color: '#b45309',
                                border: '1px solid #fde68a',
                                padding: '5px 10px',
                                fontSize: '0.78rem',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                fontWeight: 600
                              }}
                              title="Edit Surat Keluar"
                            >
                              <i className="fas fa-edit"></i> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSurat(surat.id, surat.namaSurat, 'keluar')}
                              className="btn"
                              style={{
                                background: '#fee2e2',
                                color: '#dc2626',
                                border: '1px solid #fecaca',
                                padding: '5px 10px',
                                fontSize: '0.78rem',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                fontWeight: 600
                              }}
                              title="Hapus Surat Keluar"
                            >
                              <i className="fas fa-trash-alt"></i> Hapus
                            </button>
                          </div>
                        </td>
                      )}
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={isAdmin ? 9 : 8} style={{ textAlign: 'center', padding: '40px' }}>
                        <i className="fas fa-check-circle" style={{ fontSize: '3rem', color: '#10b981', marginBottom: '16px', display: 'block' }}></i>
                        {activeTab === 'tagihan' ? 'Mantap! Semua surat sudah diarsipkan.' : 'Tidak ada surat keluar yang ditemukan.'}
                      </td>
                    </tr>
                  )
                ) : activeTab === 'masuk' ? (
                  currentMasuk.length > 0 ? (
                    currentMasuk.map(surat => (
                      <tr key={surat.id}>
                        <td>{surat.tanggal}</td>
                        <td style={{ fontWeight: 600 }}>{surat.namaSurat}</td>
                        <td><span style={{ fontWeight: 600, color: 'var(--primary)', background: '#f1f5f9', padding: '4px 8px', borderRadius: '4px', fontSize: '0.85rem' }}>{surat.pengirim || '-'}</span></td>

                        <td style={{ textAlign: 'center' }}>
                          {surat.fileScan ? (
                            <a href={surat.fileScan} target="_blank" rel="noopener noreferrer" className="btn" style={{ background: '#dcfce7', color: '#16a34a', padding: '6px 12px', fontSize: '0.8rem' }}>
                              <i className="fas fa-file-pdf"></i> Buka Surat
                            </a>
                          ) : (
                            <button onClick={() => handleUploadClick(surat.id, surat.rowNumber, 'masuk')} className="btn" style={{ background: '#fee2e2', color: '#ef4444', padding: '6px 12px', fontSize: '0.8rem' }}>
                              <i className="fas fa-exclamation-circle"></i> Upload Arsip
                            </button>
                          )}
                        </td>
                        {isAdmin && (
                        <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', gap: '6px', justifyContent: 'center', alignItems: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(surat, 'masuk')}
                              className="btn"
                              style={{
                                background: '#fef3c7',
                                color: '#b45309',
                                border: '1px solid #fde68a',
                                padding: '5px 10px',
                                fontSize: '0.78rem',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                fontWeight: 600
                              }}
                              title="Edit Surat Masuk"
                            >
                              <i className="fas fa-edit"></i> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSurat(surat.id, surat.namaSurat, 'masuk')}
                              className="btn"
                              style={{
                                background: '#fee2e2',
                                color: '#dc2626',
                                border: '1px solid #fecaca',
                                padding: '5px 10px',
                                fontSize: '0.78rem',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                fontWeight: 600
                              }}
                              title="Hapus Surat Masuk"
                            >
                              <i className="fas fa-trash-alt"></i> Hapus
                            </button>
                          </div>
                        </td>
                      )}
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={isAdmin ? 5 : 4} style={{ textAlign: 'center', padding: '40px' }}>
                        <i className="fas fa-inbox" style={{ fontSize: '3rem', color: '#cbd5e1', marginBottom: '16px', display: 'block' }}></i>
                        Tidak ada surat masuk yang ditemukan.
                      </td>
                    </tr>
                  )
                ) : activeTab === 'topik' ? (
                  currentTopik.length > 0 ? (
                    currentTopik.map((item, idx) => {
                      const usedCount = topikUsageMap[item.topik.toLowerCase()] || 0;
                      return (
                        <tr key={item.id}>
                          <td style={{ textAlign: 'center', fontWeight: 600, color: '#64748b' }}>
                            {startIndex + idx + 1}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <span style={{
                              display: 'inline-block',
                              background: '#e0f2fe',
                              color: '#0369a1',
                              border: '1px solid #bae6fd',
                              padding: '4px 12px',
                              borderRadius: '8px',
                              fontWeight: 800,
                              fontFamily: 'monospace',
                              fontSize: '0.88rem'
                            }}>
                              {item.kode}
                            </span>
                          </td>
                          <td style={{ fontWeight: 700, color: '#0f172a' }}>{item.topik}</td>
                          <td>
                            <code style={{
                              background: '#f8fafc',
                              border: '1px solid #e2e8f0',
                              padding: '4px 9px',
                              borderRadius: '6px',
                              fontSize: '0.8rem',
                              color: '#475569'
                            }}>
                              001/YPA/MTs-01.{item.kode}/XII/{new Date().getFullYear()}
                            </code>
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <span style={{
                              display: 'inline-block',
                              padding: '3px 10px',
                              borderRadius: '999px',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              background: usedCount > 0 ? '#ecfdf5' : '#f1f5f9',
                              color: usedCount > 0 ? '#047857' : '#64748b'
                            }}>
                              {usedCount} surat
                            </span>
                          </td>
                          {isAdmin && (
                            <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'flex', gap: '6px', justifyContent: 'center', alignItems: 'center' }}>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditTopik(item)}
                                  className="btn"
                                  style={{
                                    background: '#fef3c7',
                                    color: '#b45309',
                                    border: '1px solid #fde68a',
                                    padding: '5px 10px',
                                    fontSize: '0.78rem',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    fontWeight: 600
                                  }}
                                  title="Edit Topik & Kode Surat"
                                >
                                  <i className="fas fa-edit"></i> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTopik(item)}
                                  className="btn"
                                  style={{
                                    background: '#fee2e2',
                                    color: '#dc2626',
                                    border: '1px solid #fecaca',
                                    padding: '5px 10px',
                                    fontSize: '0.78rem',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    fontWeight: 600
                                  }}
                                  title="Hapus Topik Surat"
                                >
                                  <i className="fas fa-trash-alt"></i> Hapus
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={isAdmin ? 6 : 5} style={{ textAlign: 'center', padding: '40px' }}>
                        <i className="fas fa-tags" style={{ fontSize: '3rem', color: '#cbd5e1', marginBottom: '16px', display: 'block' }}></i>
                        Tidak ada topik surat yang cocok.
                      </td>
                    </tr>
                  )
                ) : (
                  currentTugas.length > 0 ? (
                    currentTugas.map((tugas, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 'bold', fontSize: '1.05rem', color: '#1e293b' }}>{tugas.nama}</td>
                        <td style={{ textAlign: 'center' }}>
                          <span style={{ display: 'inline-block', background: 'var(--primary)', color: 'white', padding: '4px 12px', borderRadius: '20px', fontWeight: 'bold' }}>
                            {tugas.total}
                          </span>
                        </td>
                        <td>
                          <ul style={{ margin: 0, paddingLeft: '20px', color: '#475569', fontSize: '0.9rem' }}>
                            {tugas.surat.map(s => (
                              <li key={s.id} style={{ marginBottom: '4px' }}>
                                <strong>{s.noSurat || 'Belum ada nomor'}</strong> - {s.namaSurat} ({s.tanggal})
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={3} style={{ textAlign: 'center', padding: '40px' }}>
                        <i className="fas fa-users" style={{ fontSize: '3rem', color: '#cbd5e1', marginBottom: '16px', display: 'block' }}></i>
                        Belum ada data penugasan guru.
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
          
          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', borderBottomLeftRadius: '16px', borderBottomRightRadius: '16px' }}>
              <div style={{ fontSize: '0.85rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '12px' }}>
                <select 
                  value={itemsPerPage}
                  onChange={(e) => {
                    setItemsPerPage(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  style={{ padding: '4px 8px', borderRadius: '4px', border: '1px solid #cbd5e1', outline: 'none', background: 'white', color: '#475569', cursor: 'pointer' }}
                >
                  <option value={10}>10 Baris</option>
                  <option value={25}>25 Baris</option>
                  <option value={50}>50 Baris</option>
                </select>
                <span>
                  Menampilkan {startIndex + 1} - {Math.min(startIndex + itemsPerPage, activeDataLength)} dari {activeDataLength} data
                </span>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button 
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))} 
                  disabled={currentPage === 1}
                  style={{ padding: '6px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', background: currentPage === 1 ? '#f1f5f9' : 'white', cursor: currentPage === 1 ? 'not-allowed' : 'pointer', color: '#475569' }}
                >
                  Sebelumnya
                </button>
                <button 
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} 
                  disabled={currentPage === totalPages}
                  style={{ padding: '6px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', background: currentPage === totalPages ? '#f1f5f9' : 'white', cursor: currentPage === totalPages ? 'not-allowed' : 'pointer', color: '#475569' }}
                >
                  Selanjutnya
                </button>
              </div>
            </div>
          )}
          </>
          )}
        </>
        )}

        {/* Print Template - Hidden on screen, shown on print */}
        {activeTab === 'generate' && ((generateJenis === 'Surat Keterangan Aktif Siswa' && generateSiswa) || (generateJenis === 'Surat Keterangan Pindah / Mutasi' && generateSiswa) || (generateJenis === 'Surat Kesediaan Menerima Mutasi Siswa' && Boolean(masukNama)) || (generateJenis === 'Surat Permohonan Izin' && generateSiswaList.length > 0) || (generateJenis === 'Surat Tugas' && generateGuruTugas.length > 0) || (generateJenis === 'Surat Undangan GTK' && generateNomor)) && (
          <div className={`${styles.printOnly} print-area`}>
            <div className={styles.kopSurat}>
              <img src="/kop_surat_mts.png" alt="Kop Surat MTs Almaarif 01" />
            </div>

            {generateJenis === 'Surat Keterangan Aktif Siswa' ? (
              <>
                <div className={styles.suratJudul}>
                  <h3 style={{ textDecoration: 'underline', margin: '0 0 5px 0', fontSize: '14pt' }}>SURAT KETERANGAN</h3>
                  <p style={{ margin: 0 }}>{generateNomor || '.../YPA/MTs-01.A.1/VI/2026'}</p>
                </div>

                <div className={styles.suratIsi}>
                  <p>Yang bertanda tangan di bawah ini:</p>
                  
                  <table className={styles.suratTable}>
                    <tbody>
                      <tr><td style={{ width: '150px' }}>Nama</td><td style={{ width: '20px' }}>:</td><td><strong>DWI RETNO PALUPI, M.Pd.</strong></td></tr>
                      <tr><td>NIP</td><td>:</td><td>19770424 2005012003</td></tr>
                      <tr><td>Jabatan</td><td>:</td><td>Kepala Madrasah Tsanawiyah Almaarif 01 Singosari</td></tr>
                      <tr><td>Sekolah</td><td>:</td><td>MTs. Almaarif 01 Singosari</td></tr>
                      <tr><td>Alamat</td><td>:</td><td>Jl. Masjid No. 33 Singosari Malang</td></tr>
                    </tbody>
                  </table>

                  <p style={{ marginTop: '20px' }}>Menerangkan dengan sebenarnya:</p>

                  <table className={styles.suratTable}>
                    <tbody>
                      <tr><td style={{ width: '150px' }}>Nama</td><td style={{ width: '20px' }}>:</td><td><strong>{generateSiswa.nama}</strong></td></tr>
                      <tr><td>NIS</td><td>:</td><td>{generateSiswa.nis || '-'}</td></tr>
                      <tr><td>Kelas</td><td>:</td><td>{generateSiswa.rombel}</td></tr>
                      <tr><td>NISN</td><td>:</td><td><strong>{generateSiswa.nisn || '-'}</strong></td></tr>
                      <tr><td>TTL</td><td>:</td><td>{generateSiswa.tempatLahir}, {generateSiswa.tanggalLahir}</td></tr>
                      <tr><td>Nama Ayah</td><td>:</td><td>{generateSiswa.namaAyah}</td></tr>
                      <tr><td style={{ verticalAlign: 'top' }}>Alamat</td><td style={{ verticalAlign: 'top' }}>:</td><td>{generateSiswa.alamat}</td></tr>
                    </tbody>
                  </table>

                  <p style={{ marginTop: '20px', lineHeight: '1.5' }}>
                    Bahwa anak tersebut di atas adalah benar-benar Siswa Aktif MTs Almaarif 01 Singosari Malang pada Tahun Ajaran {generateSiswa.tahunAjaran}.
                  </p>

                  <p style={{ marginTop: '20px', lineHeight: '1.5' }}>
                    Demikian surat keterangan ini dibuat dengan sebenar-benarnya.<br/>
                    Atas perhatian Bapak/Ibu disampaikan terima kasih.
                  </p>
                </div>
              </>
            ) : generateJenis === 'Surat Keterangan Pindah / Mutasi' ? (
              <div style={{ fontFamily: "'Times New Roman', Times, serif", fontSize: '12pt', color: 'black', lineHeight: '1.45' }}>
                <div style={{ textAlign: 'center', marginTop: '10px', marginBottom: '22px' }}>
                  <div style={{ fontSize: '12pt', fontWeight: 'bold', textDecoration: 'underline', margin: '0 0 4px 0', letterSpacing: '0.3px' }}>
                    SURAT KETERANGAN PINDAH / MUTASI
                  </div>
                  <div style={{ fontSize: '12pt', margin: 0 }}>
                    Nomor: {generateNomor || '.../YPA/MTs-01.A.3/X/2026'}
                  </div>
                </div>

                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12pt', fontFamily: "'Times New Roman', Times, serif", lineHeight: '1.45' }}>
                  <tbody>
                    <tr>
                      <td style={{ width: '245px', padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>Nama</td>
                      <td style={{ width: '16px', padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt', fontWeight: 'bold' }}>{(generateSiswa.nama || '-').toUpperCase()}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>Tempat, Tanggal Lahir</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>
                        {([generateSiswa.tempatLahir, generateSiswa.tanggalLahir].filter(Boolean).join(', ') || '-').toUpperCase()}
                      </td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>Nomor Induk / NISN</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>{generateSiswa.nis || '-'} / {generateSiswa.nisn || '-'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>Kelas</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>{mutasiKelas || formatKelasMutasi(generateSiswa.rombel) || '-'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>Jenis Kelamin</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>{formatJenisKelaminMutasi(generateSiswa.jenisKelamin)}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>Nama Orang Tua</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>{mutasiNamaOrtu || '-'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>Pekerjaan Orang Tua / Wali</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>{mutasiPekerjaanOrtu || '-'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>Alamat Orang Tua</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt', whiteSpace: 'pre-line' }}>{mutasiAlamatOrtu || '-'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>Mulai Masuk Sekolah Tanggal</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>{mutasiTanggalMasuk || '-'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>Tanggal Pindah / Keluar</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>{mutasiTanggalKeluar || generateTanggal || '-'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>Pindah ke</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>{mutasiPindahKe || '-'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>Pindah / Keluar karena</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>{mutasiAlasan || 'Permintaan Orang Tua'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>Catatan</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '4px 0', verticalAlign: 'top', fontSize: '12pt' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12pt', fontFamily: "'Times New Roman', Times, serif" }}>
                          <tbody>
                            <tr>
                              <td style={{ width: '24px', padding: '0 0 3px 0', verticalAlign: 'top', fontSize: '12pt' }}>a.</td>
                              <td style={{ padding: '0 0 3px 0', verticalAlign: 'top', fontSize: '12pt' }}>Lampiran surat keterangan ini terdiri dari buku rapor.</td>
                            </tr>
                            <tr>
                              <td style={{ width: '24px', padding: 0, verticalAlign: 'top', fontSize: '12pt' }}>b.</td>
                              <td style={{ padding: 0, verticalAlign: 'top', fontSize: '12pt' }}>Setelah keluar, yang bersangkutan tidak dapat diterima di Madrasah ini.</td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div style={{
                  marginTop: '34px',
                  marginLeft: 'auto',
                  width: '260px',
                  textAlign: 'left',
                  fontSize: '12pt',
                  fontFamily: "'Times New Roman', Times, serif",
                  breakInside: 'avoid',
                  pageBreakInside: 'avoid'
                }}>
                  <p style={{ margin: '0 0 4px 0', fontSize: '12pt' }}>Singosari, {generateTanggal || mutasiTanggalKeluar}</p>
                  <p style={{ margin: '0 0 78px 0', fontSize: '12pt' }}>Kepala Madrasah</p>
                  <p style={{ margin: 0, fontSize: '12pt', fontWeight: 'bold', textDecoration: 'underline' }}>Dwi Retno Palupi, M.Pd.</p>
                </div>
              </div>
            ) : generateJenis === 'Surat Kesediaan Menerima Mutasi Siswa' ? (
              <div style={{ fontFamily: "'Times New Roman', Times, serif", fontSize: '12pt', color: 'black', lineHeight: '1.45' }}>
                <div style={{ textAlign: 'center', marginTop: '8px', marginBottom: '18px' }}>
                  <div style={{ fontSize: '12pt', fontWeight: 'bold', textDecoration: 'underline', margin: '0 0 3px 0', letterSpacing: '0.3px' }}>
                    SURAT KESEDIAAN MENERIMA MUTASI SISWA
                  </div>
                  <div style={{ fontSize: '12pt', margin: 0 }}>
                    Nomor: {generateNomor || '.../YPA/MTs.S.2/XI/2026'}
                  </div>
                </div>

                <div style={{ marginBottom: '14px', fontSize: '12pt', lineHeight: '1.4' }}>
                  <div>Yth. Kepala {masukAsalSekolah || '-'}</div>
                  <div>di Tempat</div>
                </div>

                <p style={{ margin: '0 0 10px 0', fontSize: '12pt', fontStyle: 'italic' }}>
                  Assalamu&apos;alaikum Wr. Wb.
                </p>

                <p style={{ margin: '0 0 10px 0', fontSize: '12pt', textAlign: 'justify', lineHeight: '1.45' }}>
                  Yang bertanda tangan di bawah ini, Kepala Madrasah Tsanawiyah Almaarif 01 Singosari, menerangkan bahwa berdasarkan permohonan mutasi dari orang tua/wali peserta didik:
                </p>

                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12pt', fontFamily: "'Times New Roman', Times, serif", lineHeight: '1.45', marginBottom: '12px' }}>
                  <tbody>
                    <tr>
                      <td style={{ width: '210px', padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>Nama</td>
                      <td style={{ width: '16px', padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt', fontWeight: 'bold' }}>{(masukNama || '-').toUpperCase()}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>Jenis Kelamin</td>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>{masukJk || '-'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>NISN</td>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>{masukNisn || '-'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>Tempat, Tanggal Lahir</td>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>{(masukTtl || '-').toUpperCase()}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>Alamat</td>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt', whiteSpace: 'pre-line' }}>{masukAlamat || '-'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>Kelas</td>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>{masukKelas || '-'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>Asal Sekolah</td>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>:</td>
                      <td style={{ padding: '3px 0', verticalAlign: 'top', fontSize: '12pt' }}>{masukAsalSekolah || '-'}</td>
                    </tr>
                  </tbody>
                </table>

                <p style={{ margin: '0 0 8px 0', fontSize: '12pt', textAlign: 'justify', lineHeight: '1.45' }}>
                  Dengan ini menyatakan bahwa peserta didik tersebut di atas pada prinsipnya bersedia kami terima di MTs Almaarif 01 Singosari, apabila memenuhi persyaratan sebagai berikut:
                </p>

                <ol style={{ margin: '0 0 12px 0', paddingLeft: '24px', fontSize: '12pt', lineHeight: '1.45' }}>
                  <li>Surat Keterangan Pindah/Mutasi dari Madrasah/Sekolah Asal;</li>
                  <li>Surat Keterangan Mutasi dari EMIS/Dapodik;</li>
                  <li>Buku Rapor (asli dan lengkap);</li>
                  <li>Fotokopi Ijazah SD/MI (1 lembar);</li>
                  <li>Fotokopi Kartu Keluarga (1 lembar).</li>
                </ol>

                <p style={{ margin: '0 0 10px 0', fontSize: '12pt', textAlign: 'justify', lineHeight: '1.45' }}>
                  Demikian surat keterangan ini kami sampaikan untuk dapat dipergunakan sebagaimana mestinya. Atas perhatian dan kerja sama Bapak/Ibu, kami sampaikan terima kasih.
                </p>

                <p style={{ margin: '0 0 18px 0', fontSize: '12pt', fontStyle: 'italic' }}>
                  Wassalamu&apos;alaikum Wr. Wb.
                </p>

                <div style={{
                  marginTop: '14px',
                  marginLeft: 'auto',
                  width: '260px',
                  textAlign: 'left',
                  fontSize: '12pt',
                  fontFamily: "'Times New Roman', Times, serif",
                  breakInside: 'avoid',
                  pageBreakInside: 'avoid'
                }}>
                  <p style={{ margin: '0 0 4px 0', fontSize: '12pt' }}>Singosari, {generateTanggal}</p>
                  <p style={{ margin: '0 0 72px 0', fontSize: '12pt' }}>Kepala Madrasah</p>
                  <p style={{ margin: 0, fontSize: '12pt', fontWeight: 'bold', textDecoration: 'underline' }}>Dwi Retno Palupi, M.Pd.</p>
                </div>
              </div>
            ) : generateJenis === 'Surat Permohonan Izin' ? (
              <>
                <div style={{ fontSize: '12pt', marginTop: '6px', lineHeight: '1.3' }}>
                  <table style={{ border: 'none', borderCollapse: 'collapse', width: '100%', marginBottom: '10px' }}>
                    <tbody>
                      <tr><td style={{ width: '70px', padding: 0 }}>Nomor</td><td style={{ width: '15px', padding: 0 }}>:</td><td style={{ padding: 0 }}>{generateNomor}</td></tr>
                      <tr><td style={{ padding: 0 }}>Lamp</td><td style={{ padding: 0 }}>:</td><td style={{ padding: 0 }}>-</td></tr>
                      <tr><td style={{ padding: 0 }}>Perihal</td><td style={{ padding: 0 }}>:</td><td style={{ padding: 0 }}><strong>Permohonan Izin</strong></td></tr>
                    </tbody>
                  </table>

                  <p style={{ margin: '0 0 3px 0' }}>Kepada Yth. Bapak/Ibu:</p>
                  <div style={{ fontWeight: 'bold', marginBottom: '10px', lineHeight: '1.25' }}>
                    {generateTujuan.split('\n').map((baris, i) => (
                      <div key={i}>{baris}</div>
                    ))}
                  </div>
                  
                  <p style={{ margin: '0 0 10px 0' }}>di tempat</p>
                  
                  <p style={{ fontStyle: 'italic', margin: '0 0 10px 0' }}>Assalamu'alaikum Wr. Wb.</p>
                  
                  <p style={{ margin: '0 0 10px 0', textAlign: 'justify', lineHeight: '1.3' }}>
                    Salam silaturrahim teriring doa semoga rahmat, hidayah serta inayah Allah selalu menyertai kita dalam beraktifitas sehari-hari, amin.
                  </p>
                  
                  <p style={{ margin: '0 0 8px 0', textAlign: 'justify', lineHeight: '1.3' }}>
                    Kami sampaikan sehubungan dengan adanya kegiatan {generateKonteks || 'MATAMUDA Tahun Ajaran 2026/2027'}, kami memohon izin agar nama-nama berikut:
                  </p>

                  <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '8px', border: 'none' }}>
                    <tbody>
                      {generateSiswaList.map((siswa, i) => (
                        <tr key={i}>
                          <td style={{ width: '30px', verticalAlign: 'top', padding: '1px 0' }}>{i + 1}.</td>
                          <td style={{ verticalAlign: 'top', padding: '1px 0' }}>{siswa.nama}</td>
                          <td style={{ width: '60px', verticalAlign: 'top', padding: '1px 0', textAlign: 'center' }}>{siswa.id === 'terlampir' ? '' : siswa.rombel}</td>
                          <td style={{ verticalAlign: 'top', padding: '1px 0' }}>{siswa.id === 'terlampir' ? '' : (siswa.domisili ? `(${siswa.domisili})` : '')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <p style={{ margin: '0 0 8px 0', textAlign: 'justify', lineHeight: '1.3' }}>
                    diberikan izin untuk mengikuti {generateKegiatan} dengan jadwal sebagai berikut:
                  </p>

                  <table style={{ border: 'none', borderCollapse: 'collapse', width: '100%', marginBottom: '10px', marginLeft: '20px' }}>
                    <tbody>
                      <tr><td style={{ width: '100px', padding: '2px 0' }}>Hari, Tanggal</td><td style={{ width: '15px', padding: '2px 0' }}>:</td><td style={{ padding: '2px 0' }}>{generateHariTanggal}</td></tr>
                      <tr><td style={{ padding: '2px 0' }}>Waktu</td><td style={{ padding: '2px 0' }}>:</td><td style={{ padding: '2px 0' }}>{generateWaktu}</td></tr>
                      <tr><td style={{ padding: '2px 0' }}>Tempat</td><td style={{ padding: '2px 0' }}>:</td><td style={{ padding: '2px 0' }}>{generateTempat}</td></tr>
                    </tbody>
                  </table>

                  <p style={{ margin: '0 0 10px 0', textAlign: 'justify', lineHeight: '1.3' }}>
                    Demikian permohonan ini kami sampaikan. Besar harapan kami agar murid tersebut dapat diberikan izin untuk mengikuti kegiatan dimaksud. Atas perhatian, kebijaksanaan, dan kerja sama Bapak/Ibu Pengasuh, kami ucapkan terima kasih.
                  </p>

                  <p style={{ fontStyle: 'italic', margin: '0 0 10px 0' }}>Wassalamu'alaikum Wr. Wb.</p>
                </div>
              </>
            ) : generateJenis === 'Surat Undangan GTK' ? (
              <div style={{ fontFamily: 'Arial, sans-serif', fontSize: '12pt', color: 'black', lineHeight: '1.35' }}>
                <table style={{ border: 'none', borderCollapse: 'collapse', width: '100%', marginBottom: '14px', fontSize: '12pt', fontFamily: 'Arial, sans-serif' }}>
                  <tbody>
                    <tr><td style={{ width: '90px', padding: 0 }}>Nomor</td><td style={{ width: '15px', padding: 0 }}>:</td><td style={{ padding: 0 }}>{generateNomor}</td></tr>
                    <tr><td style={{ padding: 0 }}>Lampiran</td><td style={{ padding: 0 }}>:</td><td style={{ padding: 0 }}>-</td></tr>
                    <tr><td style={{ padding: 0 }}>Perihal</td><td style={{ padding: 0 }}>:</td><td style={{ padding: 0 }}>Undangan</td></tr>
                  </tbody>
                </table>

                <div style={{ marginBottom: '14px', lineHeight: '1.3' }}>
                  <div>Kepada Yth :</div>
                  <div style={{ fontWeight: 'bold' }}>Bapak/Ibu Guru &amp; Staf</div>
                  <div style={{ fontWeight: 'bold' }}>MTs Almaarif 01 Singosari</div>
                  <div>di</div>
                  <div style={{ paddingLeft: '40px' }}>Tempat</div>
                </div>

                <p style={{ margin: '0 0 10px 0' }}>Assalamualaikum Wr. Wb.</p>

                <p style={{ margin: '0 0 10px 0', textAlign: 'justify', lineHeight: '1.35' }}>
                  Salam silaturrahim teriring do'a, semoga rahmat hidayah serta inayah Allah SWT selalu menyertai kita dalam beraktifitas sehari-hari, amin.
                </p>

                <p style={{ margin: '0 0 10px 0', textAlign: 'justify', lineHeight: '1.35' }}>
                  Dengan hormat kami memohon kehadiran Bapak/Ibu Guru &amp; Staf untuk hadir pada:
                </p>

                <table style={{ border: 'none', borderCollapse: 'collapse', width: '100%', marginBottom: '14px', marginLeft: '40px', fontSize: '12pt', fontFamily: 'Arial, sans-serif' }}>
                  <tbody>
                    <tr><td style={{ width: '110px', padding: '2px 0' }}>Hari</td><td style={{ width: '15px', padding: '2px 0' }}>:</td><td style={{ padding: '2px 0' }}>{generateHari}</td></tr>
                    <tr><td style={{ padding: '2px 0' }}>Tanggal</td><td style={{ padding: '2px 0' }}>:</td><td style={{ padding: '2px 0' }}>{generateTanggalPelaksanaan}</td></tr>
                    <tr><td style={{ padding: '2px 0' }}>Pukul</td><td style={{ padding: '2px 0' }}>:</td><td style={{ padding: '2px 0' }}>{generateWaktu}</td></tr>
                    <tr><td style={{ padding: '2px 0' }}>Tempat</td><td style={{ padding: '2px 0' }}>:</td><td style={{ padding: '2px 0' }}>{generateTempat}</td></tr>
                    <tr>
                      <td style={{ padding: '2px 0', verticalAlign: 'top' }}>Acara</td>
                      <td style={{ padding: '2px 0', verticalAlign: 'top' }}>:</td>
                      <td style={{ padding: '2px 0', verticalAlign: 'top', whiteSpace: 'pre-line' }}>{generateAcara}</td>
                    </tr>
                  </tbody>
                </table>

                <p style={{ margin: '0 0 10px 0', textAlign: 'justify', lineHeight: '1.3' }}>
                  Demikian undangan ini disampaikan, atas perhatian dan kehadiran bapak/ibu Guru &amp; Staf kami sampaikan terima kasih.
                </p>

                <p style={{ margin: '0 0 15px 0' }}>Wassalamu'alaikum Wr. Wb.</p>

                <div style={{ fontFamily: 'Arial, sans-serif', fontSize: '12pt', marginTop: '10px', marginLeft: 'auto', width: '300px', textAlign: 'left' }}>
                  <p style={{ margin: '0 0 5px 0' }}>Singosari, {generateTanggal}</p>
                  <p style={{ margin: '0 0 65px 0' }}>Kepala Madrasah</p>
                  <p style={{ margin: 0, fontWeight: 'bold', textDecoration: 'underline' }}>Dwi Retno Palupi, M.Pd.</p>
                </div>
              </div>
            ) : (() => {
              const formatNamaResmi = (raw: string) => {
                const s = String(raw || '').trim();
                if (!s) return '-';
                // Jika sudah campuran huruf besar-kecil (misal "Abu Na'im Rohman, S.S., M.Pd."), pertahankan aslinya
                const hasUpper = /[A-Z]/.test(s);
                const hasLower = /[a-z]/.test(s);
                if (hasUpper && hasLower) return s;

                const gelarMap: Record<string, string> = {
                  's.pd': 'S.Pd', 's.pd.i': 'S.Pd.I', 'm.pd': 'M.Pd', 'm.pd.i': 'M.Pd.I',
                  's.ag': 'S.Ag', 'm.ag': 'M.Ag', 's.s': 'S.S', 's.si': 'S.Si', 'm.si': 'M.Si',
                  's.e': 'S.E', 's.h': 'S.H', 's.kom': 'S.Kom', 's.psi': 'S.Psi', 's.sos': 'S.Sos',
                  's.hum': 'S.Hum', 's.hi': 'S.HI', 's.th.i': 'S.Th.I', 'm.m': 'M.M', 'dr': 'Dr',
                  'drs': 'Drs', 'dra': 'Dra', 'h': 'H', 'hj': 'Hj'
                };
                return s
                  .split(/(\s+|,\s*)/)
                  .map((token) => {
                    if (!token || /^[\s,]+$/.test(token)) return token;
                    const bare = token.replace(/\.$/, '').toLowerCase();
                    const hasDot = token.endsWith('.');
                    if (gelarMap[bare]) return gelarMap[bare] + (hasDot ? '.' : '');
                    // Jangan kapitalkan huruf setelah apostrof (misal Na'im bukan Na'Im)
                    return token.charAt(0).toUpperCase() + token.slice(1).toLowerCase();
                  })
                  .join('');
              };

              const isTerlampir = generateGuruTugas.some(g => g.guru.id === 'terlampir');
              const isSingleGuru = !isTerlampir && generateGuruTugas.length === 1;
              const konteksTrim = (generateKonteks || '').trim();
              const hasLeadingVerb = /^(melaksanakan|mengikuti|menjadi|menghadiri|mendampingi|mewakili|bertugas|sebagai|memenuhi)\b/i.test(konteksTrim);
              const kalimatTugas = hasLeadingVerb
                ? `Untuk ${konteksTrim}, yang akan dilaksanakan pada:`
                : `Untuk melaksanakan tugas ${konteksTrim}, yang akan dilaksanakan pada:`;

              return (
              <>
                <div style={{ textAlign: 'center', marginBottom: '20px', marginTop: '8px', fontFamily: 'Arial, sans-serif' }}>
                  <h3 style={{ textDecoration: 'underline', margin: '0 0 4px 0', fontSize: '14pt', letterSpacing: '1px' }}>SURAT TUGAS</h3>
                  <p style={{ margin: 0, fontSize: '11.5pt' }}>Nomor: {generateNomor}</p>
                </div>
                <div style={{ fontSize: '11.5pt', fontFamily: 'Arial, sans-serif', lineHeight: '1.45' }}>
                  {generateDasarSurat.trim() && (
                    <table style={{ border: 'none', borderCollapse: 'collapse', width: '100%', marginBottom: '12px', fontSize: '11.5pt', fontFamily: 'Arial, sans-serif' }}>
                      <tbody>
                        <tr>
                          <td style={{ width: '95px', padding: '2px 0', verticalAlign: 'top', fontWeight: 'bold' }}>Dasar</td>
                          <td style={{ width: '18px', padding: '2px 0', verticalAlign: 'top' }}>:</td>
                          <td style={{ padding: '2px 0', verticalAlign: 'top', textAlign: 'justify', whiteSpace: 'pre-line' }}>{generateDasarSurat.trim()}</td>
                        </tr>
                      </tbody>
                    </table>
                  )}

                  <p style={{ margin: '0 0 8px 0' }}>Yang bertanda tangan di bawah ini:</p>
                  <table style={{ border: 'none', borderCollapse: 'collapse', width: '100%', marginBottom: '14px', marginLeft: '24px', fontSize: '11.5pt', fontFamily: 'Arial, sans-serif' }}>
                    <tbody>
                      <tr>
                        <td style={{ width: '95px', padding: '2px 0' }}>Nama</td>
                        <td style={{ width: '18px', padding: '2px 0' }}>:</td>
                        <td style={{ padding: '2px 0', fontWeight: 'bold' }}>Dwi Retno Palupi, M.Pd.</td>
                      </tr>
                      <tr>
                        <td style={{ padding: '2px 0' }}>NIP</td>
                        <td style={{ padding: '2px 0' }}>:</td>
                        <td style={{ padding: '2px 0' }}>19770424 2005012003</td>
                      </tr>
                      <tr>
                        <td style={{ padding: '2px 0', verticalAlign: 'top' }}>Jabatan</td>
                        <td style={{ padding: '2px 0', verticalAlign: 'top' }}>:</td>
                        <td style={{ padding: '2px 0' }}>Kepala Madrasah Tsanawiyah Almaarif 01 Singosari</td>
                      </tr>
                    </tbody>
                  </table>

                  <p style={{ margin: '0 0 8px 0' }}>Memberi tugas kepada:</p>
                  
                  {isTerlampir ? (
                    <div style={{ padding: '0 24px', fontWeight: 'bold', fontStyle: 'italic', margin: '12px 0 16px 0' }}>
                      Nama-nama terlampir
                    </div>
                  ) : isSingleGuru ? (
                    <table style={{ border: 'none', borderCollapse: 'collapse', width: '100%', marginBottom: '14px', marginLeft: '24px', fontSize: '11.5pt', fontFamily: 'Arial, sans-serif' }}>
                      <tbody>
                        <tr>
                          <td style={{ width: '95px', padding: '2px 0', verticalAlign: 'top' }}>Nama</td>
                          <td style={{ width: '18px', padding: '2px 0', verticalAlign: 'top' }}>:</td>
                          <td style={{ padding: '2px 0', fontWeight: 'bold' }}>{formatNamaResmi(generateGuruTugas[0].guru?.nama)}</td>
                        </tr>
                        {generateGuruTugas[0].guru?.jabatan && (
                          <tr>
                            <td style={{ padding: '2px 0', verticalAlign: 'top' }}>Jabatan</td>
                            <td style={{ padding: '2px 0', verticalAlign: 'top' }}>:</td>
                            <td style={{ padding: '2px 0' }}>{generateGuruTugas[0].guru.jabatan}</td>
                          </tr>
                        )}
                        {generateGuruTugas[0].tugas?.trim() && (
                          <tr>
                            <td style={{ padding: '2px 0', verticalAlign: 'top' }}>Keterangan</td>
                            <td style={{ padding: '2px 0', verticalAlign: 'top' }}>:</td>
                            <td style={{ padding: '2px 0' }}>{generateGuruTugas[0].tugas.trim()}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  ) : (
                    <div style={{ padding: '0 12px', marginTop: '6px', marginBottom: '14px' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11pt', fontFamily: 'Arial, sans-serif' }}>
                        <thead>
                          <tr style={{ backgroundColor: '#f1f5f9' }}>
                            <th style={{ border: '1px solid black', padding: '6px 8px', width: '42px', textAlign: 'center' }}>NO</th>
                            <th style={{ border: '1px solid black', padding: '6px 8px', width: '50%', textAlign: 'left' }}>NAMA</th>
                            <th style={{ border: '1px solid black', padding: '6px 8px', textAlign: 'center' }}>KETERANGAN</th>
                          </tr>
                        </thead>
                        <tbody>
                          {generateGuruTugas.map((item, i) => (
                            <tr key={i}>
                              <td style={{ border: '1px solid black', padding: '6px 8px', textAlign: 'center' }}>{i + 1}</td>
                              <td style={{ border: '1px solid black', padding: '6px 8px' }}>
                                {formatNamaResmi(item.guru?.nama)}
                              </td>
                              <td style={{ border: '1px solid black', padding: '6px 8px', textAlign: 'center' }}>
                                {(item.tugas || '').trim() || item.guru?.jabatan || '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <p style={{ margin: '0 0 8px 0', textAlign: 'justify' }}>
                    {kalimatTugas}
                  </p>

                  <table style={{ border: 'none', borderCollapse: 'collapse', width: '100%', marginBottom: '14px', marginLeft: '24px', fontSize: '11.5pt', fontFamily: 'Arial, sans-serif' }}>
                    <tbody>
                      <tr>
                        <td style={{ width: '120px', padding: '2px 0', verticalAlign: 'top' }}>Hari / Tanggal</td>
                        <td style={{ width: '18px', padding: '2px 0', verticalAlign: 'top' }}>:</td>
                        <td style={{ padding: '2px 0', verticalAlign: 'top' }}>{generateHariTanggal}</td>
                      </tr>
                      {generateWaktu.trim() && (
                        <tr>
                          <td style={{ padding: '2px 0', verticalAlign: 'top' }}>Waktu</td>
                          <td style={{ padding: '2px 0', verticalAlign: 'top' }}>:</td>
                          <td style={{ padding: '2px 0', verticalAlign: 'top' }}>{generateWaktu.trim()}</td>
                        </tr>
                      )}
                      <tr>
                        <td style={{ padding: '2px 0', verticalAlign: 'top' }}>Tempat</td>
                        <td style={{ padding: '2px 0', verticalAlign: 'top' }}>:</td>
                        <td style={{ padding: '2px 0', verticalAlign: 'top' }}>{generateTempat}</td>
                      </tr>
                    </tbody>
                  </table>

                  <p style={{ margin: '0 0 22px 0', textAlign: 'justify' }}>
                    Demikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab dan melaporkan hasilnya setelah selesai melaksanakan tugas. Atas perhatian dan kerja samanya disampaikan terima kasih.
                  </p>
                </div>
              </>
              );
            })()}

            {generateJenis !== 'Surat Undangan GTK' && generateJenis !== 'Surat Keterangan Pindah / Mutasi' && generateJenis !== 'Surat Kesediaan Menerima Mutasi Siswa' && (
              <div style={{
                marginTop: generateJenis === 'Surat Permohonan Izin' ? '10px' : '16px',
                marginLeft: 'auto',
                width: '300px',
                textAlign: 'left',
                fontSize: '11.5pt',
                fontFamily: 'Arial, sans-serif',
                position: 'relative',
                breakInside: 'avoid',
                pageBreakInside: 'avoid'
              }}>
                <p style={{ margin: '0 0 4px 0' }}>Singosari, {generateTanggal}</p>
                <p style={{ margin: generateJenis === 'Surat Permohonan Izin' ? '0 0 65px 0' : '0 0 82px 0' }}>Kepala Madrasah,</p>
                
                {(generateJenis === 'Surat Keterangan Aktif Siswa' || (generateJenis === 'Surat Tugas' && generateTugasTtdScan)) && (
                  <img 
                    src="/api/assets/ttd-kamad" 
                    style={{ 
                      position: 'absolute', 
                      top: '15px', 
                      left: '-5px', 
                      width: '160px', 
                      height: 'auto',
                      zIndex: 10,
                      pointerEvents: 'none',
                      mixBlendMode: 'multiply'
                    }} 
                    alt="Ttd Kepala Madrasah" 
                  />
                )}

                <p style={{ margin: 0, fontWeight: 'bold', textDecoration: 'underline', position: 'relative', zIndex: 11 }}>Dwi Retno Palupi, M.Pd.</p>
              </div>
            )}
            
            <div style={{ clear: 'both' }}></div>
          </div>
        )}
      </div>

      {/* ===== PREMIUM SUCCESS MODAL ===== */}
      {successNoSurat && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(6px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 99999, animation: 'fadeIn 0.3s ease'
        }} onClick={() => setSuccessNoSurat(null)}>
          <div style={{
            background: 'white', borderRadius: '20px', width: '420px', maxWidth: '92vw',
            overflow: 'hidden', boxShadow: '0 25px 60px rgba(0,0,0,0.3)',
            animation: 'slideUp 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)',
            transform: 'translateY(0)'
          }} onClick={(e) => e.stopPropagation()}>
            {/* Header Gradient */}
            <div style={{
              background: 'linear-gradient(135deg, #1e6b3a, #2d8f4e, #1e6b3a)',
              padding: '32px 24px 28px', textAlign: 'center', position: 'relative',
              overflow: 'hidden'
            }}>
              {/* Decorative circles */}
              <div style={{
                position: 'absolute', top: '-20px', right: '-20px', width: '80px', height: '80px',
                borderRadius: '50%', background: 'rgba(255,255,255,0.08)'
              }}></div>
              <div style={{
                position: 'absolute', bottom: '-15px', left: '-15px', width: '60px', height: '60px',
                borderRadius: '50%', background: 'rgba(255,255,255,0.06)'
              }}></div>
              {/* Check icon */}
              <div style={{
                width: '64px', height: '64px', borderRadius: '50%',
                background: 'rgba(255,255,255,0.2)', display: 'flex',
                alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px',
                border: '3px solid rgba(255,255,255,0.4)',
                animation: 'scaleIn 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) 0.2s both'
              }}>
                <i className="fas fa-check" style={{ fontSize: '28px', color: 'white' }}></i>
              </div>
              <h3 style={{
                margin: 0, color: 'white', fontSize: '1.25rem', fontWeight: 700,
                letterSpacing: '0.5px'
              }}>Nomor Surat Berhasil Dibuat!</h3>
              <p style={{
                margin: '6px 0 0', color: 'rgba(255,255,255,0.8)', fontSize: '0.85rem'
              }}>Nomor surat Anda telah tercatat di sistem</p>
            </div>

            {/* Body */}
            <div style={{ padding: '28px 24px' }}>
              <p style={{
                margin: '0 0 10px', fontSize: '0.8rem', color: '#64748b',
                textTransform: 'uppercase', letterSpacing: '1.5px', fontWeight: 600,
                textAlign: 'center'
              }}>Nomor Surat</p>
              <div style={{
                background: 'linear-gradient(135deg, #f0fdf4, #ecfdf5)',
                border: '2px solid #bbf7d0', borderRadius: '12px',
                padding: '16px 20px', textAlign: 'center', position: 'relative'
              }}>
                <p style={{
                  margin: 0, fontSize: '1.2rem', fontWeight: 800,
                  color: '#15803d', letterSpacing: '0.5px', fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                  wordBreak: 'break-all', lineHeight: 1.5
                }}>{successNoSurat}</p>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(successNoSurat);
                    showToast('Nomor surat berhasil disalin!', 'success');
                  }}
                  style={{
                    flex: 1, padding: '12px 16px', borderRadius: '10px',
                    border: '2px solid #d1d5db', background: 'white',
                    color: '#374151', fontWeight: 600, fontSize: '0.9rem',
                    cursor: 'pointer', display: 'flex', alignItems: 'center',
                    justifyContent: 'center', gap: '8px', transition: 'all 0.2s'
                  }}
                  onMouseOver={(e) => { e.currentTarget.style.background = '#f9fafb'; e.currentTarget.style.borderColor = '#9ca3af'; }}
                  onMouseOut={(e) => { e.currentTarget.style.background = 'white'; e.currentTarget.style.borderColor = '#d1d5db'; }}
                >
                  <i className="fas fa-copy"></i> Salin
                </button>
                <button
                  onClick={() => { setSuccessNoSurat(null); fetchData(true); }}
                  style={{
                    flex: 2, padding: '12px 16px', borderRadius: '10px',
                    border: 'none', background: 'linear-gradient(135deg, #1e6b3a, #2d8f4e)',
                    color: 'white', fontWeight: 700, fontSize: '0.9rem',
                    cursor: 'pointer', display: 'flex', alignItems: 'center',
                    justifyContent: 'center', gap: '8px', transition: 'all 0.2s',
                    boxShadow: '0 4px 14px rgba(30,107,58,0.3)'
                  }}
                  onMouseOver={(e) => { e.currentTarget.style.transform = 'translateY(-1px)'; e.currentTarget.style.boxShadow = '0 6px 20px rgba(30,107,58,0.4)'; }}
                  onMouseOut={(e) => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 4px 14px rgba(30,107,58,0.3)'; }}
                >
                  <i className="fas fa-check-circle"></i> Selesai
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes fadeIn { from { opacity: 0 } to { opacity: 1 } }
        @keyframes slideUp { from { opacity: 0; transform: translateY(40px) scale(0.95) } to { opacity: 1; transform: translateY(0) scale(1) } }
        @keyframes scaleIn { from { transform: scale(0) } to { transform: scale(1) } }
      `}</style>

    </div>
  );
}
