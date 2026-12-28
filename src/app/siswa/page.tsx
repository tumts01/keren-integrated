'use client';
import { useState, useEffect, useRef, useMemo } from 'react';
import styles from './Siswa.module.css';
import * as XLSX from 'xlsx';
import Swal from 'sweetalert2';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import InlineLoading from '@/components/InlineLoading';

interface Siswa {
  id: number;
  supabaseId?: number;
  rawMetadata?: Record<string, string>;
  nis: string;
  nisn: string;
  nism?: string;
  nik: string;
  nrp?: string;
  tempatLahir: string;
  tanggalLahir: string;
  nama: string;
  foto?: string;
  jenisKelamin: string;
  rombel: string;
  status: string;
  domisili: string;
  alamat: string;
  namaAyah: string;
  namaIbu: string;
  pekerjaanAyah: string;
  pekerjaanIbu: string;
  noHp: string;
  tahunAjaran: string;
  isLatest: boolean;
  isMutasiMasuk?: boolean;
  tanggalMutasiMasuk?: string;
  nomorSuratMutasiMasuk?: string;
  sekolahSebelumnya?: string;
}


// ===== CETAK PRESENSI MODAL =====
function PrintPresensiModal({
  allData,
  onClose,
}: {
  allData: Siswa[];
  onClose: () => void;
}) {
  const [tingkat, setTingkat] = useState<string>('7');
  const [tglMulai, setTglMulai] = useState<string>('');
  const [tglSelesai, setTglSelesai] = useState<string>('');
  const [semester, setSemester] = useState<string>('GANJIL');
  const [tahunAjaran, setTahunAjaran] = useState<string>('2026/2027');

  const handlePrint = () => {
    if (!tglMulai || !tglSelesai) {
      Swal.fire({ icon: 'warning', title: 'Perhatian', text: 'Pilih tanggal mulai dan tanggal selesai' });
      return;
    }

    const activeData = allData.filter(s =>
      ['aktif'].includes(s.status.toLowerCase().trim()) && s.isLatest && s.rombel.startsWith(tingkat)
    );

    const grouped: Record<string, Siswa[]> = {};
    activeData.forEach(s => {
      if (!grouped[s.rombel]) grouped[s.rombel] = [];
      grouped[s.rombel].push(s);
    });

    const rombels = Object.keys(grouped).sort();
    if (rombels.length === 0) {
      Swal.fire({ icon: 'warning', title: 'Data Kosong', text: 'Tidak ada data siswa aktif untuk tingkat ini' });
      return;
    }

    const dates: Date[] = [];
    let d = new Date(tglMulai);
    const end = new Date(tglSelesai);
    while (d <= end && dates.length < 6) {
      if (d.getDay() !== 0) {
        dates.push(new Date(d));
      }
      d.setDate(d.getDate() + 1);
    }

    if (dates.length === 0) {
      Swal.fire({ icon: 'error', title: 'Tidak Valid', text: 'Rentang tanggal tidak valid (atau hanya berisi hari Minggu)' });
      return;
    }

    const getCols = (day: number) => {
      if (day === 5) return 8; // Jumat
      if (day === 6) return 9; // Sabtu
      return 10;
    };

    const tglMulaiStr = new Date(tglMulai).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    const tglSelesaiStr = new Date(tglSelesai).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

    let printHtml = '';

    rombels.forEach((rombel, rIndex) => {
      const siswaList = grouped[rombel].sort((a, b) => a.nama.localeCompare(b.nama));
      
      let tableHtml = `
        <table class="main-table">
          <thead>
            <tr>
              <th rowspan="2" style="width: 25px;">No</th>
              <th rowspan="2" style="width: 200px; text-align: center;">NAMA</th>
              <th rowspan="2" style="width: 20px;">L<br/>P</th>
      `;

      dates.forEach(date => {
        const dayName = date.toLocaleDateString('id-ID', { weekday: 'long' }).toUpperCase();
        const shortDate = `${date.getDate()}/${date.getMonth() + 1}/${date.getFullYear().toString().slice(-2)}`;
        const cols = getCols(date.getDay());
        tableHtml += `<th colspan="${cols}">${dayName} (${shortDate})</th>`;
      });
      tableHtml += `</tr><tr>`;

      dates.forEach(date => {
        const cols = getCols(date.getDay());
        for (let i = 1; i <= cols; i++) {
          tableHtml += `<th style="width:12px; font-size:7pt; padding:1px;">${i}</th>`;
        }
      });
      tableHtml += `</tr></thead><tbody>`;

      const escHtml = (val: unknown) =>
        String(val ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');

      siswaList.forEach((s, i) => {
        const jk = s.jenisKelamin?.toLowerCase().startsWith('l') ? 'L' : 'P';
        tableHtml += `
          <tr>
            <td style="text-align: center; font-size: 8pt;">${i + 1}</td>
            <td style="text-align: left; padding: 2px 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 200px; font-size: 8pt;">${escHtml(s.nama)}</td>
            <td style="text-align: center; font-size: 8pt;">${jk}</td>
        `;
        dates.forEach(date => {
          const cols = getCols(date.getDay());
          for (let j = 1; j <= cols; j++) {
            tableHtml += `<td style="padding:0;"></td>`;
          }
        });
        tableHtml += `</tr>`;
      });

      tableHtml += `</tbody></table>`;

      printHtml += `
        <div class="page">
          <div class="header">
            <h3>PRESENSI KELAS ${escHtml(rombel)}</h3>
            <h3>MTS ALMAARIF 01 SINGOSARI</h3>
            <h3>TAHUN AJARAN ${escHtml(tahunAjaran)}</h3>
          </div>
          <div class="sub-header">
            <div>SEMESTER: ${escHtml(semester)}</div>
            <div>${escHtml(tglMulaiStr)} s.d. ${escHtml(tglSelesaiStr)}</div>
          </div>
          ${tableHtml}
        </div>
      `;
      if (rIndex < rombels.length - 1) {
        printHtml += `<div style="page-break-after: always;"></div>`;
      }
    });

    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(`
      <html>
      <head>
        <title>Presensi Kelas</title>
        <style>
          @page { size: 330mm 215mm landscape; margin: 10mm; }
          body { font-family: 'Arial', sans-serif; font-size: 9pt; margin: 0; padding: 0; }
          .page { width: 100%; box-sizing: border-box; }
          .header { text-align: center; margin-bottom: 10px; }
          .header h3 { margin: 0; font-size: 12pt; font-weight: bold; }
          .sub-header { display: flex; justify-content: space-between; font-weight: bold; font-size: 9pt; margin-bottom: 5px; text-transform: uppercase; }
          table.main-table { width: 100%; border-collapse: collapse; }
          table.main-table th, table.main-table td { border: 1px solid black; padding: 2px; text-align: center; height: 27px; }
          table.main-table th { font-weight: bold; }
          @media print { body { -webkit-print-color-adjust: exact; } }
        </style>
      </head>
      <body>
        ${printHtml}
      </body>
      </html>
    `);
    win.document.close();
    setTimeout(() => win.print(), 500);
  };

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalCard} style={{ maxWidth: '500px' }} onClick={e => e.stopPropagation()}>
        <div className={styles.modalHeader}>
          <h2><i className="fas fa-print"></i> Cetak Presensi Kelas</h2>
          <button className={styles.closeBtn} onClick={onClose}><i className="fas fa-times"></i></button>
        </div>
        <div className={styles.modalBody} style={{ padding: '20px', display: 'block' }}>
          
          <div style={{ marginBottom: '15px' }}>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '0.9rem' }}>Tingkat Kelas</label>
            <select value={tingkat} onChange={e => setTingkat(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
              <option value="7">Kelas 7</option>
              <option value="8">Kelas 8</option>
              <option value="9">Kelas 9</option>
            </select>
          </div>

          <div style={{ display: 'flex', gap: '10px', marginBottom: '15px' }}>
            <div style={{ flex: 1 }}>
              <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '0.9rem' }}>Tanggal Mulai</label>
              <input type="date" value={tglMulai} onChange={e => setTglMulai(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '0.9rem' }}>Tanggal Selesai</label>
              <input type="date" value={tglSelesai} onChange={e => setTglSelesai(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', marginBottom: '20px' }}>
            <div style={{ flex: 1 }}>
              <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '0.9rem' }}>Semester</label>
              <select value={semester} onChange={e => setSemester(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
                <option value="GANJIL">Ganjil</option>
                <option value="GENAP">Genap</option>
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '0.9rem' }}>Tahun Ajaran</label>
              <input type="text" value={tahunAjaran} onChange={e => setTahunAjaran(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
            </div>
          </div>

          <button onClick={handlePrint} className="btn btn-primary" style={{ width: '100%', padding: '12px', background: 'linear-gradient(135deg,#10b981,#059669)', borderColor: '#10b981' }}>
            <i className="fas fa-print" style={{ marginRight: '8px' }}></i> Cetak Absensi
          </button>
        </div>
      </div>
    </div>
  );
}

// ===== CETAK MODAL (print langsung dari halaman) =====

