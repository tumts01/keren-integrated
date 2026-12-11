'use client';
import { useState, useEffect } from 'react';
import Swal from 'sweetalert2';
import { compressDocumentImage } from '@/lib/image-compression';

interface ModalDaftarUlangProps {
  isOpen: boolean;
  onClose: () => void;
  student: any;
  onSuccess: (updated: any) => void;
  onOpenViewer?: (url: string, title: string) => void;
  onPrintPos80?: (student: any) => void;
}

export default function ModalDaftarUlang({
  isOpen,
  onClose,
  student,
  onSuccess,
  onOpenViewer,
  onPrintPos80
}: ModalDaftarUlangProps) {
  const [biayaStandar, setBiayaStandar] = useState<number>(4500000);
  const [potongan, setPotongan] = useState<number>(0);
  const [keteranganPotongan, setKeteranganPotongan] = useState<string>('');
  const [nominalSebelumnya, setNominalSebelumnya] = useState<number>(0);
  const [inputMode, setInputMode] = useState<'tambah' | 'koreksi'>('tambah');
  const [nominalTambah, setNominalTambah] = useState<number>(0);
  const [nominalKoreksi, setNominalKoreksi] = useState<number>(0);
  const [metodeBayar, setMetodeBayar] = useState<string>('transfer');
  const [tglBayar, setTglBayar] = useState<string>('');
  const [catatan, setCatatan] = useState<string>('');
  const [buktiUrl, setBuktiUrl] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [uploadingBukti, setUploadingBukti] = useState(false);

  useEffect(() => {
    if (student) {
      const bs = student.biayaDaftarUlang !== undefined && student.biayaDaftarUlang !== '' 
        ? Number(student.biayaDaftarUlang) 
        : 4500000;
      const pot = Number(student.potonganDaftarUlang || 0);
      const dibayar = Number(student.nominalDibayarDaftarUlang || 0);
      const metode = student.metodeBayarDaftarUlang || 'transfer';
      const tgl = new Date().toISOString().split('T')[0];
      const cat = student.catatanDaftarUlang || '';
      const bkt = student.buktiDaftarUlang || '';

      setBiayaStandar(bs);
      setPotongan(pot);
      setKeteranganPotongan(student.keteranganPotongan || '');
      setNominalSebelumnya(dibayar);
      setNominalTambah(0);
      setNominalKoreksi(dibayar);
      // Jika sudah pernah bayar sebelumnya, otomatis ke mode "+ Tambah Pembayaran" agar tinggal ketik nominal baru saja!
      setInputMode(dibayar > 0 ? 'tambah' : 'koreksi');
      setMetodeBayar(metode);
      setTglBayar(dibayar > 0 ? tgl : (student.tglBayarDaftarUlang ? (student.tglBayarDaftarUlang.includes('T') ? student.tglBayarDaftarUlang.split('T')[0] : student.tglBayarDaftarUlang) : tgl));
      setCatatan(cat);
      setBuktiUrl(bkt);
    }
  }, [student, isOpen]);

  if (!isOpen || !student) return null;

  // Perhitungan Keuangan Real-Time
  const totalTagihan = Math.max(0, biayaStandar - potongan);
  const nominalDibayar =
    inputMode === 'tambah'
      ? Math.max(0, nominalSebelumnya + nominalTambah)
      : Math.max(0, nominalKoreksi);
  const sisaSebelumBayarBaru = Math.max(0, totalTagihan - nominalSebelumnya);
  const sisaTagihan = Math.max(0, totalTagihan - nominalDibayar);

  // Status otomatis berdasarkan nominal yang divalidasi
  let calculatedStatus = 'belum_bayar';
  if (nominalDibayar >= totalTagihan && totalTagihan > 0) {
    calculatedStatus = 'lunas';
  } else if (nominalDibayar > 0) {
    calculatedStatus = 'cicilan';
  } else if (buktiUrl) {
    calculatedStatus = 'menunggu_verifikasi';
  }

  const formatRupiah = (val: number) => {
    return (val || 0).toLocaleString('id-ID');
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const fileName = (file.name || '').toLowerCase();
    const fileType = (file.type || '').toLowerCase();
    const isVideo = fileType.startsWith('video/') || /\.(mp4|mov|avi|mkv|webm|3gp|wmv|flv|m4v|mpg|mpeg)$/i.test(fileName);
    if (isVideo) {
      Swal.fire({
        icon: 'error',
        title: 'Berkas Video Ditolak!',
        text: 'Bukti transfer tidak boleh berupa video. Silakan upload foto bukti transfer (JPG/PNG) atau file PDF.',
        confirmButtonColor: '#ef4444'
      });
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      Swal.fire('File Terlalu Besar', 'Maksimal ukuran file adalah 15MB.', 'warning');
      return;
    }

    try {
      setUploadingBukti(true);

      let uploadFile = file;
      if (file.type.startsWith('image/')) {
        try {
          const compResult = await compressDocumentImage(file, {
            maxDimension: 2200,
            initialQuality: 0.85,
            maxFileSizeBytes: 2.5 * 1024 * 1024,
          });
          uploadFile = compResult.file;
        } catch (e) {
          console.warn('Compress fallback to original:', e);
        }
      }

      const formData = new FormData();
      formData.append('file', uploadFile);
      formData.append('type', 'bukti_daftar_ulang');

      const res = await fetch('/api/spmb/upload', {
        method: 'POST',
        body: formData
      });

      const resJson = await res.json();
      if (resJson.success && resJson.link) {
        setBuktiUrl(resJson.link);
        Swal.fire({
          icon: 'success',
          title: 'Bukti Berhasil Diunggah',
          text: 'File bukti transfer telah disimpan ke Google Drive.',
          timer: 1800,
          showConfirmButton: false
        });
      } else {
        Swal.fire('Gagal Mengunggah', resJson.error || 'Terjadi kesalahan saat upload.', 'error');
      }
    } catch (err: any) {
      Swal.fire('Error', 'Gagal menghubungi server untuk upload berkas.', 'error');
    } finally {
      setUploadingBukti(false);
    }
  };

  const handleSave = async () => {
    try {
      setSaving(true);

      // Kelola riwayat angsuran pembayaran
      const existingHistory: any[] = Array.isArray(student.riwayatPembayaranDaftarUlang)
        ? [...student.riwayatPembayaranDaftarUlang]
        : (nominalSebelumnya > 0
            ? [{
                id: 'pay_legacy_1',
                ke: 1,
                nominal: nominalSebelumnya,
                tanggal: student.tglBayarDaftarUlang || tglBayar,
                metode: student.metodeBayarDaftarUlang || metodeBayar,
                keterangan: 'Pembayaran sebelumnya',
              }]
            : []);

      let nextHistory = [...existingHistory];
      if (inputMode === 'tambah' && nominalTambah > 0) {
        nextHistory.push({
          id: `pay_${Date.now()}`,
          ke: nextHistory.length + 1,
          nominal: nominalTambah,
          tanggal: tglBayar || new Date().toISOString().split('T')[0],
          metode: metodeBayar,
          keterangan: catatan.trim() || `Pembayaran ke-${nextHistory.length + 1}`,
        });
      } else if (inputMode === 'koreksi' && nominalSebelumnya === 0 && nominalKoreksi > 0 && nextHistory.length === 0) {
        nextHistory.push({
          id: `pay_${Date.now()}`,
          ke: 1,
          nominal: nominalKoreksi,
          tanggal: tglBayar || new Date().toISOString().split('T')[0],
          metode: metodeBayar,
          keterangan: catatan.trim() || 'Pembayaran ke-1',
        });
      } else if (inputMode === 'koreksi' && nominalKoreksi === 0) {
        nextHistory = [];
      }

      const payload = {
        biayaDaftarUlang: biayaStandar,
        potonganDaftarUlang: potongan,
        keteranganPotongan: keteranganPotongan,
        nominalDibayarDaftarUlang: nominalDibayar,
        riwayatPembayaranDaftarUlang: nextHistory,
        statusDaftarUlang: calculatedStatus,
        metodeBayarDaftarUlang: metodeBayar,
        tglBayarDaftarUlang: tglBayar,
        catatanDaftarUlang: catatan,
        buktiDaftarUlang: buktiUrl
      };

      const res = await fetch(`/api/spmb/${student.rowNumber}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const resJson = await res.json();
      if (resJson.success) {
        Swal.fire({
          icon: 'success',
          title: 'Validasi Berhasil Disimpan',
          html: `
            ${inputMode === 'tambah' && nominalTambah > 0 ? `Pembayaran Baru: <b style="color:#047857">+ Rp ${formatRupiah(nominalTambah)}</b><br/>` : ''}
            Status: <b>${calculatedStatus === 'lunas' ? 'LUNAS' : calculatedStatus === 'cicilan' ? `CICILAN (Kurang Rp ${formatRupiah(sisaTagihan)})` : 'BELUM BAYAR'}</b><br/>
            Total Tervalidasi: <b>Rp ${formatRupiah(nominalDibayar)}</b>
          `,
          timer: 2400,
          showConfirmButton: false
        });
        onSuccess({
          ...student,
          ...payload
        });
        onClose();
      } else {
        Swal.fire('Gagal Menyimpan', resJson.error || 'Terjadi kesalahan pada server', 'error');
      }
    } catch (err: any) {
      Swal.fire('Error', 'Gagal memperbarui data pendaftar: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSendWaNotification = () => {
    const rawPhone = student.nomorWaAyah || student.nomorWaIbu;
    if (!rawPhone) {
      Swal.fire('Nomor Tidak Ditemukan', 'Calon murid ini tidak mencantumkan nomor WA ayah maupun ibu.', 'info');
      return;
    }

    const cleanPhone = rawPhone.replace(/\D/g, '').replace(/^0/, '62');
    const statusMsg = calculatedStatus === 'lunas'
      ? `Telah LUNAS sepenuhnya (Rp ${formatRupiah(nominalDibayar)}).`
      : `Telah tercatat TITIPAN / CICILAN sebesar Rp ${formatRupiah(nominalDibayar)} (Sisa tagihan: Rp ${formatRupiah(sisaTagihan)}).`;

    const text = encodeURIComponent(
      `Assalamu'alaikum Warahmatullahi Wabarakatuh.\n\n` +
      `Kepada Yth. Orang Tua / Wali dari ananda:\n` +
      `*Nama:* ${student.namaLengkap}\n` +
      `*No. Pendaftaran:* ${student.nomorPendaftaran}\n` +
      `*Jalur:* ${student.jalurPendaftaran}\n\n` +
      `Kami informasikan bahwa pembayaran Daftar Ulang administrasi murid baru MTs Almaarif 01 Singosari:\n` +
      `*Status:* ${statusMsg}\n` +
      (catatan ? `*Catatan Panitia:* ${catatan}\n` : '') +
      `\nTerima kasih atas kepercayaan Bapak/Ibu kepada MTs Almaarif 01 Singosari.\n\n` +
      `Wassalamu'alaikum Wr. Wb.\n` +
      `_Panitia SPMB MTs Almaarif 01 Singosari_`
    );

    window.open(`https://wa.me/${cleanPhone}?text=${text}`, '_blank');
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.65)',
      backdropFilter: 'blur(4px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: '16px'
    }}>
      <div style={{
        background: '#ffffff',
        borderRadius: '20px',
        width: '100%',
        maxWidth: '680px',
        maxHeight: '92vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
        border: '1px solid #e2e8f0',
        overflow: 'hidden'
      }}>
        {/* Header Modal */}
        <div style={{
          padding: '18px 24px',
          background: 'linear-gradient(135deg, #064e3b 0%, #047857 100%)',
          color: 'white',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              background: 'rgba(255, 255, 255, 0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '18px'
            }}>
              <i className="fas fa-cash-register"></i>
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                Validasi &amp; Kelola Daftar Ulang
              </h3>
              <p style={{ margin: 0, fontSize: '12px', opacity: 0.9 }}>
                Kelola nominal pembayaran, potongan, dan status daftar ulang murid
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'rgba(255, 255, 255, 0.15)',
              border: 'none',
              color: 'white',
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '14px'
            }}
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Body Modal */}
        <div style={{
          padding: '20px 24px',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px'
        }}>
          {/* Card Ringkasan Siswa */}
          <div style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '14px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px'
          }}>
            <div>
              <div style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a' }}>
                {student.namaLengkap}
              </div>
              <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '2px' }}>
                No. Reg: <b style={{ color: '#047857' }}>{student.nomorPendaftaran}</b> &bull; Jalur: <b>{student.jalurPendaftaran || 'Reguler'}</b>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{
                background: student.statusKelulusan === 'diterima' ? '#dcfce7' : '#f1f5f9',
                color: student.statusKelulusan === 'diterima' ? '#15803d' : '#64748b',
                padding: '4px 10px',
                borderRadius: '8px',
                fontSize: '11.5px',
                fontWeight: 700,
                border: `1px solid ${student.statusKelulusan === 'diterima' ? '#86efac' : '#cbd5e1'}`
              }}>
                Penerimaan: {student.statusKelulusan === 'diterima' ? 'Diterima' : student.statusKelulusan || 'Proses'}
              </span>
            </div>
          </div>

          {/* Form Biaya & Potongan */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                Biaya Standar Daftar Ulang (Rp)
              </label>
              <input
                type="number"
                min="0"
                step="50000"
                value={biayaStandar}
                onChange={e => setBiayaStandar(Math.max(0, Number(e.target.value) || 0))}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1.5px solid #cbd5e1',
                  fontSize: '14px',
                  fontWeight: 600,
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '3px' }}>
                Standar: Rp 4.500.000
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                Potongan Biaya / Beasiswa (Opsional)
              </label>
              <input
                type="number"
                min="0"
                step="50000"
                placeholder="0"
                value={potongan}
                onChange={e => setPotongan(Math.max(0, Number(e.target.value) || 0))}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1.5px solid #cbd5e1',
                  fontSize: '14px',
                  fontWeight: 600,
                  color: potongan > 0 ? '#15803d' : '#0f172a',
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
              <div style={{ fontSize: '11px', color: potongan > 0 ? '#15803d' : '#64748b', marginTop: '3px' }}>
                {potongan > 0 ? `Diskon Rp ${formatRupiah(potongan)} diberikan` : 'Isi nominal jika mendapat beasiswa / dispensasi'}
              </div>

              {/* Quick Presets Keringanan */}
              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '6px' }}>
                <button
                  type="button"
                  onClick={() => { setPotongan(500000); setKeteranganPotongan('Keringanan Prestasi'); }}
                  style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', padding: '2px 6px', borderRadius: '4px', fontSize: '10.5px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Prestasi 500rb
                </button>
                <button
                  type="button"
                  onClick={() => { setPotongan(1000000); setKeteranganPotongan('Keringanan Prestasi'); }}
                  style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', padding: '2px 6px', borderRadius: '4px', fontSize: '10.5px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Prestasi 1jt
                </button>
                <button
                  type="button"
                  onClick={() => { setPotongan(1500000); setKeteranganPotongan('Keringanan Yatim / Dhuafa'); }}
                  style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', padding: '2px 6px', borderRadius: '4px', fontSize: '10.5px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Yatim 1.5jt
                </button>
                <button
                  type="button"
                  onClick={() => { setPotongan(500000); setKeteranganPotongan('Alumni SD/MI Almaarif'); }}
                  style={{ background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1d4ed8', padding: '2px 6px', borderRadius: '4px', fontSize: '10.5px', fontWeight: 600, cursor: 'pointer' }}
                >
                  Alumni 500rb
                </button>
                <button
                  type="button"
                  onClick={() => { setPotongan(biayaStandar); setKeteranganPotongan('Beasiswa Penuh (Bebas DPP)'); }}
                  style={{ background: '#fef3c7', border: '1px solid #fde68a', color: '#b45309', padding: '2px 6px', borderRadius: '4px', fontSize: '10.5px', fontWeight: 700, cursor: 'pointer' }}
                >
                  Bebas DPP
                </button>
                {potongan > 0 && (
                  <button
                    type="button"
                    onClick={() => { setPotongan(0); setKeteranganPotongan(''); }}
                    style={{ background: '#fee2e2', border: '1px solid #fecaca', color: '#b91c1c', padding: '2px 6px', borderRadius: '4px', fontSize: '10.5px', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Reset (0)
                  </button>
                )}
              </div>

              {/* Keterangan Potongan */}
              <div style={{ marginTop: '8px' }}>
                <input
                  type="text"
                  placeholder="Keterangan / Alasan Keringanan (Contoh: Juara 1 Atletik, Yatim, dll)"
                  value={keteranganPotongan}
                  onChange={e => setKeteranganPotongan(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '6px 10px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            </div>
          </div>

          {/* Banner Total Tagihan Bersih */}
          <div style={{
            background: '#ecfdf5',
            border: '1.5px solid #a7f3d0',
            borderRadius: '12px',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px'
          }}>
            <div>
              <div style={{ fontSize: '12px', color: '#065f46', fontWeight: 600 }}>
                Total Kewajiban Tagihan (Setelah Potongan):
              </div>
              <div style={{ fontSize: '18px', fontWeight: 900, color: '#047857' }}>
                Rp {formatRupiah(totalTagihan)}
              </div>
            </div>
            {potongan > 0 && (
              <span style={{ background: '#dcfce7', color: '#166534', padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 700 }}>
                Hemat Rp {formatRupiah(potongan)}
              </span>
            )}
          </div>

          {/* Input Nominal Pembayaran (Mode Tambah Angsuran vs Koreksi Total) */}
          <div style={{
            background: '#ffffff',
            border: '1.5px solid #cbd5e1',
            borderRadius: '14px',
            padding: '14px 16px'
          }}>
            {/* Switcher Mode Input */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
              <div style={{ display: 'inline-flex', background: '#f1f5f9', padding: '3px', borderRadius: '9px', gap: '4px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setInputMode('tambah');
                    setNominalTambah(0);
                  }}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '7px',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    background: inputMode === 'tambah' ? '#047857' : 'transparent',
                    color: inputMode === 'tambah' ? '#ffffff' : '#475569'
                  }}
                >
                  <i className="fas fa-plus-circle" style={{ marginRight: '5px' }}></i>
                  Tambah Pembayaran Baru
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInputMode('koreksi');
                    setNominalKoreksi(nominalDibayar);
                  }}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '7px',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    background: inputMode === 'koreksi' ? '#0f172a' : 'transparent',
                    color: inputMode === 'koreksi' ? '#ffffff' : '#475569'
                  }}
                >
                  <i className="fas fa-edit" style={{ marginRight: '5px' }}></i>
                  Koreksi Total Manual
                </button>
              </div>

              {nominalSebelumnya > 0 && (
                <div style={{ fontSize: '12px', color: '#475569', fontWeight: 700 }}>
                  Sudah masuk sebelumnya: <span style={{ color: '#047857' }}>Rp {formatRupiah(nominalSebelumnya)}</span>
                </div>
              )}
            </div>

            {inputMode === 'tambah' ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px', flexWrap: 'wrap', gap: '6px' }}>
                  <label style={{ fontSize: '12.5px', fontWeight: 800, color: '#065f46' }}>
                    Nominal Pembayaran Baru / Angsuran Masuk (Rp) <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  {/* Quick Add Buttons */}
                  <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                    {sisaSebelumBayarBaru > 0 && (
                      <button
                        type="button"
                        onClick={() => setNominalTambah(sisaSebelumBayarBaru)}
                        style={{
                          background: '#dcfce7',
                          border: '1px solid #86efac',
                          color: '#15803d',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 800,
                          cursor: 'pointer'
                        }}
                      >
                        ⚡ Lunasi Sisa (+{formatRupiah(sisaSebelumBayarBaru)})
                      </button>
                    )}
                    {[
                      { label: '+ 500 Rb', val: 500000 },
                      { label: '+ 1 Jt', val: 1000000 },
                      { label: '+ 1,5 Jt', val: 1500000 },
                      { label: '+ 2 Jt', val: 2000000 },
                    ].map((preset) => (
                      <button
                        key={preset.val}
                        type="button"
                        onClick={() => setNominalTambah(preset.val)}
                        style={{
                          background: '#fef3c7',
                          border: '1px solid #fde68a',
                          color: '#b45309',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        {preset.label}
                      </button>
                    ))}
                    {nominalTambah > 0 && (
                      <button
                        type="button"
                        onClick={() => setNominalTambah(0)}
                        style={{
                          background: '#f1f5f9',
                          border: '1px solid #cbd5e1',
                          color: '#64748b',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        0
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ position: 'relative' }}>
                  <style>{`
                    .spmb-tambah-nominal-input::placeholder {
                      color: rgba(100, 116, 139, 0.42);
                      font-weight: 400;
                      font-size: 13.5px;
                    }
                  `}</style>
                  <span style={{
                    position: 'absolute',
                    left: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    fontSize: '14px',
                    fontWeight: 800,
                    color: '#059669'
                  }}>
                    + Rp
                  </span>
                  <input
                    className="spmb-tambah-nominal-input"
                    type="number"
                    min="0"
                    step="50000"
                    placeholder="Ketik nominal tambahan saja, misal 1000000"
                    value={nominalTambah === 0 ? '' : nominalTambah}
                    onChange={e => setNominalTambah(Math.max(0, Number(e.target.value) || 0))}
                    style={{
                      width: '100%',
                      padding: '10px 14px 10px 54px',
                      borderRadius: '10px',
                      border: '2px solid #059669',
                      fontSize: '16px',
                      fontWeight: 800,
                      color: '#047857',
                      outline: 'none',
                      boxSizing: 'border-box',
                      background: '#f0fdf4'
                    }}
                  />
                </div>

                {/* Rumus Penjumlahan Otomatis */}
                <div style={{
                  marginTop: '8px',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: '#f8fafc',
                  border: '1px dashed #94a3b8',
                  fontSize: '12.5px',
                  color: '#334155',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '6px'
                }}>
                  <span>
                    <b>Rp {formatRupiah(nominalSebelumnya)}</b> <span style={{ color: '#64748b' }}>(lama)</span>
                    {' + '}
                    <b style={{ color: '#059669' }}>Rp {formatRupiah(nominalTambah)}</b> <span style={{ color: '#64748b' }}>(baru)</span>
                  </span>
                  <span style={{ fontWeight: 900, color: '#065f46', fontSize: '13.5px' }}>
                    = Total Rp {formatRupiah(nominalDibayar)}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px', flexWrap: 'wrap', gap: '6px' }}>
                  <label style={{ fontSize: '12.5px', fontWeight: 800, color: '#0f172a' }}>
                    Total Kumulatif yang Divalidasi / Dibayar (Rp) <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  {/* Quick Fill Buttons */}
                  <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => setNominalKoreksi(totalTagihan)}
                      style={{
                        background: '#dcfce7',
                        border: '1px solid #86efac',
                        color: '#15803d',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      ⚡ Set Lunas ({formatRupiah(totalTagihan)})
                    </button>
                    {[
                      { label: '500 Rb', val: 500000 },
                      { label: '1 Jt', val: 1000000 },
                      { label: '1,5 Jt', val: 1500000 },
                      { label: '2 Jt', val: 2000000 },
                    ].map((preset) => (
                      <button
                        key={preset.val}
                        type="button"
                        onClick={() => setNominalKoreksi(preset.val)}
                        style={{
                          background: '#fef3c7',
                          border: '1px solid #fde68a',
                          color: '#b45309',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        {preset.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setNominalKoreksi(0)}
                      style={{
                        background: '#f1f5f9',
                        border: '1px solid #cbd5e1',
                        color: '#64748b',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Reset (0)
                    </button>
                  </div>
                </div>

                <div style={{ position: 'relative' }}>
                  <span style={{
                    position: 'absolute',
                    left: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    fontSize: '14px',
                    fontWeight: 700,
                    color: '#64748b'
                  }}>
                    Rp
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="50000"
                    value={nominalKoreksi}
                    onChange={e => setNominalKoreksi(Math.max(0, Number(e.target.value) || 0))}
                    style={{
                      width: '100%',
                      padding: '10px 14px 10px 38px',
                      borderRadius: '10px',
                      border: '2px solid #047857',
                      fontSize: '16px',
                      fontWeight: 800,
                      color: '#047857',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
              </>
            )}

            {/* Riwayat Angsuran Tervalidasi (Jika ada) */}
            {Array.isArray(student.riwayatPembayaranDaftarUlang) && student.riwayatPembayaranDaftarUlang.length > 0 && (
              <div style={{ marginTop: '10px', padding: '8px 10px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#475569', marginBottom: '5px' }}>
                  <i className="fas fa-list-ol" style={{ marginRight: '5px', color: '#047857' }}></i>
                  Riwayat Angsuran Tercatat ({student.riwayatPembayaranDaftarUlang.length}x):
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {student.riwayatPembayaranDaftarUlang.map((p: any, i: number) => (
                    <div key={p.id || i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#334155' }}>
                      <span>
                        <b>#{p.ke || i + 1}</b> · {p.tanggal || '-'} ({p.metode === 'tunai' ? 'Tunai' : 'Transfer'})
                        {p.keterangan ? ` · ${p.keterangan}` : ''}
                      </span>
                      <b style={{ color: '#047857' }}>Rp {formatRupiah(Number(p.nominal || 0))}</b>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Live Calculation Badge / Summary */}
            <div style={{
              marginTop: '10px',
              padding: '10px 14px',
              borderRadius: '8px',
              background: calculatedStatus === 'lunas' ? '#f0fdf4' : calculatedStatus === 'cicilan' ? '#fffbeb' : '#f8fafc',
              border: `1.5px solid ${calculatedStatus === 'lunas' ? '#86efac' : calculatedStatus === 'cicilan' ? '#fde68a' : '#cbd5e1'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '12px', color: '#475569', fontWeight: 600 }}>Status Otomatis:</span>
                {calculatedStatus === 'lunas' && (
                  <span style={{ background: '#16a34a', color: 'white', padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 800 }}>
                    ✅ LUNAS
                  </span>
                )}
                {calculatedStatus === 'cicilan' && (
                  <span style={{ background: '#d97706', color: 'white', padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 800 }}>
                    ⏳ CICILAN / TITIPAN
                  </span>
                )}
                {calculatedStatus === 'menunggu_verifikasi' && (
                  <span style={{ background: '#0284c7', color: 'white', padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 800 }}>
                    📄 Menunggu Verifikasi
                  </span>
                )}
                {calculatedStatus === 'belum_bayar' && (
                  <span style={{ background: '#64748b', color: 'white', padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 800 }}>
                    Belum Bayar
                  </span>
                )}
              </div>

              <div style={{ fontSize: '12.5px', fontWeight: 700 }}>
                {calculatedStatus === 'lunas' ? (
                  <span style={{ color: '#15803d' }}>Semua tagihan telah terlunasi!</span>
                ) : calculatedStatus === 'cicilan' ? (
                  <span style={{ color: '#b91c1c' }}>Kurang: Rp {formatRupiah(sisaTagihan)}</span>
                ) : (
                  <span style={{ color: '#64748b' }}>Sisa: Rp {formatRupiah(totalTagihan)}</span>
                )}
              </div>
            </div>
          </div>

          {/* Metode & Tanggal Pembayaran */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                Metode Pembayaran
              </label>
              <select
                value={metodeBayar}
                onChange={e => setMetodeBayar(e.target.value)}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1.5px solid #cbd5e1',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  outline: 'none',
                  boxSizing: 'border-box',
                  background: 'white'
                }}
              >
                <option value="transfer">💳 Transfer Bank BCA (3686518888)</option>
                <option value="tunai">💵 Tunai / Langsung di Madrasah</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                Tanggal Pembayaran / Validasi
              </label>
              <input
                type="date"
                value={tglBayar}
                onChange={e => setTglBayar(e.target.value)}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1.5px solid #cbd5e1',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>
          </div>

          {/* Catatan Panitia */}
          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
              Catatan Panitia / Administrasi (Opsional)
            </label>
            <input
              type="text"
              placeholder="Contoh: Cicilan ke-1 tunai via Bu Ida, sisa pelunasan sebelum awal semester"
              value={catatan}
              onChange={e => setCatatan(e.target.value)}
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1.5px solid #cbd5e1',
                fontSize: '13px',
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {/* Bukti Transfer / File */}
          <div style={{
            background: '#f8fafc',
            border: '1px dashed #cbd5e1',
            borderRadius: '10px',
            padding: '12px 16px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#1e293b' }}>
                  <i className="fas fa-file-invoice" style={{ color: '#047857', marginRight: '6px' }}></i>
                  Bukti Pembayaran / Transfer
                </div>
                <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '2px' }}>
                  {buktiUrl ? 'Pendaftar telah mengunggah bukti pembayaran.' : 'Belum ada bukti pembayaran terunggah.'}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {buktiUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenViewer) {
                        onOpenViewer(buktiUrl, `Bukti Transfer - ${student.namaLengkap}`);
                      } else {
                        window.open(buktiUrl, '_blank');
                      }
                    }}
                    style={{
                      background: '#047857',
                      color: 'white',
                      border: 'none',
                      padding: '6px 12px',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px'
                    }}
                  >
                    <i className="fas fa-eye"></i> Lihat Bukti
                  </button>
                )}

                <label style={{
                  background: uploadingBukti ? '#94a3b8' : '#e2e8f0',
                  color: '#334155',
                  padding: '6px 12px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: uploadingBukti ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px'
                }}>
                  <i className={`fas ${uploadingBukti ? 'fa-spinner fa-spin' : 'fa-upload'}`}></i>
                  <span>{uploadingBukti ? 'Mengunggah...' : buktiUrl ? 'Ganti Bukti' : 'Unggah Bukti'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/jpg,application/pdf,.pdf"
                    disabled={uploadingBukti}
                    onChange={handleUploadFile}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>
            </div>
            {/* Riwayat Multi Bukti jika ada */}
            {(() => {
              const riwayat = Array.isArray(student.riwayatBuktiDaftarUlang) && student.riwayatBuktiDaftarUlang.length > 0
                ? student.riwayatBuktiDaftarUlang
                : (buktiUrl ? [{ id: 'bkt_cur', ke: 1, url: buktiUrl, keterangan: 'Bukti Pembayaran Terkini', waktu: student.tglBayarDaftarUlang || '' }] : []);

              if (riwayat.length <= 1) return null;

              return (
                <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <i className="fas fa-history" style={{ color: '#0284c7' }}></i>
                    Riwayat Seluruh Bukti Transfer Yang Pernah Diunggah ({riwayat.length}):
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {riwayat.map((b: any, idx: number) => (
                      <div key={b.id || idx} style={{
                        background: 'white',
                        border: '1px solid #e2e8f0',
                        borderRadius: '6px',
                        padding: '8px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '11.5px',
                        gap: '8px'
                      }}>
                        <div>
                          <b style={{ color: '#0f172a' }}>#{b.ke || idx + 1} {b.keterangan || 'Bukti Transfer'}</b>
                          {b.nominal && b.nominal > 0 ? (
                            <span style={{ color: '#047857', fontWeight: 700, marginLeft: '6px' }}>
                              Rp {Number(b.nominal).toLocaleString('id-ID')}
                            </span>
                          ) : null}
                          <span style={{ color: '#94a3b8', marginLeft: '6px', fontSize: '10.5px' }}>
                            ({b.waktu ? new Date(b.waktu).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }) : '-'})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenViewer) onOpenViewer(b.url, `Bukti #${b.ke || idx + 1} (${b.keterangan || 'Transfer'}) - ${student.namaLengkap}`);
                            else window.open(b.url, '_blank');
                          }}
                          style={{
                            background: '#047857',
                            color: 'white',
                            border: 'none',
                            padding: '4px 10px',
                            borderRadius: '4px',
                            fontSize: '11px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <i className="fas fa-eye"></i> Buka
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Footer Actions */}
        <div style={{
          padding: '16px 24px',
          background: '#f8fafc',
          borderTop: '1px solid #e2e8f0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px'
        }}>
          {/* WhatsApp Notification Button */}
          {(student.nomorWaAyah || student.nomorWaIbu) && (
            <button
              type="button"
              onClick={handleSendWaNotification}
              style={{
                background: '#22c55e',
                color: 'white',
                border: 'none',
                padding: '9px 14px',
                borderRadius: '8px',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
              title="Kirim pesan tanda terima pembayaran ke nomor WA wali"
            >
              <i className="fab fa-whatsapp" style={{ fontSize: '15px' }}></i>
              <span>Kirim Konfirmasi WA ke Wali</span>
            </button>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginLeft: 'auto' }}>
            {onPrintPos80 && (
              <button
                type="button"
                onClick={() => onPrintPos80({
                  ...student,
                  biayaDaftarUlang: biayaStandar,
                  potonganDaftarUlang: potongan,
                  keteranganPotongan,
                  nominalDibayarDaftarUlang: nominalDibayar,
                  statusDaftarUlang: calculatedStatus,
                  metodeBayarDaftarUlang: metodeBayar,
                  tglBayarDaftarUlang: tglBayar,
                  catatanDaftarUlang: catatan
                })}
                style={{
                  background: '#f8fafc',
                  border: '1.5px solid #cbd5e1',
                  color: '#334155',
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
                <i className="fas fa-print"></i> Struk POS 80
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              style={{
                background: 'white',
                border: '1px solid #cbd5e1',
                color: '#475569',
                padding: '9px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Batal
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              style={{
                background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                color: 'white',
                border: 'none',
                padding: '9px 20px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: saving ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 4px rgba(4, 120, 87, 0.3)'
              }}
            >
              {saving ? (
                <>
                  <i className="fas fa-spinner fa-spin"></i>
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <i className="fas fa-save"></i>
                  <span>Simpan Validasi</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
