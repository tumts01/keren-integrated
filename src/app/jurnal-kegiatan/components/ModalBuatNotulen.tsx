'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Swal from 'sweetalert2';
import styles from '../JurnalKegiatan.module.css';

interface GuruOption {
  nama: string;
  jabatan?: string;
}

interface ModalBuatNotulenProps {
  isOpen: boolean;
  editingNotulen: any | null;
  gurus: GuruOption[];
  compressImage: (file: File) => Promise<File>;
  onClose: () => void;
  onSaved: () => void;
}

const WAKTU_PRESETS = ['07.30 - 09.00', '09.00 - 11.00', '10.00 - 12.00', '13.00 - 15.00'];
const TEMPAT_PRESETS = ['Ruang Guru', 'Aula Madrasah', 'Ruang Kepala Madrasah', 'Lab Komputer', 'Masjid'];

function formatTanggalIndo(isoDate: string): string {
  if (!isoDate) return '';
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

export default function ModalBuatNotulen({
  isOpen,
  editingNotulen,
  gurus,
  compressImage,
  onClose,
  onSaved,
}: ModalBuatNotulenProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState({
    tanggal: new Date().toISOString().split('T')[0],
    waktu: '',
    tempatRapat: '',
    agendaRapat: '',
    pimpinanRapat: '',
    notulis: '',
    hasilNotulen: '',
    dokumentasi: '',
  });

  const [selectedPeserta, setSelectedPeserta] = useState<string[]>([]);
  const [selectAllPeserta, setSelectAllPeserta] = useState(false);
  const [searchPeserta, setSearchPeserta] = useState('');
  const [customPesertaInput, setCustomPesertaInput] = useState('');
  const [dokumentasiFiles, setDokumentasiFiles] = useState<File[]>([]);
  const [filePreviews, setFilePreviews] = useState<string[]>([]);
  const [showExternalLinkInput, setShowExternalLinkInput] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);

  // Inisialisasi saat modal dibuka
  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setSearchPeserta('');
    setCustomPesertaInput('');
    setDokumentasiFiles([]);

    if (editingNotulen) {
      setFormData({
        tanggal: editingNotulen.tanggal || new Date().toISOString().split('T')[0],
        waktu: editingNotulen.waktu || '',
        tempatRapat: editingNotulen.tempatRapat || '',
        agendaRapat: editingNotulen.agendaRapat || '',
        pimpinanRapat: editingNotulen.pimpinanRapat || '',
        notulis: editingNotulen.notulis || '',
        hasilNotulen: editingNotulen.hasilNotulen || '',
        dokumentasi: editingNotulen.dokumentasi || '',
      });
      setShowExternalLinkInput(Boolean(editingNotulen.dokumentasi));

      if (editingNotulen.dihadiriOleh === 'Seluruh GTK') {
        setSelectAllPeserta(true);
        setSelectedPeserta(gurus.map(g => g.nama));
      } else {
        setSelectAllPeserta(false);
        const list = editingNotulen.dihadiriOleh
          ? String(editingNotulen.dihadiriOleh)
              .split(' || ')
              .map(s => s.trim())
              .filter(Boolean)
          : [];
        setSelectedPeserta(list);
      }
    } else {
      // Auto-fill nama notulis dari akun guru yang sedang login jika tersedia
      let defaultNotulis = '';
      if (typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem('keren_user_data');
          if (raw) {
            const parsed = JSON.parse(raw);
            defaultNotulis = parsed?.nama || parsed?.name || '';
          }
        } catch {}
      }
      setFormData({
        tanggal: new Date().toISOString().split('T')[0],
        waktu: '',
        tempatRapat: '',
        agendaRapat: '',
        pimpinanRapat: '',
        notulis: defaultNotulis,
        hasilNotulen: '',
        dokumentasi: '',
      });
      setSelectAllPeserta(false);
      setSelectedPeserta([]);
      setShowExternalLinkInput(false);
    }
  }, [isOpen, editingNotulen, gurus]);

  // Object URL previews untuk foto baru
  useEffect(() => {
    const urls = dokumentasiFiles.map(f => URL.createObjectURL(f));
    setFilePreviews(urls);
    return () => {
      urls.forEach(u => URL.revokeObjectURL(u));
    };
  }, [dokumentasiFiles]);

  // Scroll ke atas setiap pindah langkah
  useEffect(() => {
    if (modalBodyRef.current) {
      modalBodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [step]);

  const filteredGurus = useMemo(() => {
    const q = searchPeserta.toLowerCase().trim();
    if (!q) return gurus;
    return gurus.filter(g => g.nama.toLowerCase().includes(q));
  }, [gurus, searchPeserta]);

  const existingDocLinks = useMemo(() => {
    if (!formData.dokumentasi) return [];
    return formData.dokumentasi
      .split('||')
      .map(s => s.trim())
      .filter(Boolean);
  }, [formData.dokumentasi]);

  if (!isOpen) return null;

  const validateStep1 = (): string | null => {
    if (!formData.tanggal) return 'Tanggal Rapat wajib diisi.';
    if (!formData.waktu.trim()) return 'Waktu (Jam) Rapat wajib diisi.';
    if (!formData.tempatRapat.trim()) return 'Tempat Rapat wajib diisi.';
    if (!formData.agendaRapat.trim()) return 'Agenda Rapat wajib diisi.';
    if (!formData.pimpinanRapat.trim()) return 'Pimpinan Rapat wajib diisi.';
    if (!formData.notulis.trim()) return 'Nama Notulis wajib diisi.';
    return null;
  };

  const handleGoToStep2 = () => {
    const err = validateStep1();
    if (err) {
      Swal.fire({
        icon: 'warning',
        title: 'Lengkapi Info Rapat',
        text: err,
        confirmButtonColor: '#059669',
      });
      return;
    }
    setStep(2);
  };

  const handleTogglePeserta = (nama: string) => {
    setSelectedPeserta(prev =>
      prev.includes(nama) ? prev.filter(n => n !== nama) : [...prev, nama]
    );
  };

  const handleToggleSelectAll = (checked: boolean) => {
    setSelectAllPeserta(checked);
    if (checked) {
      setSelectedPeserta(gurus.map(g => g.nama));
    } else {
      setSelectedPeserta([]);
    }
  };

  const handleAddCustomPeserta = () => {
    const nama = customPesertaInput.trim();
    if (!nama) return;
    if (!selectedPeserta.includes(nama)) {
      setSelectedPeserta(prev => [...prev, nama]);
    }
    setCustomPesertaInput('');
  };

  const handleInsertTemplate = (snippet: string) => {
    const el = textareaRef.current;
    const current = formData.hasilNotulen;
    if (!el) {
      const next = current ? `${current}\n${snippet}` : snippet;
      setFormData(prev => ({ ...prev, hasilNotulen: next }));
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const needsNewline = start > 0 && current[start - 1] !== '\n' && snippet.startsWith('\n') === false;
    const inserted = (needsNewline ? '\n' : '') + snippet;
    const next = current.slice(0, start) + inserted + current.slice(end);
    setFormData(prev => ({ ...prev, hasilNotulen: next }));
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + inserted.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handlePickPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const arr = Array.from(files);
    const compressed = await Promise.all(arr.map(f => compressImage(f)));
    setDokumentasiFiles(prev => [...prev, ...compressed]);
  };

  const handleRemoveExistingLink = (idx: number) => {
    const next = existingDocLinks.filter((_, i) => i !== idx);
    setFormData(prev => ({ ...prev, dokumentasi: next.join(' || ') }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const step1Err = validateStep1();
    if (step1Err) {
      setStep(1);
      Swal.fire({ icon: 'warning', title: 'Lengkapi Info Rapat', text: step1Err, confirmButtonColor: '#059669' });
      return;
    }
    if (!formData.hasilNotulen.trim()) {
      Swal.fire({
        icon: 'warning',
        title: 'Isi Notulen Kosong',
        text: 'Mohon isi hasil atau keputusan rapat terlebih dahulu.',
        confirmButtonColor: '#059669',
      });
      return;
    }

    setSaving(true);
    try {
      const payload = new FormData();
      if (editingNotulen) {
        payload.append('id', editingNotulen.id || '');
        payload.append('db_id', (editingNotulen.db_id || '').toString());
      }
      payload.append('tanggal', formData.tanggal);
      payload.append('waktu', formData.waktu.trim());
      payload.append('tempatRapat', formData.tempatRapat.trim());
      payload.append('agendaRapat', formData.agendaRapat.trim());
      payload.append('notulis', formData.notulis.trim());
      payload.append('pimpinanRapat', formData.pimpinanRapat.trim());
      payload.append('hasilNotulen', formData.hasilNotulen);

      const dihadiriOleh = selectAllPeserta ? 'Seluruh GTK' : selectedPeserta.join(' || ');
      payload.append('dihadiriOleh', dihadiriOleh);

      if (dokumentasiFiles.length > 0) {
        dokumentasiFiles.forEach(f => payload.append('dokumentasi', f));
      }
      payload.append('dokumentasiUrl', formData.dokumentasi.trim());

      const res = await fetch('/api/notulen', {
        method: editingNotulen ? 'PUT' : 'POST',
        body: payload,
      });
      const json = await res.json();
      if (json.success) {
        onSaved();
        onClose();
        Swal.fire({
          icon: 'success',
          title: 'Berhasil',
          text: editingNotulen ? 'Notulen berhasil diperbarui' : 'Notulen berhasil disimpan',
          timer: 1600,
          showConfirmButton: false,
        });
      } else {
        Swal.fire({ icon: 'error', title: 'Gagal', text: 'Gagal menyimpan notulen: ' + json.error });
      }
    } catch (err: any) {
      Swal.fire({ icon: 'error', title: 'Error', text: err.message || 'Terjadi kesalahan jaringan' });
    } finally {
      setSaving(false);
    }
  };

  const pesertaCountLabel = selectAllPeserta
    ? `Seluruh GTK (${gurus.length} orang)`
    : `${selectedPeserta.length} peserta`;

  const wordCount = formData.hasilNotulen.trim()
    ? formData.hasilNotulen.trim().split(/\s+/).length
    : 0;

  return (
    <div className={styles.modalOverlay} onClick={() => !saving && onClose()}>
      <div
        className={`${styles.modalCard} ${styles.modalCardWide}`}
        onClick={e => e.stopPropagation()}
      >
        {/* Header Brand */}
        <div className={`${styles.modalHeader} ${styles.modalHeaderBrand}`}>
          <div>
            <h2>
              <i className={`fas ${editingNotulen ? 'fa-edit' : 'fa-file-signature'}`}></i>
              {editingNotulen ? 'Edit Notulen Rapat' : 'Buat Notulen Rapat Baru'}
            </h2>
            <p className={styles.modalSubtitle}>
              Lengkapi informasi rapat lalu tulis hasil &amp; lampirkan foto kegiatan
            </p>
          </div>
          <button
            type="button"
            className={`${styles.closeBtn} ${styles.closeBtnLight}`}
            onClick={() => !saving && onClose()}
            aria-label="Tutup"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Stepper Bar */}
        <div className={styles.stepperBar}>
          <button
            type="button"
            className={`${styles.stepPill} ${step === 1 ? styles.stepPillActive : styles.stepPillDone}`}
            onClick={() => setStep(1)}
          >
            <span className={styles.stepNum}>
              {step === 2 ? <i className="fas fa-check"></i> : '1'}
            </span>
            <div>
              <div className={styles.stepTitle}>Info Rapat &amp; Peserta</div>
              <div className={styles.stepDesc}>Jadwal, agenda, pimpinan &amp; daftar hadir</div>
            </div>
          </button>

          <button
            type="button"
            className={`${styles.stepPill} ${step === 2 ? styles.stepPillActive : ''}`}
            onClick={handleGoToStep2}
          >
            <span className={styles.stepNum}>2</span>
            <div>
              <div className={styles.stepTitle}>Isi Notulen &amp; Foto</div>
              <div className={styles.stepDesc}>Catatan rapat &amp; dokumentasi</div>
            </div>
          </button>
        </div>

        <form onSubmit={handleSubmit} className={styles.modalForm} noValidate>
          <div className={styles.modalBody} ref={modalBodyRef}>
            <datalist id="notulen-guru-suggestions">
              {gurus.map((g, i) => (
                <option key={i} value={g.nama} />
              ))}
            </datalist>

            {step === 1 ? (
              <>
                {/* Section 1: Jadwal, Tempat & Agenda */}
                <div className={styles.formSection}>
                  <div className={styles.sectionTitle}>
                    <span className={styles.sectionTitleLeft}>
                      <i className="fas fa-calendar-day"></i>
                      Waktu, Tempat &amp; Agenda
                    </span>
                  </div>

                  <div className={styles.formGrid2}>
                    <div className={styles.formGroup}>
                      <label>
                        Tanggal Rapat <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <input
                        type="date"
                        value={formData.tanggal}
                        onChange={e => setFormData({ ...formData, tanggal: e.target.value })}
                      />
                      {formData.tanggal && (
                        <small style={{ display: 'block', marginTop: '4px', color: '#047857', fontSize: '0.75rem', fontWeight: 600 }}>
                          {formatTanggalIndo(formData.tanggal)}
                        </small>
                      )}
                    </div>

                    <div className={styles.formGroup}>
                      <label>
                        Waktu (Jam) <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="Misal: 13.00 - 15.00"
                        value={formData.waktu}
                        onChange={e => setFormData({ ...formData, waktu: e.target.value })}
                      />
                      <div className={styles.quickChips}>
                        {WAKTU_PRESETS.map(w => (
                          <button
                            key={w}
                            type="button"
                            className={`${styles.quickChip} ${formData.waktu === w ? styles.quickChipActive : ''}`}
                            onClick={() => setFormData({ ...formData, waktu: w })}
                          >
                            {w}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={`${styles.formGroup} ${styles.formSpanFull}`}>
                      <label>
                        Tempat Rapat <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="Misal: Ruang Guru"
                        value={formData.tempatRapat}
                        onChange={e => setFormData({ ...formData, tempatRapat: e.target.value })}
                      />
                      <div className={styles.quickChips}>
                        {TEMPAT_PRESETS.map(t => (
                          <button
                            key={t}
                            type="button"
                            className={`${styles.quickChip} ${formData.tempatRapat === t ? styles.quickChipActive : ''}`}
                            onClick={() => setFormData({ ...formData, tempatRapat: t })}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={`${styles.formGroup} ${styles.formSpanFull}`}>
                      <label>
                        Agenda / Judul Rapat <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="Misal: Rapat Koordinasi Persiapan Ujian Semester"
                        value={formData.agendaRapat}
                        onChange={e => setFormData({ ...formData, agendaRapat: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                {/* Section 2: Pimpinan & Notulis */}
                <div className={styles.formSection}>
                  <div className={styles.sectionTitle}>
                    <span className={styles.sectionTitleLeft}>
                      <i className="fas fa-user-tie"></i>
                      Pimpinan &amp; Notulis
                    </span>
                  </div>

                  <div className={styles.formGrid2}>
                    <div className={styles.formGroup}>
                      <label>
                        Pimpinan Rapat <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <input
                        type="text"
                        list="notulen-guru-suggestions"
                        placeholder="Ketik / pilih nama pimpinan..."
                        value={formData.pimpinanRapat}
                        onChange={e => setFormData({ ...formData, pimpinanRapat: e.target.value })}
                      />
                    </div>

                    <div className={styles.formGroup}>
                      <label>
                        Nama Notulis <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <input
                        type="text"
                        list="notulen-guru-suggestions"
                        placeholder="Ketik / pilih nama notulis..."
                        value={formData.notulis}
                        onChange={e => setFormData({ ...formData, notulis: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                {/* Section 3: Daftar Hadir / Peserta */}
                <div className={styles.formSection}>
                  <div className={styles.sectionTitle}>
                    <span className={styles.sectionTitleLeft}>
                      <i className="fas fa-users"></i>
                      Dihadiri Oleh (Daftar Hadir)
                    </span>
                    <span className={styles.countBadge}>{pesertaCountLabel}</span>
                  </div>

                  <label
                    className={`${styles.allGtkToggle} ${selectAllPeserta ? styles.allGtkToggleActive : ''}`}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <input
                        type="checkbox"
                        checked={selectAllPeserta}
                        onChange={e => handleToggleSelectAll(e.target.checked)}
                        style={{ width: '18px', height: '18px', accentColor: '#059669', cursor: 'pointer' }}
                      />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0f172a' }}>
                          Seluruh GTK ({gurus.length} Orang)
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          Centang jika rapat dihadiri seluruh guru &amp; tenaga kependidikan
                        </div>
                      </div>
                    </div>
                  </label>

                  {!selectAllPeserta && (
                    <>
                      {/* Selected Chips */}
                      {selectedPeserta.length > 0 && (
                        <div className={styles.pesertaChipsWrap}>
                          {selectedPeserta.map(nama => (
                            <span key={nama} className={styles.pesertaChip}>
                              {nama}
                              <button
                                type="button"
                                onClick={() => handleTogglePeserta(nama)}
                                aria-label={`Hapus ${nama}`}
                              >
                                <i className="fas fa-times-circle"></i>
                              </button>
                            </span>
                          ))}
                          <button
                            type="button"
                            onClick={() => setSelectedPeserta([])}
                            style={{
                              padding: '3px 9px',
                              borderRadius: '999px',
                              border: '1px solid #fecaca',
                              background: '#fee2e2',
                              color: '#dc2626',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            Bersihkan Semua
                          </button>
                        </div>
                      )}

                      {/* Search & Custom Guest */}
                      <div style={{ display: 'flex', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
                        <div style={{ position: 'relative', flex: '1 1 200px' }}>
                          <i className={`fas fa-search ${styles.searchIcon}`}></i>
                          <input
                            type="text"
                            placeholder="Cari nama guru / staf..."
                            value={searchPeserta}
                            onChange={e => setSearchPeserta(e.target.value)}
                            className={styles.searchInput}
                          />
                        </div>
                        <div style={{ display: 'flex', gap: '6px', flex: '1 1 200px' }}>
                          <input
                            type="text"
                            placeholder="Tambah tamu / nama lain..."
                            value={customPesertaInput}
                            onChange={e => setCustomPesertaInput(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddCustomPeserta();
                              }
                            }}
                            style={{
                              flex: 1,
                              padding: '8px 10px',
                              borderRadius: '9px',
                              border: '1px solid #cbd5e1',
                              fontSize: '0.84rem',
                              minWidth: 0,
                            }}
                          />
                          <button
                            type="button"
                            onClick={handleAddCustomPeserta}
                            style={{
                              padding: '8px 12px',
                              borderRadius: '9px',
                              border: 'none',
                              background: '#0284c7',
                              color: '#ffffff',
                              fontWeight: 700,
                              fontSize: '0.8rem',
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <i className="fas fa-plus"></i> Tambah
                          </button>
                        </div>
                      </div>

                      {/* Checklist */}
                      <div className={styles.checkboxList}>
                        {filteredGurus.length === 0 ? (
                          <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '14px', fontSize: '0.82rem', color: '#94a3b8' }}>
                            Tidak ditemukan guru dengan kata kunci &ldquo;{searchPeserta}&rdquo;
                          </div>
                        ) : (
                          filteredGurus.map(g => {
                            const checked = selectedPeserta.includes(g.nama);
                            return (
                              <label
                                key={g.nama}
                                className={`${styles.checkboxItem} ${checked ? styles.checkboxItemChecked : ''}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => handleTogglePeserta(g.nama)}
                                  style={{ width: '16px', height: '16px', accentColor: '#059669', flexShrink: 0 }}
                                />
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.nama}</span>
                              </label>
                            );
                          })
                        )}
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <>
                {/* Ringkasan Step 1 */}
                <div className={styles.stepSummaryBanner}>
                  <span>
                    <strong><i className="fas fa-bullhorn"></i> {formData.agendaRapat}</strong>
                  </span>
                  <span>
                    <i className="far fa-calendar"></i> {formatTanggalIndo(formData.tanggal)} ({formData.waktu})
                  </span>
                  <span>
                    <i className="fas fa-map-marker-alt"></i> {formData.tempatRapat}
                  </span>
                  <span>
                    <i className="fas fa-users"></i> {pesertaCountLabel}
                  </span>
                </div>

                {/* Section 1 Step 2: Hasil Notulen */}
                <div className={styles.formSection}>
                  <div className={styles.sectionTitle}>
                    <span className={styles.sectionTitleLeft}>
                      <i className="fas fa-align-left"></i>
                      Hasil &amp; Keputusan Rapat <span style={{ color: '#ef4444' }}>*</span>
                    </span>
                    <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>
                      {wordCount} kata
                    </span>
                  </div>

                  {/* Quick Insert Toolbar */}
                  <div className={styles.editorToolbar}>
                    <button
                      type="button"
                      className={styles.editorBtn}
                      onClick={() => handleInsertTemplate('• ')}
                    >
                      <i className="fas fa-list-ul"></i> Poin (•)
                    </button>
                    <button
                      type="button"
                      className={styles.editorBtn}
                      onClick={() => handleInsertTemplate('1. ')}
                    >
                      <i className="fas fa-list-ol"></i> Nomor (1.)
                    </button>
                    <button
                      type="button"
                      className={styles.editorBtn}
                      onClick={() => handleInsertTemplate('PEMBAHASAN:\n1. ')}
                    >
                      + Pembahasan
                    </button>
                    <button
                      type="button"
                      className={styles.editorBtn}
                      onClick={() => handleInsertTemplate('\nKEPUTUSAN RAPAT:\n1. ')}
                    >
                      + Keputusan
                    </button>
                    <button
                      type="button"
                      className={styles.editorBtn}
                      onClick={() => handleInsertTemplate('\nTINDAK LANJUT / PJ:\n- ')}
                    >
                      + Tindak Lanjut
                    </button>
                  </div>

                  <div className={styles.formGroup}>
                    <textarea
                      ref={textareaRef}
                      rows={9}
                      value={formData.hasilNotulen}
                      onChange={e => setFormData({ ...formData, hasilNotulen: e.target.value })}
                      placeholder="Ketik ringkasan pembahasan, keputusan rapat, serta tindak lanjut di sini..."
                      style={{ lineHeight: 1.6, resize: 'vertical', minHeight: '180px' }}
                    />
                  </div>
                </div>

                {/* Section 2 Step 2: Dokumentasi Kegiatan */}
                <div className={styles.formSection}>
                  <div className={styles.sectionTitle}>
                    <span className={styles.sectionTitleLeft}>
                      <i className="fas fa-camera"></i>
                      Dokumentasi Kegiatan (Opsional)
                    </span>
                    {(dokumentasiFiles.length > 0 || existingDocLinks.length > 0) && (
                      <span className={styles.countBadge}>
                        {dokumentasiFiles.length + existingDocLinks.length} Foto/Link
                      </span>
                    )}
                  </div>

                  <div className={styles.uploadBtnGrid}>
                    <label
                      className={styles.uploadDropBtn}
                      style={{
                        border: '2px dashed #3b82f6',
                        color: '#2563eb',
                        background: '#eff6ff',
                      }}
                    >
                      <i className="fas fa-camera" style={{ fontSize: '1.25rem' }}></i>
                      <span>Ambil Foto (Kamera)</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        multiple
                        style={{ display: 'none' }}
                        onChange={async e => {
                          await handlePickPhotos(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    <label
                      className={styles.uploadDropBtn}
                      style={{
                        border: '2px dashed #10b981',
                        color: '#059669',
                        background: '#ecfdf5',
                      }}
                    >
                      <i className="fas fa-images" style={{ fontSize: '1.25rem' }}></i>
                      <span>Pilih dari Galeri</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        style={{ display: 'none' }}
                        onChange={async e => {
                          await handlePickPhotos(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  {/* Thumbnail Preview Foto Baru */}
                  {dokumentasiFiles.length > 0 && (
                    <div style={{ marginTop: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                        <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#047857' }}>
                          Foto siap diunggah ({dokumentasiFiles.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setDokumentasiFiles([])}
                          style={{
                            border: 'none',
                            background: 'none',
                            color: '#ef4444',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          <i className="fas fa-trash"></i> Hapus Semua
                        </button>
                      </div>
                      <div className={styles.photoThumbGrid}>
                        {filePreviews.map((url, idx) => (
                          <div key={idx} className={styles.photoThumbItem}>
                            <img src={url} alt={dokumentasiFiles[idx]?.name || `Foto ${idx + 1}`} />
                            <button
                              type="button"
                              className={styles.photoThumbRemove}
                              onClick={() =>
                                setDokumentasiFiles(prev => prev.filter((_, i) => i !== idx))
                              }
                              title="Hapus foto ini"
                            >
                              <i className="fas fa-times"></i>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Link Dokumentasi Tersimpan (saat Edit) */}
                  {existingDocLinks.length > 0 && (
                    <div style={{ marginTop: '12px' }}>
                      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '6px' }}>
                        Dokumentasi tersimpan sebelumnya:
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {existingDocLinks.map((url, idx) => (
                          <span
                            key={idx}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '4px 10px',
                              borderRadius: '8px',
                              background: '#f1f5f9',
                              border: '1px solid #cbd5e1',
                              fontSize: '0.78rem',
                            }}
                          >
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ color: '#2563eb', fontWeight: 600, textDecoration: 'none' }}
                            >
                              <i className="fas fa-image"></i> Lampiran {idx + 1}
                            </a>
                            <button
                              type="button"
                              onClick={() => handleRemoveExistingLink(idx)}
                              style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: 0 }}
                              title="Hapus link ini"
                            >
                              <i className="fas fa-times"></i>
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Toggle Link Eksternal Opsional */}
                  <div style={{ marginTop: '12px' }}>
                    <button
                      type="button"
                      onClick={() => setShowExternalLinkInput(v => !v)}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        color: '#0369a1',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <i className={`fas fa-chevron-${showExternalLinkInput ? 'up' : 'down'}`}></i>
                      {showExternalLinkInput ? 'Sembunyikan input link manual' : 'Atau tempel link Google Drive / URL foto manual'}
                    </button>

                    {showExternalLinkInput && (
                      <div className={styles.formGroup} style={{ marginTop: '8px' }}>
                        <input
                          type="text"
                          placeholder="https://drive.google.com/... (pisahkan dengan || jika lebih dari 1)"
                          value={formData.dokumentasi}
                          onChange={e => setFormData({ ...formData, dokumentasi: e.target.value })}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Sticky Footer */}
          <div className={styles.modalFooter}>
            {step === 1 ? (
              <>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={onClose}
                  disabled={saving}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  onClick={handleGoToStep2}
                >
                  Lanjut Isi Notulen <i className="fas fa-arrow-right"></i>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setStep(1)}
                  disabled={saving}
                >
                  <i className="fas fa-arrow-left"></i> Kembali
                </button>
                <button type="submit" className={styles.btnPrimary} disabled={saving}>
                  {saving ? (
                    <>
                      <i className="fas fa-spinner fa-spin"></i> Menyimpan...
                    </>
                  ) : (
                    <>
                      <i className="fas fa-save"></i>{' '}
                      {editingNotulen ? 'Simpan Perubahan' : 'Simpan Notulen'}
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