// ===== TAMBAH SISWA MUTASI MASUK MODAL =====
function TambahMutasiModal({ onClose, onSuccess, allData }: { onClose: () => void; onSuccess: () => void; allData: Siswa[] }) {
  const tahunSekarang = new Date().getFullYear();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    nis: '', nism: '', nisn: '', nik: '', nama: '', jenisKelamin: 'LAKI-LAKI',
    tempatLahir: '', tanggalLahir: '', agama: 'Islam', domisili: '',
    noKk: '', anakKe: '', jumlahSaudara: '', statusAnak: 'Anak Kandung',
    statusTempatTinggal: 'Tinggal Bersama Orang Tua', jarak: '', waktuTempuh: '', transportasi: '',
    asalSekolah: '', npsnSd: '', tahunLulusSd: '', noIjazahSd: '', kip: '',
    rombel: '', tahunAjaran: `${tahunSekarang}/${tahunSekarang + 1}`,
    kelas: '7',
    namaAyah: '', nikAyah: '', pekerjaanAyah: '', pendidikanAyah: '', penghasilanAyah: '', noHpAyah: '',
    namaIbu: '', nikIbu: '', pekerjaanIbu: '', pendidikanIbu: '', penghasilanIbu: '', noHpIbu: '',
    jalan: '', desa: '', kecamatan: '', kabupaten: '',
    namaWali: '', nikWali: '', pekerjaanWali: '', noHpWali: '', alamatWali: '',
    noSuratMutasiMasuk: '', sekolahSebelumnya: '', npsnSekolahSebelumnya: '',
    tanggalMutasiMasuk: ''
  });
  const [submitStatus, setSubmitStatus] = useState<{type: 'success' | 'error', message: string} | null>(null);

  useEffect(() => {
    let maxNis = 0;
    
    // Konfigurasi NISM: Prefix Mutlak (12) + Tahun (2) + Urut (4)
    // Ekstrak 4 digit awal dari tahunAjaran form (misal: "2026/2027" -> "2026")
    const entryYearStr = (form.tahunAjaran || `${new Date().getFullYear()}`).substring(0, 4);
    const yearPrefix = entryYearStr.slice(-2);
    const prefixNISM = `121235070115${yearPrefix}`;
    let maxUrutNism = 0;

    allData.forEach(s => {
      // Auto NIS
      if (s.nis) {
        const nisNum = parseInt(s.nis, 10);
        if (!isNaN(nisNum) && nisNum > maxNis) {
          maxNis = nisNum;
        }
      }
      
      // Auto NISM (Filter yang sesuai tahun ajaran ini saja)
      const nismStr = (s.rawMetadata?.['NISM'] || '').trim();
      if (nismStr && nismStr.startsWith(prefixNISM) && nismStr.length === 18) {
        const urutStr = nismStr.slice(14); // Ambil 4 digit terakhir
        const urutNum = parseInt(urutStr, 10);
        if (!isNaN(urutNum) && urutNum > maxUrutNism) {
          maxUrutNism = urutNum;
        }
      }
    });

    const nextUrutNism = maxUrutNism > 0 ? (maxUrutNism + 1) : 1;
    const nextNismStr = `${prefixNISM}${String(nextUrutNism).padStart(4, '0')}`;

    setForm(f => ({
      ...f,
      nis: maxNis > 0 ? String(maxNis + 1) : f.nis,
      nism: nextNismStr
    }));
  }, [allData, form.tahunAjaran]);

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nama.trim() || !form.rombel.trim()) {
      setSubmitStatus({ type: 'error', message: 'Nama dan Rombel/Kelas wajib diisi!' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        alamat: `${form.jalan}, Desa/Kel. ${form.desa}, Kec. ${form.kecamatan}, Kab/Kota. ${form.kabupaten}`.trim()
      };
      const res = await fetch('/api/siswa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        setSubmitStatus({ type: 'success', message: 'Siswa mutasi masuk berhasil ditambahkan!' });
        setTimeout(() => {
          onSuccess();
          onClose();
        }, 2000);
      } else {
        setSubmitStatus({ type: 'error', message: data.error || 'Terjadi kesalahan saat menyimpan.' });
      }
    } catch {
      setSubmitStatus({ type: 'error', message: 'Koneksi gagal, silakan periksa internet Anda dan coba lagi.' });
    } finally {
      setSaving(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '10px 14px', borderRadius: '10px',
    border: '1px solid #cbd5e1', fontSize: '0.9rem', boxSizing: 'border-box'
  };
  const labelStyle: React.CSSProperties = {
    display: 'block', fontWeight: 600, fontSize: '0.8rem',
    color: '#475569', marginBottom: '4px'
  };
  const sectionStyle: React.CSSProperties = {
    background: '#f8fafc', borderRadius: '12px', padding: '16px',
    marginBottom: '16px', border: '1px solid #e2e8f0'
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
      zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '16px'
    }}>
      <div style={{
        background: '#fff', borderRadius: '20px', width: '100%', maxWidth: '680px',
        maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 25px 50px rgba(0,0,0,0.25)'
      }}>
        {/* Header */}
        <div style={{
          position: 'sticky', top: 0, background: 'linear-gradient(135deg,#0ea5e9,#0284c7)',
          padding: '20px 24px', borderRadius: '20px 20px 0 0', color: 'white', zIndex: 1
        }}>
          <h3 style={{ margin: 0, fontSize: '1.1rem' }}>
            <i className="fas fa-user-plus" style={{ marginRight: 10 }}></i>
            Tambah Siswa Mutasi Masuk
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.8rem', opacity: 0.85 }}>
            Data akan ditambahkan di baris paling atas sheet DATABASE
          </p>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: '24px' }}>

          {/* DATA PRIBADI */}
          <div style={sectionStyle}>
            <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: 12, fontSize: '0.9rem' }}>
              <i className="fas fa-id-card" style={{ marginRight: 8, color: '#0ea5e9' }}></i>Data Pribadi
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div style={{ gridColumn: '1/-1' }}>
                <label style={labelStyle}>Nama Lengkap <span style={{color:'#ef4444'}}>*</span></label>
                <input style={inputStyle} value={form.nama} onChange={e=>set('nama',e.target.value)} placeholder="Nama lengkap siswa" required />
              </div>
              <div>
                <label style={labelStyle}>NIS / ID Siswa</label>
                <input style={inputStyle} value={form.nis} onChange={e=>set('nis',e.target.value)} placeholder="contoh: 2024001" />
              </div>
              <div>
                <label style={labelStyle}>NISM</label>
                <input style={inputStyle} value={form.nism} onChange={e=>set('nism',e.target.value)} placeholder="18 digit" />
              </div>
              <div>
                <label style={labelStyle}>NISN</label>
                <input style={inputStyle} value={form.nisn} onChange={e=>set('nisn',e.target.value)} placeholder="10 digit" />
              </div>
              <div>
                <label style={labelStyle}>NIK</label>
                <input style={inputStyle} value={form.nik} onChange={e=>set('nik',e.target.value)} placeholder="16 digit" />
              </div>
              <div>
                <label style={labelStyle}>Jenis Kelamin</label>
                <select style={inputStyle} value={form.jenisKelamin} onChange={e=>set('jenisKelamin',e.target.value)}>
                  <option value="LAKI-LAKI">Laki-laki</option>
                  <option value="PEREMPUAN">Perempuan</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>Tempat Lahir</label>
                <input style={inputStyle} value={form.tempatLahir} onChange={e=>set('tempatLahir',e.target.value)} placeholder="Malang" />
              </div>
              <div>
                <label style={labelStyle}>Tanggal Lahir</label>
                <input type="date" style={inputStyle} value={form.tanggalLahir} onChange={e=>set('tanggalLahir',e.target.value)} />
              </div>
              <div>
                <label style={labelStyle}>Agama</label>
                <input style={inputStyle} value={form.agama} onChange={e=>set('agama',e.target.value)} placeholder="Islam" />
              </div>
              <div>
                <label style={labelStyle}>No. Kartu Keluarga (KK)</label>
                <input style={inputStyle} value={form.noKk} onChange={e=>set('noKk',e.target.value)} placeholder="16 digit" />
              </div>
              <div>
                <label style={labelStyle}>Anak Ke-</label>
                <input style={inputStyle} value={form.anakKe} onChange={e=>set('anakKe',e.target.value)} placeholder="contoh: 1" />
              </div>
              <div>
                <label style={labelStyle}>Jumlah Saudara</label>
                <input style={inputStyle} value={form.jumlahSaudara} onChange={e=>set('jumlahSaudara',e.target.value)} placeholder="contoh: 2" />
              </div>
              <div>
                <label style={labelStyle}>Status Anak</label>
                <input style={inputStyle} value={form.statusAnak} onChange={e=>set('statusAnak',e.target.value)} placeholder="Anak Kandung" />
              </div>
              <div>
                <label style={labelStyle}>No KIP / PKH</label>
                <input style={inputStyle} value={form.kip} onChange={e=>set('kip',e.target.value)} placeholder="(opsional)" />
              </div>
            </div>
          </div>

          {/* DATA MUTASI */}
          <div style={sectionStyle}>
            <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: 12, fontSize: '0.9rem' }}>
              <i className="fas fa-exchange-alt" style={{ marginRight: 8, color: '#0ea5e9' }}></i>Data Mutasi
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={labelStyle}>Tanggal Mutasi Masuk</label>
                <input type="date" style={inputStyle} value={form.tanggalMutasiMasuk} onChange={e=>set('tanggalMutasiMasuk',e.target.value)} />
              </div>
              <div>
                <label style={labelStyle}>Nomor Surat Mutasi Masuk</label>
                <input style={inputStyle} value={form.noSuratMutasiMasuk} onChange={e=>set('noSuratMutasiMasuk',e.target.value)} placeholder="No. Surat Mutasi" />
              </div>
              <div style={{ gridColumn: '1/-1' }}>
                <label style={labelStyle}>SMP/MTs Sebelumnya</label>
                <input style={inputStyle} value={form.sekolahSebelumnya} onChange={e=>set('sekolahSebelumnya',e.target.value)} placeholder="Nama Sekolah Sebelumnya" />
              </div>
              <div style={{ gridColumn: '1/-1' }}>
                <label style={labelStyle}>NPSN/NSS/NSM SMP/MTs Sebelumnya</label>
                <input style={inputStyle} value={form.npsnSekolahSebelumnya} onChange={e=>set('npsnSekolahSebelumnya',e.target.value)} placeholder="NPSN Sekolah Sebelumnya" />
              </div>
            </div>
          </div>

          {/* DATA SEKOLAH */}
          <div style={sectionStyle}>
            <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: 12, fontSize: '0.9rem' }}>
              <i className="fas fa-school" style={{ marginRight: 8, color: '#0ea5e9' }}></i>Data Sekolah
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={labelStyle}>Masuk Kelas <span style={{color:'#ef4444'}}>*</span></label>
                <select style={inputStyle} value={form.kelas} onChange={e=>set('kelas',e.target.value)}>
                  <option value="7">Kelas 7</option>
                  <option value="8">Kelas 8</option>
                  <option value="9">Kelas 9</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>Rombel / Kelas <span style={{color:'#ef4444'}}>*</span></label>
                <input style={inputStyle} value={form.rombel} onChange={e=>set('rombel',e.target.value.toUpperCase())} placeholder="contoh: 7A, 8B" required />
              </div>
              <div>
                <label style={labelStyle}>Tahun Ajaran</label>
                <input style={inputStyle} value={form.tahunAjaran} onChange={e=>set('tahunAjaran',e.target.value)} placeholder="2026/2027" />
              </div>
              <div>
                <label style={labelStyle}>Asal Sekolah (SD/MI)</label>
                <input style={inputStyle} value={form.asalSekolah} onChange={e=>set('asalSekolah',e.target.value)} placeholder="SD/MI Asal" />
              </div>
              <div>
                <label style={labelStyle}>NPSN Asal Sekolah</label>
                <input style={inputStyle} value={form.npsnSd} onChange={e=>set('npsnSd',e.target.value)} placeholder="NPSN SD/MI" />
              </div>
              <div>
                <label style={labelStyle}>Tahun Lulus SD/MI</label>
                <input style={inputStyle} value={form.tahunLulusSd} onChange={e=>set('tahunLulusSd',e.target.value)} placeholder="contoh: 2024" />
              </div>
              <div>
                <label style={labelStyle}>No. Seri Ijazah SD/MI</label>
                <input style={inputStyle} value={form.noIjazahSd} onChange={e=>set('noIjazahSd',e.target.value)} placeholder="No Ijazah" />
              </div>
              <div>
                <label style={labelStyle}>Domisili</label>
                <select style={inputStyle} value={form.domisili} onChange={e=>set('domisili',e.target.value)}>
                  <option value="">Pilih Domisili...</option>
                  {Array.from(new Set(allData.map(s => (s.domisili || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b)).map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Status Tempat Tinggal</label>
                <input style={inputStyle} value={form.statusTempatTinggal} onChange={e=>set('statusTempatTinggal',e.target.value)} placeholder="Tinggal Bersama Orang Tua" />
              </div>
              <div>
                <label style={labelStyle}>Jarak ke Madrasah (km)</label>
                <input style={inputStyle} value={form.jarak} onChange={e=>set('jarak',e.target.value)} placeholder="contoh: 5" />
              </div>
              <div>
                <label style={labelStyle}>Waktu Tempuh (menit)</label>
                <input style={inputStyle} value={form.waktuTempuh} onChange={e=>set('waktuTempuh',e.target.value)} placeholder="contoh: 15" />
              </div>
              <div>
                <label style={labelStyle}>Transportasi</label>
                <input style={inputStyle} value={form.transportasi} onChange={e=>set('transportasi',e.target.value)} placeholder="Sepeda Motor / Jalan Kaki" />
              </div>
            </div>
          </div>

          {/* DATA ORANG TUA */}
          <div style={sectionStyle}>
            <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: 12, fontSize: '0.9rem' }}>
              <i className="fas fa-users" style={{ marginRight: 8, color: '#0ea5e9' }}></i>Data Orang Tua / Wali
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={labelStyle}>Nama Ayah</label>
                <input style={inputStyle} value={form.namaAyah} onChange={e=>set('namaAyah',e.target.value)} placeholder="Nama ayah kandung" />
              </div>
              <div>
                <label style={labelStyle}>NIK Ayah</label>
                <input style={inputStyle} value={form.nikAyah} onChange={e=>set('nikAyah',e.target.value)} placeholder="16 digit" />
              </div>
              <div>
                <label style={labelStyle}>Pendidikan Ayah</label>
                <input style={inputStyle} value={form.pendidikanAyah} onChange={e=>set('pendidikanAyah',e.target.value)} placeholder="SMA/S1/..." />
              </div>
              <div>
                <label style={labelStyle}>Pekerjaan Ayah</label>
                <input style={inputStyle} value={form.pekerjaanAyah} onChange={e=>set('pekerjaanAyah',e.target.value)} placeholder="Wiraswasta, PNS, dll" />
              </div>
              <div>
                <label style={labelStyle}>Penghasilan Ayah /Bulan</label>
                <input style={inputStyle} value={form.penghasilanAyah} onChange={e=>set('penghasilanAyah',e.target.value)} placeholder="contoh: 2000000" />
              </div>
              <div>
                <label style={labelStyle}>No. HP Ayah</label>
                <input style={inputStyle} value={form.noHpAyah} onChange={e=>set('noHpAyah',e.target.value)} placeholder="08xxxxxxxxxx" />
              </div>

              <div>
                <label style={labelStyle}>Nama Ibu</label>
                <input style={inputStyle} value={form.namaIbu} onChange={e=>set('namaIbu',e.target.value)} placeholder="Nama ibu kandung" />
              </div>
              <div>
                <label style={labelStyle}>NIK Ibu</label>
                <input style={inputStyle} value={form.nikIbu} onChange={e=>set('nikIbu',e.target.value)} placeholder="16 digit" />
              </div>
              <div>
                <label style={labelStyle}>Pendidikan Ibu</label>
                <input style={inputStyle} value={form.pendidikanIbu} onChange={e=>set('pendidikanIbu',e.target.value)} placeholder="SMA/S1/..." />
              </div>
              <div>
                <label style={labelStyle}>Pekerjaan Ibu</label>
                <input style={inputStyle} value={form.pekerjaanIbu} onChange={e=>set('pekerjaanIbu',e.target.value)} placeholder="Wiraswasta, IRT, dll" />
              </div>
              <div>
                <label style={labelStyle}>Penghasilan Ibu /Bulan</label>
                <input style={inputStyle} value={form.penghasilanIbu} onChange={e=>set('penghasilanIbu',e.target.value)} placeholder="contoh: 2000000" />
              </div>
              <div>
                <label style={labelStyle}>No. HP Ibu</label>
                <input style={inputStyle} value={form.noHpIbu} onChange={e=>set('noHpIbu',e.target.value)} placeholder="08xxxxxxxxxx" />
              </div>
              <div style={{ gridColumn: '1/-1' }}>
                <label style={labelStyle}>Jalan / RT / RW (Tempat Tinggal) <span style={{color:'#ef4444'}}>*</span></label>
                <textarea style={{...inputStyle, resize:'vertical', minHeight:72}} value={form.jalan} onChange={e=>set('jalan',e.target.value)} placeholder="Contoh: Jl. Diponegoro No. 10, RT 01 RW 02" required />
              </div>
              <div style={{ gridColumn: '1/-1', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={labelStyle}>Desa / Kelurahan <span style={{color:'#ef4444'}}>*</span></label>
                  <input style={inputStyle} value={form.desa} onChange={e=>set('desa',e.target.value)} placeholder="Contoh: Toyomarto" required />
                </div>
                <div>
                  <label style={labelStyle}>Kecamatan <span style={{color:'#ef4444'}}>*</span></label>
                  <input style={inputStyle} value={form.kecamatan} onChange={e=>set('kecamatan',e.target.value)} placeholder="Contoh: Singosari" required />
                </div>
                <div>
                  <label style={labelStyle}>Kabupaten / Kota <span style={{color:'#ef4444'}}>*</span></label>
                  <input style={inputStyle} value={form.kabupaten} onChange={e=>set('kabupaten',e.target.value)} placeholder="Contoh: Malang" required />
                </div>
              </div>

              <div style={{ gridColumn: '1/-1', borderTop: '1px dashed #cbd5e1', margin: '8px 0' }}></div>

              <div>
                <label style={labelStyle}>Nama Wali</label>
                <input style={inputStyle} value={form.namaWali} onChange={e=>set('namaWali',e.target.value)} placeholder="(opsional)" />
              </div>
              <div>
                <label style={labelStyle}>NIK Wali</label>
                <input style={inputStyle} value={form.nikWali} onChange={e=>set('nikWali',e.target.value)} placeholder="(opsional)" />
              </div>
              <div>
                <label style={labelStyle}>Pekerjaan Wali</label>
                <input style={inputStyle} value={form.pekerjaanWali} onChange={e=>set('pekerjaanWali',e.target.value)} placeholder="(opsional)" />
              </div>
              <div>
                <label style={labelStyle}>No. HP Wali</label>
                <input style={inputStyle} value={form.noHpWali} onChange={e=>set('noHpWali',e.target.value)} placeholder="(opsional)" />
              </div>
              <div style={{ gridColumn: '1/-1' }}>
                <label style={labelStyle}>Alamat Wali</label>
                <textarea style={{...inputStyle, resize:'vertical', minHeight:50}} value={form.alamatWali} onChange={e=>set('alamatWali',e.target.value)} placeholder="Alamat lengkap wali (jika ada)" />
              </div>
            </div>
          </div>

          {/* FOOTER */}
          <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
            <button type="button" onClick={onClose}
              style={{ padding: '10px 24px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#f1f5f9', cursor: 'pointer', fontWeight: 600 }}>
              Batal
            </button>
            <button type="submit" disabled={saving}
              style={{ padding: '10px 28px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#0ea5e9,#0284c7)', color: 'white', cursor: saving ? 'not-allowed' : 'pointer', fontWeight: 700, opacity: saving ? 0.7 : 1 }}>
              {saving ? <><i className="fas fa-spinner fa-spin" style={{marginRight:8}}></i>Menyimpan...</> : <><i className="fas fa-save" style={{marginRight:8}}></i>Simpan Data</>}
            </button>
          </div>

        </form>
      </div>

      {/* SUCCESS / ERROR POPUP */}
      {submitStatus && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)'
        }}>
          <div style={{
            background: '#fff', padding: '32px', borderRadius: '24px', textAlign: 'center', maxWidth: '400px', width: '90%',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)', transform: 'scale(1)', transition: 'transform 0.3s'
          }}>
            <div style={{
              width: '80px', height: '80px', borderRadius: '50%', margin: '0 auto 20px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: submitStatus.type === 'success' ? '#dcfce7' : '#fee2e2',
              color: submitStatus.type === 'success' ? '#22c55e' : '#ef4444',
              fontSize: '40px'
            }}>
              <i className={`fas ${submitStatus.type === 'success' ? 'fa-check' : 'fa-exclamation'}`}></i>
            </div>
            <h3 style={{ margin: '0 0 12px', fontSize: '1.5rem', color: '#0f172a' }}>
              {submitStatus.type === 'success' ? 'Berhasil!' : 'Oops, Gagal!'}
            </h3>
            <p style={{ margin: '0 0 24px', color: '#64748b', lineHeight: '1.5' }}>
              {submitStatus.message}
            </p>
            {submitStatus.type === 'error' && (
              <button 
                onClick={() => setSubmitStatus(null)}
                style={{
                  width: '100%', padding: '12px', borderRadius: '12px', border: 'none',
                  background: '#f1f5f9', color: '#0f172a', fontWeight: 600, cursor: 'pointer',
                  fontSize: '1rem'
                }}
              >
                Tutup
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PrintSiswaModal({
  allData,
  onClose,
}: {
  allData: Siswa[];
  onClose: () => void;
}) {
  const [mode, setMode] = useState<'angkatan' | 'kelas' | 'manual'>('angkatan');
  const [angkatan, setAngkatan] = useState<string>('7');
  const [kelas, setKelas] = useState<string>('');
  const [manualSearch, setManualSearch] = useState<string>('');
  const [customJudul, setCustomJudul] = useState('');
  const [customKeterangan1, setCustomKeterangan1] = useState('');
  const [customKeterangan2, setCustomKeterangan2] = useState('');
  const [selectedManual, setSelectedManual] = useState<Siswa[]>([]);
  const printRef = useRef<HTMLDivElement>(null);

  // Kelas unik dari data aktif
  const activeData = allData.filter(s =>
    ['aktif'].includes(s.status.toLowerCase().trim()) && s.isLatest
  );
  const kelasList = Array.from(new Set(activeData.map(s => s.rombel).filter(Boolean))).sort();

  // Data yang akan dicetak
  const selectedData = useMemo(() => {
    if (mode === 'angkatan') {
      return activeData.filter(s => s.rombel.startsWith(angkatan)).sort((a, b) => a.rombel.localeCompare(b.rombel) || a.nama.localeCompare(b.nama));
    } else if (mode === 'kelas') {
      return activeData.filter(s => s.rombel === kelas).sort((a, b) => a.nama.localeCompare(b.nama));
    } else {
      return selectedManual;
    }
  }, [mode, angkatan, kelas, selectedManual, activeData]);

  const searchResults = useMemo(() => {
    if (!manualSearch.trim()) return [];
    const searchLower = manualSearch.toLowerCase();
    return activeData.filter(s => 
      !selectedManual.some(sm => sm.id === s.id) &&
      (s.nama.toLowerCase().includes(searchLower) || (s.nisn && s.nisn.includes(searchLower)))
    ).slice(0, 8);
  }, [manualSearch, activeData, selectedManual]);

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) return;

    // Hitung ukuran baris agar 1 kelas = 1 halaman A4
    // A4 usable: ~774pt (273mm). Overhead title+subtitle+header = ~70pt
    const maxCount = mode === 'angkatan'
      ? Math.max(...Object.values(groupedByKelas).map(l => l.length), 1)
      : Math.max(selectedData.length, 1);
    const availablePt = 774 - (mode === 'angkatan' ? 88 : 70);
    const rowHeightPt = Math.min(availablePt / maxCount, 20);
    const fontSizePt  = Math.max(Math.min(rowHeightPt * 0.60, 9), 6);
    const paddingPt   = Math.max((rowHeightPt - fontSizePt * 1.2) / 2, 1);
    const titlePt     = Math.min(fontSizePt + 1.5, 10);
    const subPt       = Math.max(fontSizePt - 0.5, 6);

    win.document.write(`<!DOCTYPE html><html><head>
      <title>Daftar Siswa</title>
      <style>
        @page { size: A4 portrait; margin: 12mm 10mm; }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: Arial, sans-serif; font-size: ${fontSizePt}pt; font-weight: 400; color: #000; }
        .doc-title { text-align: center; font-size: ${titlePt}pt; font-weight: 600; text-transform: uppercase; margin-bottom: 2px; }
        .doc-sub { text-align: center; font-size: ${subPt}pt; color: #333; margin-bottom: 6px; }
        table { width: 100%; border-collapse: collapse; font-size: ${fontSizePt}pt; }
        thead { display: table-header-group; }
        th { background: #f0f0f0; padding: ${paddingPt}pt 5pt; font-weight: 600; text-align: left; border: 1px solid #999; }
        td { padding: ${paddingPt}pt 5pt; border: 1px solid #bbb; vertical-align: middle; height: ${rowHeightPt}pt; }
        .col-no { width: 26pt; text-align: center; }
        .col-nama { width: ${mode === 'manual' ? '36%' : '45%'}; }
        .col-kelas { text-align: center; }
        .col-ket { text-align: center; }
        .group-header td { background: #e8e8e8; font-weight: 600; font-size: ${subPt}pt; padding: ${Math.max(paddingPt - 1, 1)}pt 5pt; border: 1px solid #999; }
        .page-section { page-break-after: always; }
        .page-section:last-child { page-break-after: avoid; }
        @media print { body { -webkit-print-color-adjust: exact; } }
      </style>
    </head><body>${content.innerHTML}</body></html>`);
    win.document.close();
    setTimeout(() => { win.focus(); win.print(); }, 400);
  };

  
  const handleExportExcel = () => {
    if (mode === 'angkatan') {
      // Export per angkatan: 1 sheet per kelas
      const wb = XLSX.utils.book_new();
      Object.entries(groupedByKelas).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).forEach(([rombel, list]) => {
        const sortedList = [...list].sort((a, b) => (a.nama || '').localeCompare(b.nama || '', 'id'));
        const rows = sortedList.map((s, i) => ({
          'No': i + 1,
          'Nama Siswa': s.nama,
          'NIS': s.nis,
          'NISN': s.nisn,
          'NIK': s.nik,
          'Jenis Kelamin': s.jenisKelamin,
          'Tempat Lahir': s.tempatLahir,
          'Tanggal Lahir': s.tanggalLahir,
          'Kelas': s.rombel,
          'Asal Sekolah': s.rawMetadata?.['SD/MI'] || s.rawMetadata?.['ASAL SEKOLAH'] || '',
          'Alamat': s.alamat,
          'No. HP / WA': s.noHp,
          'Nama Ayah': s.namaAyah,
            'NIK Ayah': s.rawMetadata?.['NIK AYAH KANDUNG'] || '',
            'TTL Ayah': s.rawMetadata?.['TTL AYAH KANDUNG'] || '',
          'Nama Ibu': s.namaIbu,
            'NIK Ibu': s.rawMetadata?.['NIK IBU KANDUNG'] || '',
            'TTL Ibu': s.rawMetadata?.['TTL IBU'] || '',
          'Tahun Ajaran': s.tahunAjaran,
        }));
        const ws = XLSX.utils.json_to_sheet(rows);
        XLSX.utils.book_append_sheet(wb, ws, `Kelas ${rombel}`);
      });
      XLSX.writeFile(wb, `Daftar_Siswa_Angkatan_${angkatan}_${new Date().toISOString().slice(0,10)}.xlsx`);
    } else {
      // Export per kelas: 1 sheet
      const sortedSelectedData = [...selectedData].sort((a, b) => (a.nama || '').localeCompare(b.nama || ''));
      const rows = sortedSelectedData.map((s, i) => ({
        'No': i + 1,
        'Nama Siswa': s.nama || '',
        'NIS': s.nis || '',
        'NISN': s.nisn || '',
        'NIK': s.nik || '',
        'Jenis Kelamin': s.jenisKelamin || '',
        'Tempat Lahir': s.tempatLahir || '',
        'Tanggal Lahir': s.tanggalLahir || '',
        'Kelas': s.rombel || '',
        'Asal Sekolah': s.rawMetadata?.['SD/MI'] || s.rawMetadata?.['ASAL SEKOLAH'] || '',
        'Domisili': s.domisili || '',
        'Alamat': s.alamat || '',
        'No. HP / WA': s.noHp || '',
        'Nama Ayah': s.namaAyah || '',
          'NIK Ayah': s.rawMetadata?.['NIK AYAH KANDUNG'] || '',
          'TTL Ayah': s.rawMetadata?.['TTL AYAH KANDUNG'] || '',
        'Nama Ibu': s.namaIbu || '',
          'NIK Ibu': s.rawMetadata?.['NIK IBU KANDUNG'] || '',
          'TTL Ibu': s.rawMetadata?.['TTL IBU'] || '',
        'Tahun Ajaran': s.tahunAjaran || '',
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, mode === 'manual' ? 'Daftar Manual' : `Kelas ${kelas}`);
      XLSX.writeFile(wb, `Daftar_Siswa_${mode === 'manual' ? 'Manual' : kelas}_${new Date().toISOString().slice(0,10)}.xlsx`);
    }
  };

  // Group by kelas jika angkatan
  const groupedByKelas: Record<string, Siswa[]> = {};
  if (mode === 'angkatan') {
    selectedData.forEach(s => {
      if (!groupedByKelas[s.rombel]) groupedByKelas[s.rombel] = [];
      groupedByKelas[s.rombel].push(s);
    });
  }

  const today = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const judulCetak = mode === 'angkatan' ? `Kelas ${angkatan}` : mode === 'kelas' ? `Kelas ${kelas}` : 'Daftar Input Manual';

  return (
    <div className={styles.printModalOverlay} onClick={onClose}>
      <div className={styles.printModalCard} onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className={styles.printModalHeader}>
          <div>
            <h3><i className="fas fa-print"></i> Cetak Daftar Siswa</h3>
            <p>Pilih mode cetak dan klik tombol cetak</p>
          </div>
          <button className={styles.printModalClose} onClick={onClose}>
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Opsi */}
        <div className={styles.printModalBody}>
          <div className={styles.printModeRow}>
            <button
              className={`${styles.printModeBtn} ${mode === 'angkatan' ? styles.printModeBtnActive : ''}`}
              onClick={() => setMode('angkatan')}
            >
              <i className="fas fa-layer-group"></i>
              <span>Per Angkatan</span>
              <small>Cetak semua kelas dalam 1 tingkat</small>
            </button>
            <button
              className={`${styles.printModeBtn} ${mode === 'kelas' ? styles.printModeBtnActive : ''}`}
              onClick={() => setMode('kelas')}
            >
              <i className="fas fa-chalkboard-teacher"></i>
              <span>Per Kelas</span>
              <small>Cetak 1 kelas tertentu saja</small>
            </button>
            <button
              className={`${styles.printModeBtn} ${mode === 'manual' ? styles.printModeBtnActive : ''}`}
              onClick={() => setMode('manual')}
            >
              <i className="fas fa-keyboard"></i>
              <span>Input Manual</span>
              <small>Cetak dari ketikan nama</small>
            </button>
          </div>

          {mode === 'angkatan' ? (
            <div className={styles.printSelectRow}>
              <label>Pilih Angkatan:</label>
              <div className={styles.angkatanBtns}>
                {['7', '8', '9'].map(a => (
                  <button
                    key={a}
                    className={`${styles.angkatanBtn} ${angkatan === a ? styles.angkatanBtnActive : ''}`}
                    onClick={() => setAngkatan(a)}
                  >
                    Kelas {a}
                    <small>{activeData.filter(s => s.rombel.startsWith(a)).length} siswa</small>
                  </button>
                ))}
              </div>
            </div>
          ) : mode === 'kelas' ? (
            <div className={styles.printSelectRow}>
              <label>Pilih Kelas:</label>
              <div className={styles.kelasBtns}>
                {kelasList.map(k => (
                  <button
                    key={k}
                    className={`${styles.kelasBtn} ${kelas === k ? styles.kelasBtnActive : ''}`}
                    onClick={() => setKelas(k)}
                  >
                    {k}
                    <small>{activeData.filter(s => s.rombel === k).length}</small>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className={styles.printSelectRow} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label>Pilih Siswa <span style={{color: '#ef4444'}}>*</span></label>
              
              {selectedManual.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '8px' }}>
                  {selectedManual.map((s, idx) => (
                    <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
                      <div>
                        <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.9rem' }}>{idx + 1}. {s.nama.toUpperCase()}</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>{s.rombel} ({s.domisili || 'RUMAH'})</div>
                      </div>
                      <button 
                        onClick={() => setSelectedManual(prev => prev.filter(item => item.id !== s.id))}
                        style={{ background: '#f1f5f9', border: 'none', width: '32px', height: '32px', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0f172a' }}
                      >
                        <i className="fas fa-times"></i>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  value={manualSearch}
                  onChange={e => setManualSearch(e.target.value)}
                  placeholder="Cari dan klik siswa untuk ditambahkan..."
                  style={{ width: '100%', padding: '12px 16px', borderRadius: '24px', border: '1px solid #cbd5e1', fontSize: '0.9rem' }}
                />
                
                {manualSearch.trim() !== '' && (
                  <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px', marginTop: '4px', zIndex: 10, boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)', maxHeight: '200px', overflowY: 'auto' }}>
                    {searchResults.length > 0 ? (
                      searchResults.map(s => (
                        <div 
                          key={s.id} 
                          onClick={() => { setSelectedManual(prev => [...prev, s]); setManualSearch(''); }}
                          style={{ padding: '10px 16px', borderBottom: '1px solid #f1f5f9', cursor: 'pointer', display: 'flex', flexDirection: 'column' }}
                          onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
                          onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        >
                          <span style={{ fontWeight: 600, color: '#0f172a', fontSize: '0.85rem' }}>{s.nama}</span>
                          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Kelas {s.rombel}</span>
                        </div>
                      ))
                    ) : (
                      <div style={{ padding: '12px 16px', fontSize: '0.85rem', color: '#64748b', textAlign: 'center' }}>Tidak ada siswa yang cocok</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '12px', borderTop: '1px solid #e2e8f0', paddingTop: '16px', marginBottom: '16px' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '4px', fontSize: '0.85rem', fontWeight: 600, color: '#334155' }}>Judul Cetak (Opsional)</label>
              <input type="text" value={customJudul} onChange={e => setCustomJudul(e.target.value)} placeholder="Contoh: DAFTAR NILAI, DAFTAR HADIR..." style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem' }} />
            </div>
            <div style={{ display: 'flex', gap: '12px' }}>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', marginBottom: '4px', fontSize: '0.85rem', fontWeight: 600, color: '#334155' }}>Kolom Keterangan 1</label>
                <input type="text" value={customKeterangan1} onChange={e => setCustomKeterangan1(e.target.value)} placeholder="Opsional (misal: NILAI)" style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem' }} />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', marginBottom: '4px', fontSize: '0.85rem', fontWeight: 600, color: '#334155' }}>Kolom Keterangan 2</label>
                <input type="text" value={customKeterangan2} onChange={e => setCustomKeterangan2(e.target.value)} placeholder="Opsional (misal: TTD)" style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem' }} />
              </div>
            </div>
          </div>

          <div className={styles.printPreviewInfo}>
            <i className="fas fa-info-circle"></i>
            <span>
              {selectedData.length} siswa akan dicetak
              {mode === 'kelas' && !kelas ? ' — pilih kelas terlebih dahulu' : ''}
              {mode === 'manual' && selectedManual.length === 0 ? ' — pilih minimal 1 siswa' : ''}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className={styles.printModalFooter}>
          <button className={styles.printCancelBtn} onClick={onClose}>
            Batal
          </button>
          <button
            className={styles.printExcelBtn}
            onClick={handleExportExcel}
            disabled={mode === 'kelas' && !kelas}
          >
            <i className="fas fa-file-excel"></i> Export Excel
          </button>
          <button
            className={styles.printConfirmBtn}
            onClick={handlePrint}
            disabled={(mode === 'kelas' && !kelas) || (mode === 'manual' && selectedManual.length === 0)}
          >
            <i className="fas fa-print"></i> Cetak Sekarang
          </button>
        </div>

        {/* Hidden print content */}
        <div style={{ display: 'none' }}>
          <div ref={printRef}>

            {mode === 'angkatan' ? (
              // Setiap kelas = 1 halaman
              Object.entries(groupedByKelas).sort(([a], [b]) => a.localeCompare(b)).map(([rombel, siswaList]) => (
                <div key={rombel} className="page-section">
                  <div className="doc-title">{customJudul ? `${customJudul.toUpperCase()} ${rombel}` : `DAFTAR SISWA - KELAS ${rombel}`}</div>
                  <div className="doc-sub">
                    Tahun Ajaran {activeData[0]?.tahunAjaran || '2026/2027'} &nbsp;|&nbsp; Dicetak: {today} &nbsp;|&nbsp; {siswaList.length} Siswa
                  </div>
                  <table>
                    <thead>
                      <tr>
                        <th className="col-no">No</th>
                        <th className="col-nama">Nama Siswa</th>
                        <th className="col-domisili" style={{ width: '20%' }}>Domisili</th>
                        <th className="col-ket">{customKeterangan1 || 'Keterangan'}</th>
                          <th className="col-ket">{customKeterangan2 || 'Keterangan'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {siswaList.map((s, i) => (
                        <tr key={s.id}>
                          <td className="col-no">{i + 1}</td>
                          <td className="col-nama">{s.nama}</td>
                          <td className="col-domisili">{s.domisili || '-'}</td>
                          <td className="col-ket"></td>
                          <td className="col-ket"></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))
            ) : (
              // Single kelas = 1 halaman
              <div className="page-section">
                <div className="doc-title">{customJudul ? `${customJudul.toUpperCase()} ${mode === 'kelas' ? kelas : ''}` : `DAFTAR SISWA ${mode === 'kelas' ? '- KELAS ' + kelas : '(MANUAL)'}`}</div>
                <div className="doc-sub">
                  Tahun Ajaran {activeData[0]?.tahunAjaran || '2026/2027'} &nbsp;|&nbsp; Dicetak: {today} &nbsp;|&nbsp; {selectedData.length} Siswa
                </div>
                <table>
                  <thead>
                    <tr>
                      <th className="col-no">No</th>
                      <th className="col-nama">Nama Siswa</th>
                      {mode === 'manual' ? (
                        <>
                          <th className="col-kelas" style={{ width: '12%', textAlign: 'center' }}>Kelas</th>
                          <th className="col-domisili" style={{ width: '18%' }}>Domisili</th>
                          <th className="col-ket" style={{ textAlign: 'center' }}>{customKeterangan1 || 'Keterangan'}</th>
                          <th className="col-ket" style={{ textAlign: 'center' }}>{customKeterangan2 || 'Keterangan'}</th>
                        </>
                      ) : (
                        <>
                          <th className="col-domisili" style={{ width: '20%' }}>Domisili</th>
                          <th className="col-ket" style={{ textAlign: 'center' }}>{customKeterangan1 || 'Keterangan'}</th>
                          <th className="col-ket" style={{ textAlign: 'center' }}>{customKeterangan2 || 'Keterangan'}</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {selectedData.map((s, i) => (
                      <tr key={s.id || i}>
                        <td className="col-no">{i + 1}</td>
                        <td className="col-nama">{s.nama}</td>
                        {mode === 'manual' ? (
                          <>
                            <td className="col-kelas" style={{ textAlign: 'center' }}>{s.rombel}</td>
                            <td className="col-domisili">{s.domisili || '-'}</td>
                            <td className="col-ket"></td>
                            <td className="col-ket"></td>
                          </>
                        ) : (
                          <>
                            <td className="col-domisili">{s.domisili || '-'}</td>
                            <td className="col-ket"></td>
                            <td className="col-ket"></td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const STANDARD_KEYS = [
  'ID SISWA', 'NAMA', 'NISM', 'NISN', 'NIK', 'NRP', 'USIA', 'TEMPAT, TANGGAL LAHIR', 'JENIS KELAMIN',
  'DOMISILI', 'STATUS SISWA', 'ANAK KE-', 'STATUS ANAK', 'STATUS TEMPAT TINGGAL SISWA',
  'ALAMAT ASAL SESUAI KK TERAKHIR', 'NOMOR KK', 'JUMLAH SAUDARA',
  'TRANSPORTASI KE SEKOLAH', 'JARAK TEMPAT TINGGAL - MADRASAH/SEKOLAH', 'WAKTU TEMPUH', 'Alamat E-Mail',
  'NAMA AYAH KANDUNG', 'NIK AYAH KANDUNG', 'TTL AYAH KANDUNG', 'STATUS AYAH KANDUNG',
  'PEKERJAAN AYAH KANDUNG', 'PENDIDIKAN TERAKHIR AYAH KANDUNG', 'PENGHASILAN RATA-RATA PER BULAN AYAH KANDUNG',
  'NOMOR TELEPON AYAH KANDUNG', 'ALAMAT AYAH KANDUNG',
  'NAMA IBU KANDUNG', 'NIK IBU KANDUNG', 'TTL IBU', 'STATUS IBU KANDUNG',
  'PEKERJAAN IBU KANDUNG', 'PENDIDIKAN TERAKHIR IBU KANDUNG', 'PENGHASILAN RATA-RATA PER BULAN IBU KANDUNG',
  'NOMOR TELEPON IBU KANDUNG', 'ALAMAT IBU KANDUNG',
  'NAMA WALI', 'NIK WALI', 'TTL WALI', 'STATUS WALI', 'PEKERJAAN WALI', 'PENDIDIKAN TERAKHIR WALI',
  'PENGHASILAN RATA-RATA PER BULAN WALI', 'NOMOR TELEPON WALI', 'ALAMAT WALI',
  'SD/MI', 'NPSN SD/MI', 'ALAMAT SD/MI', 'TAHUN LULUS SD/MI', 'NO SERI IJAZAH SD/MI',
  'TANGGAL MASUK MTs/SMP', 'DITERIMA DI MTs KELAS', 'TAHUN AJARAN', 'ROMBEL',
  'TA KELAS 7', 'ROMBEL KELAS 7', 'TA MUTASI KELAS 7',
  'TA KELAS 8', 'ROMBEL KELAS 8', 'TA MUTASI KELAS 8',
  'TA KELAS 9', 'ROMBEL KELAS 9',
  'TAHUN BUKU INDUK', 'KIP', 'IJAZAH', 'NO. SERI IJAZAH MTs',
  'SMP/MTs SEBELUMNYA', 'NPSN/NSS/NSM SMP/MTs SEBELUMNYA', 'NOMOR SURAT MUTASI MASUK', 'TANGGAL MUTASI MASUK',
  'TANGGAL MUTASI KELUAR', 'NOMOR SURAT MUTASI KELUAR', 'SMP/MTs TUJUAN', 'NPSN/NSM SMP/MTs TUJUAN', 'TANGGAL KELUAR',
  'SMA/MA/SMK/MAK LANJUTAN', 'NPSN SMA/MA/SMK/MAK LANJUTAN',
  'LINK FOTO TERBARU', 'LINK URL FOTO 1', 'LINK URL FOTO 2'
];

type EditSectionDef = {
  id: string;
  label: string;
  shortLabel: string;
  icon: string;
  accent: string;
  bg: string;
  keys: string[];
  matchKeyword?: (upperKey: string) => boolean;
};

const EDIT_SECTIONS: EditSectionDef[] = [
  {
    id: 'identitas',
    label: 'Identitas Siswa',
    shortLabel: 'Identitas',
    icon: 'fa-user',
    accent: '#059669',
    bg: '#ecfdf5',
    keys: [
      'ID SISWA', 'NAMA', 'NISN', 'NISM', 'NIK', 'NRP',
      'JENIS KELAMIN', 'TEMPAT, TANGGAL LAHIR', 'AGAMA', 'USIA',
      'STATUS SISWA', 'ANAK KE-', 'JUMLAH SAUDARA', 'STATUS ANAK',
      'KIP', 'Alamat E-Mail'
    ]
  },
  {
    id: 'domisili',
    label: 'Alamat & Domisili',
    shortLabel: 'Alamat',
    icon: 'fa-map-marker-alt',
    accent: '#0284c7',
    bg: '#f0f9ff',
    keys: [
      'NOMOR KK', 'DOMISILI', 'STATUS TEMPAT TINGGAL SISWA',
      'ALAMAT ASAL SESUAI KK TERAKHIR', 'TRANSPORTASI KE SEKOLAH',
      'JARAK TEMPAT TINGGAL - MADRASAH/SEKOLAH', 'WAKTU TEMPUH'
    ]
  },
  {
    id: 'ayah',
    label: 'Data Ayah Kandung',
    shortLabel: 'Data Ayah',
    icon: 'fa-male',
    accent: '#2563eb',
    bg: '#eff6ff',
    keys: [
      'NAMA AYAH KANDUNG', 'NIK AYAH KANDUNG', 'TTL AYAH KANDUNG',
      'STATUS AYAH KANDUNG', 'PENDIDIKAN TERAKHIR AYAH KANDUNG',
      'PEKERJAAN AYAH KANDUNG', 'PENGHASILAN RATA-RATA PER BULAN AYAH KANDUNG',
      'NOMOR TELEPON AYAH KANDUNG', 'ALAMAT AYAH KANDUNG'
    ],
    matchKeyword: (k) => k.includes('AYAH')
  },
  {
    id: 'ibu',
    label: 'Data Ibu Kandung',
    shortLabel: 'Data Ibu',
    icon: 'fa-female',
    accent: '#db2777',
    bg: '#fdf2f8',
    keys: [
      'NAMA IBU KANDUNG', 'NIK IBU KANDUNG', 'TTL IBU', 'TTL IBU KANDUNG',
      'STATUS IBU KANDUNG', 'PENDIDIKAN TERAKHIR IBU KANDUNG',
      'PEKERJAAN IBU KANDUNG', 'PENGHASILAN RATA-RATA PER BULAN IBU KANDUNG',
      'NOMOR TELEPON IBU KANDUNG', 'ALAMAT IBU KANDUNG'
    ],
    matchKeyword: (k) => k.includes('IBU')
  },
  {
    id: 'wali',
    label: 'Data Wali',
    shortLabel: 'Data Wali',
    icon: 'fa-user-shield',
    accent: '#7c3aed',
    bg: '#f5f3ff',
    keys: [
      'NAMA WALI', 'NIK WALI', 'TTL WALI', 'STATUS WALI',
      'PENDIDIKAN TERAKHIR WALI', 'PEKERJAAN WALI',
      'PENGHASILAN RATA-RATA PER BULAN WALI', 'NOMOR TELEPON WALI', 'ALAMAT WALI'
    ],
    matchKeyword: (k) => k.includes('WALI')
  },
  {
    id: 'akademik',
    label: 'Akademik, Kelas & Rombel',
    shortLabel: 'Akademik',
    icon: 'fa-graduation-cap',
    accent: '#d97706',
    bg: '#fffbeb',
    keys: [
      'TAHUN AJARAN', 'ROMBEL', 'DITERIMA DI MTs KELAS', 'TANGGAL MASUK MTs/SMP',
      'TAHUN BUKU INDUK',
      'TA KELAS 7', 'ROMBEL KELAS 7', 'TA MUTASI KELAS 7',
      'TA KELAS 8', 'ROMBEL KELAS 8', 'TA MUTASI KELAS 8',
      'TA KELAS 9', 'ROMBEL KELAS 9',
      'IJAZAH', 'NO. SERI IJAZAH MTs'
    ],
    matchKeyword: (k) => k.includes('ROMBEL') || k.includes('KELAS') || k.includes('IJAZAH MTS')
  },
  {
    id: 'sekolah_mutasi',
    label: 'Sekolah Asal, Mutasi & Lanjutan',
    shortLabel: 'Sekolah & Mutasi',
    icon: 'fa-school',
    accent: '#0d9488',
    bg: '#f0fdfa',
    keys: [
      'SD/MI', 'NPSN SD/MI', 'ALAMAT SD/MI', 'TAHUN LULUS SD/MI', 'NO SERI IJAZAH SD/MI',
      'SMP/MTs SEBELUMNYA', 'NPSN/NSS/NSM SMP/MTs SEBELUMNYA',
      'NOMOR SURAT MUTASI MASUK', 'TANGGAL MUTASI MASUK',
      'TANGGAL MUTASI KELUAR', 'NOMOR SURAT MUTASI KELUAR',
      'SMP/MTs TUJUAN', 'NPSN/NSM SMP/MTs TUJUAN', 'TANGGAL KELUAR',
      'SMA/MA/SMK/MAK LANJUTAN', 'NPSN SMA/MA/SMK/MAK LANJUTAN'
    ],
    matchKeyword: (k) => k.includes('MUTASI') || k.includes('SD/MI') || k.includes('SEKOLAH') || k.includes('SMA')
  },
  {
    id: 'foto_lainnya',
    label: 'Foto & Data Lainnya',
    shortLabel: 'Foto & Lainnya',
    icon: 'fa-images',
    accent: '#475569',
    bg: '#f8fafc',
    keys: ['LINK FOTO TERBARU', 'LINK URL FOTO 1', 'LINK URL FOTO 2']
  }
];

// ===== CETAK KARTU PELAJAR MODAL =====
function PrintKartuPelajarModal({
  allData,
  onClose,
}: {
  allData: Siswa[];
  onClose: () => void;
}) {
  const [mode, setMode] = useState<'angkatan' | 'kelas' | 'manual'>('kelas');
  const [tingkat, setTingkat] = useState<string>('7');
  const [rombel, setRombel] = useState<string>('');
  const [manualSearch, setManualSearch] = useState<string>('');
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const activeData = allData.filter(s => ['aktif'].includes(s.status.toLowerCase().trim()) && s.isLatest);
  const uniqueRombels = Array.from(new Set(activeData.map(s => s.rombel))).filter(Boolean).sort();

  useEffect(() => {
    if (uniqueRombels.length > 0 && !rombel) setRombel(uniqueRombels[0]);
  }, [uniqueRombels]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setShowDropdown(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filteredStudents = activeData.filter(s =>
    s.nama.toLowerCase().includes(manualSearch.toLowerCase()) ||
    (s.nis || '').includes(manualSearch) ||
    s.rombel.toLowerCase().includes(manualSearch.toLowerCase())
  ).sort((a, b) => a.nama.localeCompare(b.nama));

  const selectedStudentObjects = activeData.filter(s => selectedStudents.includes(s.nis || s.nama));

  const toggleStudent = (key: string) => {
    setSelectedStudents(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);
  };

  const wrapText = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) => {
    const words = text.split(' ');
    let line = '';
    let currentY = y;
    for (let n = 0; n < words.length; n++) {
      const testLine = line + words[n] + ' ';
      if (ctx.measureText(testLine).width > maxWidth && n > 0) {
        ctx.fillText(line, x, currentY);
        line = words[n] + ' ';
        currentY += lineHeight;
      } else { line = testLine; }
    }
    ctx.fillText(line, x, currentY);
    return currentY + lineHeight;
  };

  const handleGenerate = async () => {
    let targetStudents: Siswa[] = [];
    if (mode === 'angkatan') targetStudents = activeData.filter(s => s.rombel.startsWith(tingkat));
    else if (mode === 'kelas') targetStudents = activeData.filter(s => s.rombel === rombel);
    else targetStudents = selectedStudentObjects;

    if (targetStudents.length === 0) {
      Swal.fire({ icon: 'warning', title: 'Data Kosong', text: 'Tidak ada data siswa yang sesuai filter' });
      return;
    }

    setIsGenerating(true);
    setProgress(0);

    try {
      const zip = new JSZip();
      const folder = zip.folder(`Kartu_Pelajar_${mode}`);

      // Fix: encode space in filename
      const templateImg = new Image();
      templateImg.src = '/kartu-pelajar.png';
      await new Promise<void>((res, rej) => {
        templateImg.onload = () => res();
        templateImg.onerror = () => rej(new Error('Gagal memuat template kartu. Pastikan file "kartu pelajar.png" ada di folder public.'));
      });

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas tidak tersedia');

      canvas.width = 1011;
      canvas.height = 638;

      for (let i = 0; i < targetStudents.length; i++) {
        const student = targetStudents[i];
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(templateImg, 0, 0, canvas.width, canvas.height);

        ctx.fillStyle = '#000000';
        ctx.textBaseline = 'top';
        // leftX after colon
        const leftX = 490, maxWidth = 480, lineHeight = 30; // Reduced lineHeight for smaller font

        // Font size lowered to ~18px
        ctx.font = '700 19px Poppins, sans-serif'; 
        // Y coordinates for each field to perfectly align with fixed colons
        // Nama diturunkan 1px lagi (265 -> 266)
        wrapText(ctx, student.nama.toUpperCase(), leftX, 266, maxWidth, lineHeight);

        ctx.font = '500 18px Poppins, sans-serif';
        const jk = student.jenisKelamin?.toLowerCase().startsWith('l') ? 'LAKI-LAKI' : 'PEREMPUAN';
        
        // Identitas lain dinaikkan 1px lagi
        ctx.fillText(jk, leftX, 337);
        ctx.fillText(`${student.nis || '-'} / ${student.nisn || '-'}`, leftX, 375);
        ctx.fillText(`${student.tempatLahir || '-'}, ${student.tanggalLahir || '-'}`, leftX, 413);
        wrapText(ctx, student.alamat || '-', leftX, 451, maxWidth, lineHeight);

        // Draw Photo on the LEFT side
        if (student.foto) {
          try {
            const photoImg = new Image();
            photoImg.crossOrigin = 'Anonymous';
            photoImg.src = `/api/proxy-image?url=${encodeURIComponent(student.foto)}`;
            await Promise.race([
              new Promise<void>((res, rej) => {
                photoImg.onload = () => res();
                photoImg.onerror = () => rej(new Error('photo error'));
              }),
              new Promise<void>((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000))
            ]);
            // Geser kiri lagi & perbesar (x: 85 -> 65, size: 165x220 -> 180x240, y: 255 -> 250)
            ctx.drawImage(photoImg, 65, 250, 180, 240);
          } catch {
            // Skip photo silently if it fails or times out
          }
        }

        const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/png', 1.0));
        if (blob && folder) {
          const cleanName = student.nama.replace(/[^a-z0-9]/gi, '_');
          folder.file(`${student.rombel}_${student.nis || i}_${cleanName}.png`, blob);
        }
        setProgress(Math.round(((i + 1) / targetStudents.length) * 100));
      }

      const content = await zip.generateAsync({ type: 'blob' });
      saveAs(content, `Kartu_Pelajar_${mode}.zip`);
      Swal.fire({ icon: 'success', title: 'Berhasil!', text: `${targetStudents.length} Kartu Pelajar berhasil diunduh.` });
      onClose();
    } catch (e: any) {
      Swal.fire({ icon: 'error', title: 'Gagal', text: e.message || 'Terjadi kesalahan saat generate kartu.' });
    } finally {
      setIsGenerating(false);
    }
  };

  const modeOptions = [
    { value: 'kelas', icon: 'fa-chalkboard', label: 'Per Kelas', desc: 'Pilih rombel' },
    { value: 'angkatan', icon: 'fa-layer-group', label: 'Per Angkatan', desc: 'Semua 7/8/9' },
    { value: 'manual', icon: 'fa-user-check', label: 'Pilih Siswa', desc: 'Satu per satu' },
  ];

  return (
    <div className={styles.modalOverlay} onClick={!isGenerating ? onClose : undefined}>
      <div className={styles.modalCard} style={{ maxWidth: '520px', borderRadius: '16px', overflow: 'hidden', padding: 0 }} onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div style={{ background: 'linear-gradient(135deg, #1a6b3c 0%, #2d9e5f 100%)', padding: '20px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '42px', height: '42px', background: 'rgba(255,255,255,0.2)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <i className="fas fa-id-card" style={{ color: 'white', fontSize: '19px' }}></i>
            </div>
            <div>
              <h2 style={{ margin: 0, color: 'white', fontSize: '1.05rem', fontWeight: 700 }}>Cetak Kartu Pelajar</h2>
              <p style={{ margin: 0, color: 'rgba(255,255,255,0.7)', fontSize: '0.78rem' }}>Generate & unduh dalam format PNG (.zip)</p>
            </div>
          </div>
          {!isGenerating && (
            <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: 'white', width: '34px', height: '34px', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '14px' }}>
              <i className="fas fa-times"></i>
            </button>
          )}
        </div>

        {/* Body */}
        <div style={{ padding: '22px', background: '#f8fafc' }}>

          {/* Mode Tabs */}
          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', marginBottom: '10px', fontWeight: 600, fontSize: '0.78rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Mode Cetak</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
              {modeOptions.map(opt => (
                <button key={opt.value} disabled={isGenerating} onClick={() => setMode(opt.value as any)}
                  style={{ padding: '12px 8px', border: `2px solid ${mode === opt.value ? '#1a6b3c' : '#e2e8f0'}`, borderRadius: '12px', cursor: 'pointer',
                    background: mode === opt.value ? '#f0fdf4' : 'white', transition: 'all 0.15s', textAlign: 'center' }}>
                  <i className={`fas ${opt.icon}`} style={{ color: mode === opt.value ? '#1a6b3c' : '#94a3b8', fontSize: '20px', display: 'block', marginBottom: '6px' }}></i>
                  <span style={{ display: 'block', fontWeight: 700, fontSize: '0.82rem', color: mode === opt.value ? '#1a6b3c' : '#374151' }}>{opt.label}</span>
                  <span style={{ display: 'block', fontSize: '0.72rem', color: '#94a3b8', marginTop: '2px' }}>{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Per Angkatan */}
          {mode === 'angkatan' && (
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', marginBottom: '8px', fontWeight: 600, fontSize: '0.85rem', color: '#374151' }}>Tingkat Kelas</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                {['7', '8', '9'].map(t => (
                  <button key={t} onClick={() => setTingkat(t)} disabled={isGenerating}
                    style={{ flex: 1, padding: '10px', border: '2px solid', borderRadius: '10px', cursor: 'pointer', fontWeight: 600,
                      borderColor: tingkat === t ? '#1a6b3c' : '#e2e8f0',
                      background: tingkat === t ? '#1a6b3c' : 'white',
                      color: tingkat === t ? 'white' : '#374151', transition: 'all 0.15s' }}>
                    Kelas {t}
                  </button>
                ))}
              </div>
              <p style={{ margin: '8px 0 0', fontSize: '0.78rem', color: '#0284c7', background: '#e0f2fe', padding: '8px 12px', borderRadius: '8px' }}>
                <i className="fas fa-info-circle" style={{ marginRight: '5px' }}></i>
                {activeData.filter(s => s.rombel.startsWith(tingkat)).length} siswa aktif akan digenerate
              </p>
            </div>
          )}

          {/* Per Kelas */}
          {mode === 'kelas' && (
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', marginBottom: '8px', fontWeight: 600, fontSize: '0.85rem', color: '#374151' }}>Pilih Kelas / Rombel</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '6px', maxHeight: '110px', overflowY: 'auto' }}>
                {uniqueRombels.map(r => (
                  <button key={r} onClick={() => setRombel(r)} disabled={isGenerating}
                    style={{ padding: '8px 4px', border: '2px solid', borderRadius: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '0.82rem',
                      borderColor: rombel === r ? '#1a6b3c' : '#e2e8f0',
                      background: rombel === r ? '#1a6b3c' : 'white',
                      color: rombel === r ? 'white' : '#374151', transition: 'all 0.15s' }}>
                    {r}
                  </button>
                ))}
              </div>
              {rombel && (
                <p style={{ margin: '8px 0 0', fontSize: '0.78rem', color: '#0284c7', background: '#e0f2fe', padding: '8px 12px', borderRadius: '8px' }}>
                  <i className="fas fa-info-circle" style={{ marginRight: '5px' }}></i>
                  {activeData.filter(s => s.rombel === rombel).length} siswa aktif di kelas {rombel}
                </p>
              )}
            </div>
          )}

          {/* Manual Searchable */}
          {mode === 'manual' && (
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', marginBottom: '8px', fontWeight: 600, fontSize: '0.85rem', color: '#374151' }}>Cari & Pilih Siswa</label>
              <div ref={dropdownRef} style={{ position: 'relative' }}>
                <div style={{ position: 'relative' }}>
                  <i className="fas fa-search" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8', fontSize: '13px' }}></i>
                  <input type="text" value={manualSearch}
                    onChange={e => { setManualSearch(e.target.value); setShowDropdown(true); }}
                    onFocus={() => setShowDropdown(true)}
                    placeholder="Ketik nama, NIS, atau kelas..."
                    disabled={isGenerating}
                    style={{ width: '100%', padding: '10px 12px 10px 36px', border: '2px solid #e2e8f0', borderRadius: '10px', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box', background: 'white' }}
                  />
                </div>
                {showDropdown && (
                  <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 50, background: 'white', border: '2px solid #e2e8f0', borderRadius: '10px', maxHeight: '210px', overflowY: 'auto', boxShadow: '0 8px 24px rgba(0,0,0,0.12)', marginTop: '4px' }}>
                    {filteredStudents.length === 0 ? (
                      <div style={{ padding: '14px', textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem' }}>Tidak ada siswa ditemukan</div>
                    ) : filteredStudents.slice(0, 60).map(s => {
                      const key = s.nis || s.nama;
                      const isSel = selectedStudents.includes(key);
                      return (
                        <div key={key} onClick={() => toggleStudent(key)}
                          style={{ padding: '9px 14px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '10px', background: isSel ? '#f0fdf4' : 'white', borderBottom: '1px solid #f1f5f9', transition: 'background 0.1s' }}>
                          <div style={{ width: '18px', height: '18px', borderRadius: '5px', border: `2px solid ${isSel ? '#1a6b3c' : '#cbd5e1'}`, background: isSel ? '#1a6b3c' : 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            {isSel && <i className="fas fa-check" style={{ color: 'white', fontSize: '9px' }}></i>}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: '0.85rem', color: '#1e293b' }}>{s.nama}</div>
                            <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{s.rombel} • NIS: {s.nis || '-'}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              {selectedStudents.length > 0 && (
                <div style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '6px', maxHeight: '80px', overflowY: 'auto' }}>
                  {selectedStudentObjects.map(s => {
                    const key = s.nis || s.nama;
                    return (
                      <div key={key} style={{ display: 'flex', alignItems: 'center', gap: '5px', background: '#1a6b3c', color: 'white', padding: '4px 8px 4px 10px', borderRadius: '20px', fontSize: '0.78rem', fontWeight: 600 }}>
                        {s.nama.split(' ').slice(0, 2).join(' ')}
                        <button onClick={() => toggleStudent(key)} style={{ background: 'rgba(255,255,255,0.25)', border: 'none', color: 'white', width: '16px', height: '16px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, fontSize: '9px', flexShrink: 0 }}>✕</button>
                      </div>
                    );
                  })}
                </div>
              )}
              <p style={{ margin: '8px 0 0', fontSize: '0.78rem', color: selectedStudents.length > 0 ? '#1a6b3c' : '#94a3b8', fontWeight: selectedStudents.length > 0 ? 600 : 400 }}>
                {selectedStudents.length === 0 ? 'Belum ada siswa yang dipilih' : `✓ ${selectedStudents.length} siswa dipilih`}
              </p>
            </div>
          )}

          {/* Progress */}
          {isGenerating && (
            <div style={{ marginBottom: '16px', background: 'white', padding: '14px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span style={{ fontWeight: 600, fontSize: '0.84rem', color: '#374151' }}>Sedang memproses...</span>
                <span style={{ fontWeight: 700, color: '#1a6b3c' }}>{progress}%</span>
              </div>
              <div style={{ width: '100%', height: '8px', backgroundColor: '#e2e8f0', borderRadius: '100px', overflow: 'hidden' }}>
                <div style={{ width: `${progress}%`, height: '100%', background: 'linear-gradient(90deg, #1a6b3c, #2d9e5f)', borderRadius: '100px', transition: 'width 0.2s' }}></div>
              </div>
              <p style={{ fontSize: '0.74rem', color: '#94a3b8', margin: '6px 0 0' }}>Jangan tutup halaman ini...</p>
            </div>
          )}

          {/* Footer */}
          <div style={{ display: 'flex', gap: '10px' }}>
            <button onClick={onClose} disabled={isGenerating}
              style={{ flex: 1, padding: '11px', border: '2px solid #e2e8f0', borderRadius: '10px', background: 'white', color: '#374151', fontWeight: 600, cursor: 'pointer', fontSize: '0.9rem' }}>
              Batal
            </button>
            <button onClick={handleGenerate} disabled={isGenerating}
              style={{ flex: 2, padding: '11px', border: 'none', borderRadius: '10px', background: isGenerating ? '#94a3b8' : 'linear-gradient(135deg, #1a6b3c, #2d9e5f)', color: 'white', fontWeight: 700, cursor: isGenerating ? 'not-allowed' : 'pointer', fontSize: '0.9rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
              {isGenerating ? <><i className="fas fa-spinner fa-spin"></i> Memproses...</> : <><i className="fas fa-download"></i> Unduh Kartu (.zip)</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SiswaPage() {
  const [data, setData] = useState<Siswa[]>([]);

  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedSiswa, setSelectedSiswa] = useState<Siswa | null>(null);
  const [editingSiswa, setEditingSiswa] = useState<Siswa | null>(null);
  const [editMetadata, setEditMetadata] = useState<Record<string, string>>({});
  const [editSearchField, setEditSearchField] = useState('');
  const [editActiveSection, setEditActiveSection] = useState<string>('semua');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [selectedTahun, setSelectedTahun] = useState<string>('Semua');
  const [selectedTingkat, setSelectedTingkat] = useState<string>('Semua');
  const [selectedRombel, setSelectedRombel] = useState<string>('Semua');
  const [selectedDomisili, setSelectedDomisili] = useState<string>('Semua');
  const [selectedAsalSekolah, setSelectedAsalSekolah] = useState<string>('Semua');
  const [selectedMutasi, setSelectedMutasi] = useState<string>('Semua');
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [showPresensiModal, setShowPresensiModal] = useState(false);
  const [showMutasiModal, setShowMutasiModal] = useState(false);
  const [showKartuPelajarModal, setShowKartuPelajarModal] = useState(false);
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    const storedUser = localStorage.getItem('keren_user_data');
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    }
  }, []);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const res = await fetch('/api/siswa');
        const result = await res.json();
        if (result.success) {
          setData(result.data);
          const tahunList = Array.from(new Set(result.data.map((s: Siswa) => s.tahunAjaran).filter(Boolean))) as string[];
          if (tahunList.length > 0) {
            tahunList.sort((a, b) => b.localeCompare(a));
            setSelectedTahun(tahunList[0]);
          }
        } else {
          setError(result.error);
        }
      } catch (err) {
        setError('Gagal memuat data. Periksa koneksi internet Anda.');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const handleEditClick = (siswa: Siswa) => {
    setEditingSiswa(siswa);
    const existing = siswa.rawMetadata ? { ...siswa.rawMetadata } : {};
    
    // Tambahkan key standar yang belum ada agar form-nya lengkap
    STANDARD_KEYS.forEach(key => {
      if (!(key in existing)) {
        existing[key] = '';
      }
    });
    
    setEditMetadata(existing);
    setEditSearchField('');
    setEditActiveSection('semua');
  };

  const handleSaveEdit = async () => {
    if (!editingSiswa?.supabaseId) {
      Swal.fire({ icon: 'error', title: 'Oops...', text: 'Data siswa ini tidak memiliki ID Supabase valid.' });
      return;
    }

    setIsSavingEdit(true);
    try {
      const res = await fetch('/api/siswa/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supabaseId: editingSiswa.supabaseId,
          rawMetadata: editMetadata,
          nama: editMetadata['NAMA'] || editingSiswa.nama,
          nis: editMetadata['ID SISWA'] || editingSiswa.nis
        })
      });
      const result = await res.json();
      if (result.success) {
        await Swal.fire({ icon: 'success', title: 'Berhasil!', text: 'Data siswa berhasil diperbarui!' });
        setEditingSiswa(null);
        window.location.reload();
      } else {
        Swal.fire({ icon: 'error', title: 'Gagal', text: result.error });
      }
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error', text: 'Gagal menyimpan perubahan.' });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const uniqueTahun = Array.from(new Set(data.map(s => s.tahunAjaran).filter(Boolean))).sort((a, b) => b.localeCompare(a));

  const uniqueRombel = Array.from(new Set(
    data.filter(s => 
      (selectedTahun === 'Semua' ? s.isLatest : s.tahunAjaran === selectedTahun) && 
      (selectedTingkat === 'Semua' ? true : s.rombel.startsWith(selectedTingkat))
    ).map(s => (s.rombel || '').trim()).filter(Boolean)
  )).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const uniqueDomisili = Array.from(new Set(
    data.filter(s => selectedTahun === 'Semua' ? s.isLatest : s.tahunAjaran === selectedTahun)
        .map(s => (s.domisili || '').trim()).filter(Boolean)
  )).sort((a, b) => a.localeCompare(b));

  const uniqueAsalSekolah = Array.from(new Set(
    data.filter(s => selectedTahun === 'Semua' ? s.isLatest : s.tahunAjaran === selectedTahun)
        .map(s => (s.rawMetadata?.['SD/MI'] || s.rawMetadata?.['ASAL SEKOLAH'] || '').trim()).filter(Boolean)
  )).sort((a, b) => a.localeCompare(b));

  const filteredData = data.filter(s => {
    const matchSearch = s.nama.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        s.nisn.includes(searchTerm) ||
                        s.rombel.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        (s.domisili || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchTahun = selectedTahun === 'Semua' ? s.isLatest : s.tahunAjaran === selectedTahun;
    const matchTingkat = selectedTingkat === 'Semua' ? true : s.rombel.startsWith(selectedTingkat);
    const matchRombel = selectedRombel === 'Semua' ? true : (s.rombel || '').trim() === selectedRombel;
    const matchDomisili = selectedDomisili === 'Semua' ? true : (s.domisili || '').trim() === selectedDomisili;
    const asalSekolah = (s.rawMetadata?.['SD/MI'] || s.rawMetadata?.['ASAL SEKOLAH'] || '').trim();
    const matchAsalSekolah = selectedAsalSekolah === 'Semua' ? true : asalSekolah.toLowerCase().includes(selectedAsalSekolah.toLowerCase());
    const isSiswaMutasi = Boolean(
      s.isMutasiMasuk ||
      (s.rawMetadata?.['TANGGAL MUTASI MASUK'] || '').trim() ||
      (s.rawMetadata?.['NOMOR SURAT MUTASI MASUK'] || '').trim() ||
      (s.rawMetadata?.['TA MUTASI KELAS 7'] || '').trim() ||
      (s.rawMetadata?.['TA MUTASI KELAS 8'] || '').trim() ||
      (s.rawMetadata?.['SMP/MTs SEBELUMNYA'] || '').trim()
    );
    const matchMutasi = selectedMutasi === 'Semua' ? true : selectedMutasi === 'Mutasi' ? isSiswaMutasi : !isSiswaMutasi;
    return matchSearch && matchTahun && matchTingkat && matchRombel && matchDomisili && matchAsalSekolah && matchMutasi;
  });

  filteredData.sort((a, b) => {
    const rombelA = (a.rombel || '').trim();
    const rombelB = (b.rombel || '').trim();
    if (rombelA !== rombelB) {
      return rombelA.localeCompare(rombelB, undefined, { numeric: true });
    }
    return (a.nama || '').localeCompare(b.nama || '');
  });

  const statsData = data.filter(s => selectedTahun === 'Semua' ? s.isLatest : s.tahunAjaran === selectedTahun);
  const activeData = statsData.filter(s => ['aktif'].includes(s.status.toLowerCase().trim()));
  const nonActiveData = statsData.filter(s => !['aktif'].includes(s.status.toLowerCase().trim()) && s.status.trim() !== '');

  const totalSiswa = activeData.length;
  const totalLaki = activeData.filter(s => s.jenisKelamin.toLowerCase().includes('laki')).length;
  const totalPr = activeData.filter(s => s.jenisKelamin.toLowerCase().includes('perempuan')).length;

  const totalKelas7Aktif = activeData.filter(s => s.rombel.startsWith('7')).length;
  const totalKelas8Aktif = activeData.filter(s => s.rombel.startsWith('8')).length;
  const totalKelas9Aktif = activeData.filter(s => s.rombel.startsWith('9')).length;

  const totalKelas7Non = nonActiveData.filter(s => s.rombel.startsWith('7')).length;
  const totalKelas8Non = nonActiveData.filter(s => s.rombel.startsWith('8')).length;
  const totalKelas9Non = nonActiveData.filter(s => s.rombel.startsWith('9')).length;

  const totalMutasi = activeData.filter(s => Boolean(
    s.isMutasiMasuk ||
    (s.rawMetadata?.['TANGGAL MUTASI MASUK'] || '').trim() ||
    (s.rawMetadata?.['NOMOR SURAT MUTASI MASUK'] || '').trim() ||
    (s.rawMetadata?.['TA MUTASI KELAS 7'] || '').trim() ||
    (s.rawMetadata?.['TA MUTASI KELAS 8'] || '').trim() ||
    (s.rawMetadata?.['SMP/MTs SEBELUMNYA'] || '').trim()
  )).length;

  const totalPages = Math.ceil(filteredData.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const currentData = filteredData.slice(startIndex, startIndex + itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedTahun, selectedTingkat, selectedMutasi]);

  const handleExportExcel = () => {
    const sortedData = [...filteredData].sort((a, b) => {
      const rombelA = (a.rombel || '').trim();
      const rombelB = (b.rombel || '').trim();
      const rombelComp = rombelA.localeCompare(rombelB, undefined, { numeric: true });
      if (rombelComp !== 0) return rombelComp;
      return (a.nama || '').localeCompare(b.nama || '', 'id');
    });
    const dataToExport = sortedData.map((s, index) => ({
      'No': index + 1,
      'NIS': s.nis,
      'NISN': s.nisn,
      'NISM': s.nism,
      'NIK': s.nik,
      'Nama Lengkap': s.nama,
      'Jenis Kelamin': s.jenisKelamin,
      'Tempat Lahir': s.tempatLahir,
      'Tanggal Lahir': s.tanggalLahir,
      'Rombel/Kelas': s.rombel,
      'Asal Sekolah': s.rawMetadata?.['SD/MI'] || s.rawMetadata?.['ASAL SEKOLAH'] || '',
      'Jenis Masuk': (s.isMutasiMasuk || (s.rawMetadata?.['TANGGAL MUTASI MASUK'] || '').trim() || (s.rawMetadata?.['NOMOR SURAT MUTASI MASUK'] || '').trim()) ? 'Mutasi Masuk' : 'Reguler',
      'Tgl Mutasi Masuk': s.rawMetadata?.['TANGGAL MUTASI MASUK'] || s.tanggalMutasiMasuk || '',
      'No. Surat Mutasi': s.rawMetadata?.['NOMOR SURAT MUTASI MASUK'] || s.nomorSuratMutasiMasuk || '',
      'Sekolah Sebelumnya': s.rawMetadata?.['SMP/MTs SEBELUMNYA'] || s.sekolahSebelumnya || '',
      'Status': s.status,
      'Tahun Ajaran': s.tahunAjaran,
      'Domisili': s.domisili,
      'Alamat': s.alamat,
      'Nama Ayah': s.namaAyah,
            'NIK Ayah': s.rawMetadata?.['NIK AYAH KANDUNG'] || '',
            'TTL Ayah': s.rawMetadata?.['TTL AYAH KANDUNG'] || '',
      'Pekerjaan Ayah': s.pekerjaanAyah,
      'Nama Ibu': s.namaIbu,
            'NIK Ibu': s.rawMetadata?.['NIK IBU KANDUNG'] || '',
            'TTL Ibu': s.rawMetadata?.['TTL IBU'] || '',
      'Pekerjaan Ibu': s.pekerjaanIbu,
      'No. HP / WA': s.noHp
    }));

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Data Siswa');
    worksheet['!cols'] = [
      { wch: 5 }, { wch: 15 }, { wch: 15 }, { wch: 20 }, { wch: 35 },
      { wch: 15 }, { wch: 20 }, { wch: 15 }, { wch: 12 }, { wch: 30 },
      { wch: 15 }, { wch: 15 }, { wch: 20 }, { wch: 40 },
      { wch: 25 }, { wch: 20 }, { wch: 25 }, { wch: 20 }, { wch: 18 }
    ];
    const safeTahun = selectedTahun === 'Semua' ? 'All' : selectedTahun.replace(/[/\\?%*:|"<>]/g, '-');
    const safeTingkat = selectedTingkat !== 'Semua' ? `_Tingkat_${selectedTingkat}` : '';
    const safeRombel = (selectedRombel && selectedRombel !== 'Semua') ? `_Kelas_${selectedRombel}` : '';
    XLSX.writeFile(workbook, `Data_Siswa_${safeTahun}${safeTingkat}${safeRombel}.xlsx`);
  };

  

const handleExportMissingNisnNik = () => {
    const missingData = filteredData.filter(s => !s.nisn || s.nisn.trim() === '' || !s.nik || s.nik.trim() === '');
    if (missingData.length === 0) {
      Swal.fire({ icon: 'info', title: 'Data Lengkap', text: 'Tidak ada siswa dengan NISN atau NIK kosong pada filter saat ini.' });
      return;
    }

    let rowsHtml = '';
    missingData.forEach((s, i) => {
      rowsHtml += `
        <tr>
          <td>${i + 1}</td>
          <td style="text-align: left; padding-left: 8px; font-weight: bold;">${s.nama}</td>
          <td>${s.rombel}</td>
          <td>${s.nis || '-'}</td>
          <td style="color: #ef4444; font-weight: bold;">${s.nisn || 'KOSONG'}</td>
          <td style="color: #ef4444; font-weight: bold;">${s.nik || 'KOSONG'}</td>
          <td style="text-align: left; padding-left: 8px;">${s.tempatLahir}, ${s.tanggalLahir}</td>
          <td style="text-align: left; padding-left: 8px;">${s.namaIbu}</td>
          <td>${s.status}</td>
        </tr>
      `;
    });

    const printHtml = `
      <html>
      <head>
        <title>Daftar Siswa NISN/NIK Kosong</title>
        <style>
          @page { size: 215mm 330mm portrait; margin: 15mm; }
          body { font-family: 'Arial', sans-serif; font-size: 10pt; margin: 0; padding: 0; }
          .header { text-align: center; margin-bottom: 20px; }
          .header h2 { margin: 0 0 5px 0; font-size: 14pt; font-weight: bold; text-transform: uppercase; }
          .header p { margin: 0; font-size: 10pt; color: #333; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; }
          th, td { border: 1px solid black; padding: 6px; text-align: center; font-size: 9pt; vertical-align: middle; }
          th { font-weight: bold; background-color: #f1f5f9; text-transform: uppercase; }
          @media print { body { -webkit-print-color-adjust: exact; } }
        </style>
      </head>
      <body>
        <div class="header">
          <h2>DAFTAR SISWA DENGAN NISN/NIK KOSONG</h2>
          <p>Filter Tahun Ajaran: ${selectedTahun === 'Semua' ? 'Semua Tahun' : selectedTahun} | Filter Kelas: ${selectedTingkat === 'Semua' ? 'Semua' : selectedTingkat} - ${selectedRombel === 'Semua' ? 'Semua' : selectedRombel}</p>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width: 30px;">No</th>
              <th>Nama Siswa</th>
              <th style="width: 60px;">Kelas</th>
              <th>ID Siswa</th>
              <th>NISN</th>
              <th>NIK</th>
              <th>Tempat, Tgl Lahir</th>
              <th>Nama Ibu</th>
              <th style="width: 60px;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </body>
      </html>
    `;

    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    document.body.appendChild(iframe);
    
    const iframeDoc = iframe.contentWindow?.document;
    if (iframeDoc) {
      iframeDoc.write(printHtml);
      iframeDoc.close();
      
      iframe.contentWindow?.focus();
      setTimeout(() => {
        iframe.contentWindow?.print();
        setTimeout(() => {
          document.body.removeChild(iframe);
        }, 1000);
      }, 500);
    }
  };

  return (
    <div className={styles.container}>
      {/* Print Modal */}
      {showPresensiModal && (
        <PrintPresensiModal allData={data} onClose={() => setShowPresensiModal(false)} />
      )}

      {/* Print Kartu Pelajar Modal */}
      {showKartuPelajarModal && (
        <PrintKartuPelajarModal allData={data} onClose={() => setShowKartuPelajarModal(false)} />
      )}

      {showMutasiModal && (
        <TambahMutasiModal
          allData={data}
          onClose={() => setShowMutasiModal(false)}
          onSuccess={() => {
            // Refresh data setelah simpan
            fetch('/api/siswa').then(r => r.json()).then(result => {
              if (result.success) setData(result.data);
            });
          }}
        />
      )}
      {showPrintModal && (
        <PrintSiswaModal allData={data} onClose={() => setShowPrintModal(false)} />
      )}

      {selectedSiswa && (
        <div className={styles.modalOverlay} onClick={() => setSelectedSiswa(null)}>
          <div className={styles.modalCard} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2><i className="fas fa-id-card"></i> Detail Siswa</h2>
              <button className={styles.closeBtn} onClick={() => setSelectedSiswa(null)}>
                <i className="fas fa-times"></i>
              </button>
            </div>
            <div className={styles.modalBody}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                <div className={styles.modalPhotoFrame}>
                  {selectedSiswa.foto ? (
                    <img src={selectedSiswa.foto.replace('=w200-h200', '=w400-h600')} alt="Profile" className={styles.modalPhoto} />
                  ) : (
                    <div style={{ fontSize: '4rem', fontWeight: 700, color: '#94a3b8' }}>
                      {selectedSiswa.nama.charAt(0).toUpperCase() || 'U'}
                    </div>
                  )}
                </div>
                {selectedSiswa.foto && (
                  <a 
                    href={selectedSiswa.foto.replace('=w200-h200', '=s2000')} 
                    target="_blank" 
                    rel="noopener noreferrer" 
                    style={{ 
                      fontSize: '0.8rem', 
                      color: '#3b82f6', 
                      textDecoration: 'none', 
                      background: '#eff6ff', 
                      padding: '6px 12px', 
                      borderRadius: '6px', 
                      fontWeight: 600,
                      border: '1px solid #bfdbfe',
                      textAlign: 'center',
                      display: 'block',
                      width: '150px'
                    }}
                  >
                    <i className="fas fa-external-link-alt"></i> Buka Foto
                  </a>
                )}
              </div>
              <div className={styles.modalInfo}>
                <div className={`${styles.infoGroup} ${styles.infoFull}`}>
                  <span className={styles.infoLabel}>Nama Lengkap</span>
                  <div className={styles.infoValue}>{selectedSiswa.nama || '-'}</div>
                </div>
                <div className={styles.infoGroup}>
                  <span className={styles.infoLabel}>NISN</span>
                  <div className={styles.infoValue}>{selectedSiswa.nisn || '-'}</div>
                </div>
                <div className={styles.infoGroup}>
                  <span className={styles.infoLabel}>Rombel / Kelas</span>
                  <div className={styles.infoValue}>{selectedSiswa.rombel || '-'}</div>
                </div>
                <div className={styles.infoGroup}>
                  <span className={styles.infoLabel}>Status</span>
                  <div className={styles.infoValue}>
                    <span className={`${styles.badge} ${['aktif'].includes(selectedSiswa.status.toLowerCase().trim()) ? styles.badgeAktif : styles.badgeNon}`}>
                      {selectedSiswa.status || '-'}
                    </span>
                  </div>
                </div>
                <div className={styles.infoGroup}>
                  <span className={styles.infoLabel}>Jenis Kelamin</span>
                  <div className={styles.infoValue}>{selectedSiswa.jenisKelamin || '-'}</div>
                </div>
                <div className={styles.infoGroup}>
                  <span className={styles.infoLabel}>No. HP / WA (Ortu)</span>
                  <div className={styles.infoValue}><i className="fab fa-whatsapp" style={{ color: '#22c55e', marginRight: '6px' }}></i> {selectedSiswa.noHp || '-'}</div>
                </div>
                {Boolean(
                  selectedSiswa.isMutasiMasuk ||
                  (selectedSiswa.rawMetadata?.['TANGGAL MUTASI MASUK'] || '').trim() ||
                  (selectedSiswa.rawMetadata?.['NOMOR SURAT MUTASI MASUK'] || '').trim() ||
                  (selectedSiswa.rawMetadata?.['SMP/MTs SEBELUMNYA'] || '').trim()
                ) && (
                  <div className={`${styles.infoGroup} ${styles.infoFull}`} style={{ background: '#f0f9ff', padding: '12px 16px', borderRadius: '8px', border: '1px solid #bae6fd' }}>
                    <span className={styles.infoLabel} style={{ color: '#0369a1', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <i className="fas fa-exchange-alt"></i> Informasi Siswa Mutasi Masuk
                    </span>
                    <div className={styles.infoValue} style={{ fontSize: '0.85rem', color: '#1e293b', marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <div><strong>Tanggal Mutasi Masuk:</strong> {selectedSiswa.rawMetadata?.['TANGGAL MUTASI MASUK'] || selectedSiswa.tanggalMutasiMasuk || '-'}</div>
                      <div><strong>Nomor Surat Mutasi:</strong> {selectedSiswa.rawMetadata?.['NOMOR SURAT MUTASI MASUK'] || selectedSiswa.nomorSuratMutasiMasuk || '-'}</div>
                      <div><strong>Sekolah Sebelumnya:</strong> {selectedSiswa.rawMetadata?.['SMP/MTs SEBELUMNYA'] || selectedSiswa.rawMetadata?.['SEKOLAH SEBELUMNYA'] || selectedSiswa.sekolahSebelumnya || '-'}</div>
                    </div>
                  </div>
                )}
                <div className={`${styles.infoGroup} ${styles.infoFull}`}>
                  <span className={styles.infoLabel}>Nama Orang Tua</span>
                  <div className={styles.infoValue}>
                    Ayah: {selectedSiswa.namaAyah || '-'} <br/>
                    Ibu: {selectedSiswa.namaIbu || '-'}
                  </div>
                </div>
                <div className={`${styles.infoGroup} ${styles.infoFull}`}>
                  <span className={styles.infoLabel}>Domisili & Alamat</span>
                  <div className={styles.infoValue}>
                    <strong>{selectedSiswa.domisili || '-'}</strong> - {selectedSiswa.alamat || '-'}
                  </div>
                </div>
                <div className={styles.infoGroup}>
                  <span className={styles.infoLabel}>Tahun Ajaran</span>
                  <div className={styles.infoValue}>{selectedSiswa.tahunAjaran || '-'}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className={styles.stickyTop}>
        <div className={styles.header}>
          <div className={styles.title}>
            <div className={styles.titleIcon}>
              <i className="fas fa-users"></i>
            </div>
            Data Siswa
          </div>

          <div className={styles.actions} style={{ flexWrap: 'wrap' }}>
            <select
              className={styles.filterSelect}
              value={selectedTahun}
              onChange={(e) => setSelectedTahun(e.target.value)}
            >
              <option value="Semua">Semua Tahun Ajaran</option>
              {uniqueTahun.map(tahun => (
                <option key={tahun} value={tahun}>{tahun}</option>
              ))}
            </select>
            <select
              className={styles.filterSelect}
              value={selectedTingkat}
              onChange={(e) => { setSelectedTingkat(e.target.value); setSelectedRombel('Semua'); }}
            >
              <option value="Semua">Semua Tingkat</option>
              <option value="7">Tingkat 7</option>
              <option value="8">Tingkat 8</option>
              <option value="9">Tingkat 9</option>
            </select>
            <select
              className={styles.filterSelect}
              value={selectedRombel}
              onChange={(e) => setSelectedRombel(e.target.value)}
            >
              <option value="Semua">Semua Rombel</option>
              {uniqueRombel.map(r => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <select
              className={styles.filterSelect}
              value={selectedDomisili}
              onChange={(e) => setSelectedDomisili(e.target.value)}
            >
              <option value="Semua">Semua Domisili</option>
              {uniqueDomisili.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <select
              className={styles.filterSelect}
              value={selectedMutasi}
              onChange={(e) => setSelectedMutasi(e.target.value)}
              style={selectedMutasi !== 'Semua' ? { borderColor: '#0ea5e9', backgroundColor: '#f0f9ff', fontWeight: 600, color: '#0369a1' } : undefined}
            >
              <option value="Semua">Semua Jenis Masuk</option>
              <option value="Mutasi">🔄 Hanya Siswa Mutasi Masuk ({totalMutasi})</option>
              <option value="Reguler">Siswa Reguler (Bukan Mutasi)</option>
            </select>
            <div style={{ position: 'relative' }}>
              <input
                list="asalSekolahList"
                className={styles.filterSelect}
                placeholder="Semua Asal Sekolah"
                value={selectedAsalSekolah === 'Semua' ? '' : selectedAsalSekolah}
                onChange={(e) => setSelectedAsalSekolah(e.target.value || 'Semua')}
              />
              <datalist id="asalSekolahList">
                <option value="Semua">Semua Asal Sekolah</option>
                {uniqueAsalSekolah.map(a => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </div>
            <div className={styles.searchBox}>
              <i className={`fas fa-search ${styles.searchIcon}`}></i>
              <input
                type="text"
                placeholder="Cari nama, NISN, kelas, atau domisili..."
                className={styles.searchInput}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <button onClick={handleExportExcel} className="btn btn-gold" style={{ marginRight: '8px' }}>
              <i className="fas fa-file-excel"></i> Export Excel
            </button>
            <button onClick={handleExportMissingNisnNik} className="btn" style={{ marginRight: '8px', background: '#ef4444', color: 'white', borderColor: '#ef4444' }} title="Cetak data siswa yang NISN atau NIK nya kosong">
              <i className="fas fa-exclamation-triangle"></i> Cek Data Kosong
            </button>
            <button onClick={() => setShowPresensiModal(true)} className="btn btn-primary" style={{ background: "linear-gradient(135deg,#10b981,#059669)", borderColor: "#10b981", marginRight: "8px" }}>
              <i className="fas fa-calendar-check"></i> Cetak Absensi
            </button>
            <button onClick={() => setShowKartuPelajarModal(true)} className="btn btn-primary" style={{ background: "linear-gradient(135deg,#f59e0b,#d97706)", borderColor: "#f59e0b", marginRight: "8px" }}>
              <i className="fas fa-id-card"></i> Kartu Pelajar
            </button>
            <button onClick={() => setShowPrintModal(true)} className="btn btn-primary" style={{ background: 'linear-gradient(135deg,#7c3aed,#6d28d9)', borderColor: '#7c3aed', marginRight: "8px" }}>
              <i className="fas fa-print"></i> Cetak Daftar
            </button>
            <button onClick={() => setShowMutasiModal(true)} className="btn btn-primary" style={{ background: 'linear-gradient(135deg,#0ea5e9,#0284c7)', borderColor: '#0ea5e9' }}>
              <i className="fas fa-exchange-alt"></i> Data Mutasi
            </button>
          </div>
        </div>

        {!loading && !error && (
          <div className={styles.statsGrid}>
            <div className={styles.statCard} style={{ borderLeftColor: '#3b82f6' }}>
              <div className={styles.statIcon} style={{ color: '#3b82f6', background: '#eff6ff' }}>
                <i className="fas fa-user-graduate"></i>
              </div>
              <div className={styles.statInfo}>
                <span className={styles.statLabel}>Total Siswa Aktif</span>
                <span className={styles.statValue}>{totalSiswa}</span>
                <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '2px', lineHeight: '1.1', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <div>Kls 7: {totalKelas7Aktif} Aktif ({totalKelas7Non} Non)</div>
                  <div>Kls 8: {totalKelas8Aktif} Aktif ({totalKelas8Non} Non)</div>
                  <div>Kls 9: {totalKelas9Aktif} Aktif ({totalKelas9Non} Non)</div>
                </div>
              </div>
            </div>
            <div className={styles.statCard} style={{ borderLeftColor: '#10b981' }}>
              <div className={styles.statIcon} style={{ color: '#10b981', background: '#dcfce7' }}>
                <i className="fas fa-male"></i>
              </div>
              <div className={styles.statInfo}>
                <span className={styles.statLabel}>Laki-laki</span>
                <span className={styles.statValue}>{totalLaki}</span>
              </div>
            </div>
            <div className={styles.statCard} style={{ borderLeftColor: '#ec4899' }}>
              <div className={styles.statIcon} style={{ color: '#ec4899', background: '#fce7f3' }}>
                <i className="fas fa-female"></i>
              </div>
              <div className={styles.statInfo}>
                <span className={styles.statLabel}>Perempuan</span>
                <span className={styles.statValue}>{totalPr}</span>
              </div>
            </div>
            <div 
              className={styles.statCard} 
              style={{ 
                borderLeftColor: '#0ea5e9', 
                cursor: 'pointer',
                background: selectedMutasi === 'Mutasi' ? '#f0f9ff' : undefined,
                transition: 'all 0.2s ease'
              }}
              onClick={() => setSelectedMutasi(prev => prev === 'Mutasi' ? 'Semua' : 'Mutasi')}
              title="Klik untuk filter hanya siswa mutasi masuk"
            >
              <div className={styles.statIcon} style={{ color: '#0ea5e9', background: '#e0f2fe' }}>
                <i className="fas fa-exchange-alt"></i>
              </div>
              <div className={styles.statInfo}>
                <span className={styles.statLabel}>Mutasi Masuk</span>
                <span className={styles.statValue}>{totalMutasi}</span>
                <div style={{ fontSize: '0.7rem', color: selectedMutasi === 'Mutasi' ? '#0284c7' : '#64748b', fontWeight: selectedMutasi === 'Mutasi' ? 700 : 400 }}>
                  {selectedMutasi === 'Mutasi' ? '✓ Filter Aktif (Klik Reset)' : 'Klik untuk filter'}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className={styles.card}>
        {loading ? (
          <InlineLoading message="Memuat Data Siswa dari Database (Supabase)..." />
        ) : error ? (
          <div className={styles.loading} style={{ color: 'var(--danger)' }}>
            <i className="fas fa-exclamation-triangle" style={{ fontSize: '2rem' }}></i>
            <p>{error}</p>
          </div>
        ) : (
          <>
          <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Profil (Nama)</th>
                  <th>Status</th>
                  <th>ID Siswa</th>
                  <th>NISN</th>
                  <th>NISM</th>
                  <th>NIK</th>
                  <th>Tempat Lahir</th>
                  <th>Tanggal Lahir</th>
                  <th>Jenis Kelamin</th>
                  <th>Rombel</th>
                  <th>Asal Sekolah</th>
                  <th>Domisili</th>
                  <th>Alamat</th>
                  <th>Nama Ayah</th>
                  <th>Nama Ibu</th>
                  <th>No. WA</th>
                  <th>NRP</th>
                  <th>Tahun Ajaran</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {currentData.length > 0 ? (
                  currentData.map(siswa => (
                    <tr key={siswa.id}>
                      <td style={{ minWidth: '250px' }}>
                        <div className={styles.profileCell}>
                          {siswa.foto ? (
                            <img src={siswa.foto} alt="Profile" className={styles.avatar} style={{ objectFit: 'cover' }} />
                          ) : (
                            <div className={styles.avatar}>
                              {siswa.nama.charAt(0).toUpperCase() || 'U'}
                            </div>
                          )}
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span className={styles.nama}>{siswa.nama || '-'}</span>
                              {Boolean(
                                siswa.isMutasiMasuk ||
                                (siswa.rawMetadata?.['TANGGAL MUTASI MASUK'] || '').trim() ||
                                (siswa.rawMetadata?.['NOMOR SURAT MUTASI MASUK'] || '').trim() ||
                                (siswa.rawMetadata?.['TA MUTASI KELAS 7'] || '').trim() ||
                                (siswa.rawMetadata?.['TA MUTASI KELAS 8'] || '').trim() ||
                                (siswa.rawMetadata?.['SMP/MTs SEBELUMNYA'] || '').trim()
                              ) && (
                                <span 
                                  style={{
                                    fontSize: '0.68rem',
                                    padding: '2px 7px',
                                    borderRadius: '4px',
                                    fontWeight: 700,
                                    background: '#e0f2fe',
                                    color: '#0369a1',
                                    border: '1px solid #bae6fd',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    cursor: 'help'
                                  }}
                                  title={`Siswa Mutasi Masuk${siswa.rawMetadata?.['TANGGAL MUTASI MASUK'] ? ` • Tgl: ${siswa.rawMetadata['TANGGAL MUTASI MASUK']}` : ''}${siswa.rawMetadata?.['NOMOR SURAT MUTASI MASUK'] ? ` • No. Surat: ${siswa.rawMetadata['NOMOR SURAT MUTASI MASUK']}` : ''}`}
                                >
                                  <i className="fas fa-exchange-alt" style={{ fontSize: '0.65rem' }}></i> Mutasi Masuk
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`${styles.badge} ${['aktif'].includes(siswa.status.toLowerCase().trim()) ? styles.badgeAktif : styles.badgeNon}`}>
                          {siswa.status || 'Tidak Diketahui'}
                        </span>
                      </td>
                      <td>{siswa.nis || '-'}</td>
                      <td>{siswa.nisn || '-'}</td>
                      <td>{siswa.nism || '-'}</td>
                      <td>{siswa.nik || '-'}</td>
                      <td>{siswa.tempatLahir || '-'}</td>
                      <td>{siswa.tanggalLahir || '-'}</td>
                      <td>{siswa.jenisKelamin || '-'}</td>
                      <td>{siswa.rombel || '-'}</td>
                      <td>{siswa.rawMetadata?.['SD/MI'] || siswa.rawMetadata?.['ASAL SEKOLAH'] || '-'}</td>
                      <td>{siswa.domisili || '-'}</td>
                      <td>{siswa.alamat || '-'}</td>
                      <td>{siswa.namaAyah || '-'}</td>
                      <td>{siswa.namaIbu || '-'}</td>
                      <td>{siswa.noHp || '-'}</td>
                      <td>{siswa.nrp || '-'}</td>
                      <td>{siswa.tahunAjaran || '-'}</td>
                        <td>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <button
                              className="btn btn-primary"
                              style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                              onClick={() => setSelectedSiswa(siswa)}
                            >
                              Detail
                            </button>
                            {user?.role?.toLowerCase() === 'admin' && (
                              <button
                                className="btn"
                                style={{ padding: '6px 12px', fontSize: '0.8rem', background: '#f59e0b', color: 'white' }}
                                onClick={() => handleEditClick(siswa)}
                              >
                                <i className="fas fa-edit"></i>
                              </button>
                            )}
                          </div>
                        </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={15} style={{ textAlign: 'center', padding: '40px' }}>
                      <i className="fas fa-folder-open" style={{ fontSize: '3rem', color: '#cbd5e1', marginBottom: '16px', display: 'block' }}></i>
                      Tidak ada data siswa yang ditemukan.
                    </td>
                  </tr>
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
                  <option value={75}>75 Baris</option>
                  <option value={100}>100 Baris</option>
                </select>
                <span>
                  Menampilkan {startIndex + 1} - {Math.min(startIndex + itemsPerPage, filteredData.length)} dari {filteredData.length} data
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
      </div>

      {editingSiswa && (() => {
        const allKeys = Object.keys(editMetadata);
        const assigned = new Set<string>();

        // 1. Petakan setiap key ke section yang tepat dengan urutan baku
        const groupedSections = EDIT_SECTIONS.map((sec) => {
          const ordered: string[] = [];
          sec.keys.forEach((k) => {
            if (k in editMetadata && !assigned.has(k)) {
              ordered.push(k);
              assigned.add(k);
            }
          });
          return { ...sec, resolvedKeys: ordered };
        });

        // 2. Key tambahan yang belum masuk daftar baku dimasukkan ke grup yang cocok berdasar kata kunci
        allKeys.forEach((k) => {
          if (assigned.has(k)) return;
          const upper = k.toUpperCase();
          const matched = groupedSections.find((sec) => sec.matchKeyword && sec.matchKeyword(upper));
          if (matched) {
            matched.resolvedKeys.push(k);
            assigned.add(k);
          }
        });

        // 3. Sisanya masuk ke section "Foto & Data Lainnya" secara alfabetis agar tidak ada data hilang
        const remaining = allKeys.filter((k) => !assigned.has(k)).sort((a, b) => a.localeCompare(b));
        const lainnyaSec = groupedSections.find((s) => s.id === 'foto_lainnya');
        if (lainnyaSec) {
          lainnyaSec.resolvedKeys.push(...remaining);
        }

        const qField = editSearchField.trim().toLowerCase();
        const visibleSections = groupedSections
          .filter((sec) => editActiveSection === 'semua' || sec.id === editActiveSection)
          .map((sec) => ({
            ...sec,
            filteredKeys: qField
              ? sec.resolvedKeys.filter(
                  (k) =>
                    k.toLowerCase().includes(qField) ||
                    String(editMetadata[k] || '').toLowerCase().includes(qField)
                )
              : sec.resolvedKeys
          }))
          .filter((sec) => sec.filteredKeys.length > 0);

        const isFullWidthKey = (key: string) => {
          const u = key.toUpperCase();
          return u.includes('ALAMAT') || u.includes('LINK') || u.includes('JARAK');
        };

        return (
          <div className={styles.modalOverlay} onClick={() => !isSavingEdit && setEditingSiswa(null)} style={{ zIndex: 100 }}>
            <div
              className={styles.modalCard}
              onClick={e => e.stopPropagation()}
              style={{
                maxWidth: '940px',
                width: '94%',
                maxHeight: '92vh',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden'
              }}
            >
              <div className={styles.modalHeader} style={{ flexShrink: 0 }}>
                <div>
                  <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <i className="fas fa-user-edit"></i> Edit Data Siswa
                  </h2>
                  <div style={{ fontSize: '0.84rem', color: 'rgba(255, 255, 255, 0.88)', marginTop: '4px' }}>
                    <strong style={{ color: '#ffffff' }}>{editingSiswa.nama}</strong> • NIS: <strong style={{ color: '#fde68a' }}>{editingSiswa.nis || '-'}</strong> • Kelas: <strong style={{ color: '#fde68a' }}>{editingSiswa.rombel || '-'}</strong>
                  </div>
                </div>
                <button className={styles.closeBtn} onClick={() => !isSavingEdit && setEditingSiswa(null)}>
                  <i className="fas fa-times"></i>
                </button>
              </div>

              {/* Sticky Search & Category Tabs Bar */}
              <div style={{
                padding: '12px 20px',
                background: '#f8fafc',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                flexShrink: 0
              }}>
                <div style={{ position: 'relative' }}>
                  <i className="fas fa-search" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8', fontSize: '0.85rem' }}></i>
                  <input
                    type="text"
                    value={editSearchField}
                    onChange={(e) => setEditSearchField(e.target.value)}
                    placeholder="Cari nama kolom atau isi data... (Cth: Ayah, Ibu, Telepon, NIK, Rombel, Alamat)"
                    style={{
                      width: '100%',
                      padding: '9px 34px 9px 36px',
                      borderRadius: '10px',
                      border: '1.5px solid #cbd5e1',
                      background: '#ffffff',
                      fontSize: '0.88rem',
                      color: '#0f172a',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                  {editSearchField && (
                    <button
                      type="button"
                      onClick={() => setEditSearchField('')}
                      style={{
                        position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)',
                        background: '#e2e8f0', border: 'none', borderRadius: '50%', width: '20px', height: '20px',
                        fontSize: '0.7rem', cursor: 'pointer', color: '#475569'
                      }}
                    >
                      <i className="fas fa-times"></i>
                    </button>
                  )}
                </div>

                {/* Tab Navigasi Kelompok Data */}
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setEditActiveSection('semua')}
                    style={{
                      padding: '5px 11px',
                      borderRadius: '999px',
                      border: '1px solid',
                      borderColor: editActiveSection === 'semua' ? '#059669' : '#cbd5e1',
                      background: editActiveSection === 'semua' ? '#059669' : '#ffffff',
                      color: editActiveSection === 'semua' ? '#ffffff' : '#475569',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    Semua ({allKeys.length})
                  </button>
                  {groupedSections.map((sec) => (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setEditActiveSection(sec.id)}
                      style={{
                        padding: '5px 11px',
                        borderRadius: '999px',
                        border: '1px solid',
                        borderColor: editActiveSection === sec.id ? sec.accent : '#cbd5e1',
                        background: editActiveSection === sec.id ? sec.accent : '#ffffff',
                        color: editActiveSection === sec.id ? '#ffffff' : '#475569',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px'
                      }}
                    >
                      <i className={`fas ${sec.icon}`} style={{ fontSize: '0.72rem' }}></i>
                      <span>{sec.shortLabel}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Scrollable Grouped Fields */}
              <div className={styles.modalBody} style={{ padding: '18px 20px', overflowY: 'auto', flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {visibleSections.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '32px 16px', color: '#64748b', fontSize: '0.9rem' }}>
                    <i className="fas fa-search" style={{ fontSize: '1.5rem', marginBottom: '8px', display: 'block', color: '#94a3b8' }}></i>
                    Tidak ditemukan kolom yang cocok dengan &ldquo;{editSearchField}&rdquo;.
                  </div>
                ) : (
                  visibleSections.map((sec) => (
                    <div
                      key={sec.id}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: '12px',
                        overflow: 'hidden',
                        background: '#ffffff',
                        flexShrink: 0
                      }}
                    >
                      {/* Section Header */}
                      <div style={{
                        padding: '10px 14px',
                        background: sec.bg,
                        borderBottom: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '0.88rem', color: sec.accent }}>
                          <i className={`fas ${sec.icon}`}></i>
                          <span>{sec.label}</span>
                        </div>
                        <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748b' }}>
                          {sec.filteredKeys.length} kolom
                        </span>
                      </div>

                      {/* Responsive 2-Column Field Grid */}
                      <div style={{
                        padding: '14px',
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                        gap: '12px 16px'
                      }}>
                        {sec.filteredKeys.map((key) => (
                          <div
                            key={key}
                            style={{
                              gridColumn: isFullWidthKey(key) ? '1 / -1' : undefined,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '4px'
                            }}
                          >
                            <label style={{ fontSize: '0.76rem', fontWeight: 700, color: '#475569', letterSpacing: '0.2px' }}>
                              {key}
                            </label>
                            <input
                              type="text"
                              value={editMetadata[key] ?? ''}
                              onChange={(e) => setEditMetadata(prev => ({ ...prev, [key]: e.target.value }))}
                              placeholder={`Isi ${key.toLowerCase()}...`}
                              style={{
                                width: '100%',
                                padding: '8px 11px',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                outline: 'none',
                                color: '#0f172a',
                                fontSize: '0.86rem',
                                background: '#ffffff',
                                boxSizing: 'border-box'
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', padding: '14px 20px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', flexShrink: 0 }}>
                <button
                  className="btn"
                  style={{ background: '#e2e8f0', color: '#334155' }}
                  onClick={() => setEditingSiswa(null)}
                  disabled={isSavingEdit}
                >
                  Batal
                </button>
                <button
                  className="btn btn-primary"
                  onClick={handleSaveEdit}
                  disabled={isSavingEdit}
                >
                  {isSavingEdit ? (
                    <><i className="fas fa-spinner fa-spin" style={{ marginRight: '8px' }}></i> Menyimpan...</>
                  ) : (
                    <><i className="fas fa-save" style={{ marginRight: '8px' }}></i> Simpan Perubahan</>
                  )}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
}
