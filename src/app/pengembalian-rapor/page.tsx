'use client';
import { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import Swal from 'sweetalert2';
import styles from './rapor.module.css';
import LoadingScreen from '@/components/LoadingScreen';

type TabMode = 'missing' | 'returned' | 'all';

function getTodayWib(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatTanggalWib(iso?: string): { dateLabel: string; timeLabel: string; excelDate: string } {
  if (!iso) return { dateLabel: '-', timeLabel: '', excelDate: '-' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { dateLabel: '-', timeLabel: '', excelDate: '-' };

  const dateLabel = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);

  const excelDate = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(d);

  const timeLabel =
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d) + ' WIB';

  return { dateLabel, timeLabel, excelDate };
}

export default function PengembalianRaporPage() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);

  // Tab & Filter state
  const [activeTab, setActiveTab] = useState<TabMode>('missing');
  const [filterKelas, setFilterKelas] = useState('Semua');
  const [searchName, setSearchName] = useState('');
  const [filterTanggal, setFilterTanggal] = useState('');

  // Modals state
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showInputModal, setShowInputModal] = useState(false);

  // Form states
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [inputSearch, setInputSearch] = useState('');
  const [inputTanggal, setInputTanggal] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isAdmin = user?.role?.toLowerCase() === 'admin';

  const fetchData = async () => {
    try {
      const res = await fetch('/api/rapor');
      const json = await res.json();
      if (json.success) {
        setData(json);
        setStartDate(json.startDate || '');
        setEndDate(json.endDate || '');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const storedUser = localStorage.getItem('keren_user_data');
    if (storedUser) setUser(JSON.parse(storedUser));
    setInputTanggal(getTodayWib());
    fetchData();
  }, []);

  const returnedList: any[] = data?.returnedList || [];
  const missingList: any[] = data?.missingList || [];
  const allActive: any[] = data?.allActive || [];

  const returnedByNis = useMemo(() => {
    const map = new Map<string, any>();
    for (const r of returnedList) {
      map.set(r.nis, r);
    }
    return map;
  }, [returnedList]);

  const allCombinedList = useMemo(() => {
    return allActive
      .map((s: any) => {
        const ret = returnedByNis.get(s.nis);
        return {
          ...s,
          isReturned: Boolean(ret),
          waktu: ret?.waktu || '',
          tanggal: ret?.tanggal || '',
        };
      })
      .sort((a: any, b: any) => {
        if (a.kelas !== b.kelas) return a.kelas.localeCompare(b.kelas);
        return a.nama.localeCompare(b.nama);
      });
  }, [allActive, returnedByNis]);

  const kelasOptions = useMemo(() => {
    const set = new Set<string>();
    (data?.rekap || []).forEach((r: any) => {
      if (r.kelas) set.add(r.kelas);
    });
    return ['Semua', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [data?.rekap]);

  const queryLower = searchName.trim().toLowerCase();

  const filteredMissing = useMemo(() => {
    return missingList.filter((s: any) => {
      const matchKelas = filterKelas === 'Semua' || s.kelas === filterKelas;
      const matchName =
        !queryLower ||
        s.nama.toLowerCase().includes(queryLower) ||
        String(s.nis).toLowerCase().includes(queryLower);
      return matchKelas && matchName;
    });
  }, [missingList, filterKelas, queryLower]);

  const filteredReturned = useMemo(() => {
    return returnedList.filter((s: any) => {
      const matchKelas = filterKelas === 'Semua' || s.kelas === filterKelas;
      const matchName =
        !queryLower ||
        s.nama.toLowerCase().includes(queryLower) ||
        String(s.nis).toLowerCase().includes(queryLower);
      const matchTanggal = !filterTanggal || s.tanggal === filterTanggal;
      return matchKelas && matchName && matchTanggal;
    });
  }, [returnedList, filterKelas, queryLower, filterTanggal]);

  const filteredAll = useMemo(() => {
    return allCombinedList.filter((s: any) => {
      const matchKelas = filterKelas === 'Semua' || s.kelas === filterKelas;
      const matchName =
        !queryLower ||
        s.nama.toLowerCase().includes(queryLower) ||
        String(s.nis).toLowerCase().includes(queryLower);
      const matchTanggal = !filterTanggal || s.tanggal === filterTanggal;
      return matchKelas && matchName && matchTanggal;
    });
  }, [allCombinedList, filterKelas, queryLower, filterTanggal]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await fetch('/api/rapor', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startDate, endDate }),
      });
      setShowConfigModal(false);
      Swal.fire({
        icon: 'success',
        title: 'Berhasil',
        text: 'Pengaturan tanggal berhasil disimpan!',
        timer: 2000,
        showConfirmButton: false,
      });
      setLoading(true);
      fetchData();
    } catch (e) {
      Swal.fire('Error', 'Gagal menyimpan pengaturan', 'error');
    }
    setIsSubmitting(false);
  };

  const handleSaveInput = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent) {
      return Swal.fire({
        icon: 'warning',
        title: 'Peringatan',
        text: 'Pilih siswa terlebih dahulu!',
      });
    }

    setIsSubmitting(true);
    try {
      await fetch('/api/rapor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nis: selectedStudent.nis,
          nama: selectedStudent.nama,
          kelas: selectedStudent.kelas,
          tanggal: inputTanggal || getTodayWib(),
        }),
      });
      setShowInputModal(false);
      setInputSearch('');
      setSelectedStudent(null);
      setInputTanggal(getTodayWib());
      Swal.fire({
        icon: 'success',
        title: 'Sukses',
        text: `Data pengembalian rapor atas nama ${selectedStudent.nama} berhasil disimpan.`,
        timer: 2500,
        showConfirmButton: false,
      });
      setLoading(true);
      fetchData();
    } catch (e) {
      Swal.fire('Error', 'Gagal menyimpan data pengembalian rapor', 'error');
    }
    setIsSubmitting(false);
  };

  const exportToExcel = () => {
    if (!data) return;

    const missingSource = filterKelas === 'Semua' ? missingList : missingList.filter((s: any) => s.kelas === filterKelas);
    const returnedSource =
      filterKelas === 'Semua' ? returnedList : returnedList.filter((s: any) => s.kelas === filterKelas);

    const exportMissing = missingSource.map((s: any, idx: number) => ({
      No: idx + 1,
      NIS: s.nis,
      'Nama Siswa': s.nama,
      Kelas: s.kelas,
    }));

    const exportReturned = returnedSource.map((s: any, idx: number) => {
      const fmt = formatTanggalWib(s.waktu);
      return {
        No: idx + 1,
        NIS: s.nis,
        'Nama Siswa': s.nama,
        Kelas: s.kelas,
        'Tanggal Pengembalian': fmt.excelDate,
        'Jam (WIB)': fmt.timeLabel,
      };
    });

    const wb = XLSX.utils.book_new();
    const wsMissing = XLSX.utils.json_to_sheet(
      exportMissing.length > 0 ? exportMissing : [{ Keterangan: 'Semua siswa sudah mengembalikan rapor' }]
    );
    const wsReturned = XLSX.utils.json_to_sheet(
      exportReturned.length > 0 ? exportReturned : [{ Keterangan: 'Belum ada data pengembalian' }]
    );

    XLSX.utils.book_append_sheet(wb, wsMissing, 'Belum Mengembalikan');
    XLSX.utils.book_append_sheet(wb, wsReturned, 'Sudah Mengembalikan');

    const suffix = filterKelas === 'Semua' ? '' : `_Kelas_${filterKelas}`;
    XLSX.writeFile(wb, `Data_Pengembalian_Rapor${suffix}.xlsx`);
  };

  if (loading) {
    return <LoadingScreen />;
  }
  if (!data)
    return (
      <div className={styles.loading}>
        <i
          className="fa-solid fa-triangle-exclamation"
          style={{ fontSize: '3rem', color: '#ef4444', marginBottom: '16px' }}
        ></i>
        <div>Gagal memuat data dari server. Silakan muat ulang halaman.</div>
      </div>
    );

  // Autocomplete filtering for Input Modal
  const searchResults =
    inputSearch.length > 2
      ? allActive.filter(
          (s: any) =>
            s.nama.toLowerCase().includes(inputSearch.toLowerCase()) ||
            String(s.nis).includes(inputSearch)
        )
      : [];

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.titleArea}>
          <h1>Pengembalian Rapor</h1>
          <p>Pantau status &amp; cek tanggal pengembalian rapor siswa</p>
          {data?.startDate && (
            <span
              style={{
                fontSize: '0.9rem',
                color: '#3b82f6',
                background: '#eff6ff',
                padding: '4px 8px',
                borderRadius: '4px',
                marginTop: '8px',
                display: 'inline-block',
              }}
            >
              <i className="fa-regular fa-calendar"></i> Filter Aktif: {data.startDate} s/d{' '}
              {data.endDate || 'Sekarang'}
            </span>
          )}
        </div>

        <div className={styles.actionArea}>
          <button className={styles.btnExcel} onClick={exportToExcel}>
            <i className="fa-solid fa-file-excel"></i> Export Excel
          </button>

          {isAdmin && (
            <>
              <button className={styles.btnSecondary} onClick={() => setShowConfigModal(true)}>
                <i className="fa-solid fa-gear"></i> Atur Tanggal
              </button>
              <button
                className={styles.btnPrimary}
                onClick={() => {
                  setInputTanggal(getTodayWib());
                  setShowInputModal(true);
                }}
              >
                <i className="fa-solid fa-plus"></i> Input Pengembalian
              </button>
            </>
          )}
        </div>
      </div>

      <div className={styles.rekapGrid}>
        {data?.rekap?.map((r: any, idx: number) => {
          const isDanger = r.missing > 0;
          const isSelected = filterKelas === r.kelas;
          return (
            <div
              key={idx}
              className={`${styles.rekapCard} ${isDanger ? styles.danger : styles.success} ${
                isSelected ? styles.rekapCardSelected : ''
              }`}
              onClick={() => setFilterKelas(isSelected ? 'Semua' : r.kelas)}
              title={isSelected ? 'Klik untuk tampilkan semua kelas' : `Filter Kelas ${r.kelas}`}
            >
              <div className={styles.cardTitle}>Kelas {r.kelas}</div>
              <div className={styles.cardStats}>
                <span>Total: {r.total}</span>
                <span>Kembali: {r.returned}</span>
              </div>
              <div className={styles.cardMissing}>
                {r.missing}{' '}
                <span style={{ fontSize: '0.9rem', color: '#64748b', fontWeight: 'normal' }}>
                  Belum
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className={styles.tableSection}>
        {/* Tabs Switcher */}
        <div className={styles.tabsBar}>
          <button
            type="button"
            className={`${styles.tabBtn} ${
              activeTab === 'missing' ? styles.tabBtnActiveMissing : ''
            }`}
            onClick={() => setActiveTab('missing')}
          >
            <i className="fa-solid fa-clock"></i>
            <span>Belum Mengembalikan</span>
            <span className={styles.tabCount}>{missingList.length}</span>
          </button>

          <button
            type="button"
            className={`${styles.tabBtn} ${
              activeTab === 'returned' ? styles.tabBtnActiveReturned : ''
            }`}
            onClick={() => setActiveTab('returned')}
          >
            <i className="fa-solid fa-calendar-check"></i>
            <span>Sudah Mengembalikan</span>
            <span className={styles.tabCount}>{returnedList.length}</span>
          </button>

          <button
            type="button"
            className={`${styles.tabBtn} ${activeTab === 'all' ? styles.tabBtnActiveAll : ''}`}
            onClick={() => setActiveTab('all')}
          >
            <i className="fa-solid fa-magnifying-glass"></i>
            <span>Cek Semua Siswa</span>
            <span className={styles.tabCount}>{allCombinedList.length}</span>
          </button>
        </div>

        <div className={styles.tableHeader}>
          <h2>
            {activeTab === 'missing'
              ? 'Daftar Belum Mengembalikan'
              : activeTab === 'returned'
              ? 'Riwayat & Tanggal Pengembalian Rapor'
              : 'Cek Status & Tanggal Pengembalian Siswa'}
          </h2>

          <div className={styles.filters}>
            <input
              type="text"
              className={styles.input}
              placeholder="Cari nama / NIS siswa..."
              value={searchName}
              onChange={(e) => setSearchName(e.target.value)}
            />
            <select
              className={styles.select}
              value={filterKelas}
              onChange={(e) => setFilterKelas(e.target.value)}
            >
              <option value="Semua">Semua Kelas</option>
              {kelasOptions
                .filter((k) => k !== 'Semua')
                .map((k: string) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
            </select>

            {(activeTab === 'returned' || activeTab === 'all') && (
              <div className={styles.dateFilterWrap}>
                <input
                  type="date"
                  className={styles.input}
                  value={filterTanggal}
                  onChange={(e) => setFilterTanggal(e.target.value)}
                  title="Filter berdasarkan tanggal pengembalian"
                />
                {filterTanggal && (
                  <button
                    type="button"
                    className={styles.clearDateBtn}
                    onClick={() => setFilterTanggal('')}
                    title="Reset filter tanggal"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className={styles.tableResponsive}>
          {activeTab === 'missing' && (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>No</th>
                  <th>NIS</th>
                  <th>Nama Siswa</th>
                  <th>Kelas</th>
                </tr>
              </thead>
              <tbody>
                {filteredMissing.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center' }}>
                      Semua siswa di filter ini sudah mengembalikan rapor! 🎉
                    </td>
                  </tr>
                ) : (
                  filteredMissing.map((s: any, idx: number) => (
                    <tr key={s.nis || idx}>
                      <td>{idx + 1}</td>
                      <td>{s.nis}</td>
                      <td>{s.nama}</td>
                      <td>
                        <span
                          style={{
                            background: '#f1f5f9',
                            padding: '4px 8px',
                            borderRadius: '4px',
                            fontSize: '0.9rem',
                            fontWeight: 600,
                          }}
                        >
                          {s.kelas}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'returned' && (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>No</th>
                  <th>NIS</th>
                  <th>Nama Siswa</th>
                  <th>Kelas</th>
                  <th>Tanggal Pengembalian</th>
                </tr>
              </thead>
              <tbody>
                {filteredReturned.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: '#64748b' }}>
                      Tidak ada data pengembalian rapor untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredReturned.map((s: any, idx: number) => {
                    const fmt = formatTanggalWib(s.waktu);
                    return (
                      <tr key={s.nis || idx}>
                        <td>{idx + 1}</td>
                        <td>{s.nis}</td>
                        <td style={{ fontWeight: 600 }}>{s.nama}</td>
                        <td>
                          <span
                            style={{
                              background: '#f1f5f9',
                              padding: '4px 8px',
                              borderRadius: '4px',
                              fontSize: '0.9rem',
                              fontWeight: 600,
                            }}
                          >
                            {s.kelas}
                          </span>
                        </td>
                        <td>
                          <div className={styles.dateCell}>
                            <span className={styles.dateMain}>
                              <i
                                className="fa-regular fa-calendar-check"
                                style={{ color: '#059669', marginRight: '6px' }}
                              ></i>
                              {fmt.dateLabel}
                            </span>
                            {fmt.timeLabel && (
                              <span className={styles.dateTime}>Pukul {fmt.timeLabel}</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'all' && (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>No</th>
                  <th>NIS</th>
                  <th>Nama Siswa</th>
                  <th>Kelas</th>
                  <th>Status</th>
                  <th>Tanggal Pengembalian</th>
                </tr>
              </thead>
              <tbody>
                {filteredAll.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: '#64748b' }}>
                      Data siswa tidak ditemukan untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredAll.map((s: any, idx: number) => {
                    const fmt = formatTanggalWib(s.waktu);
                    return (
                      <tr key={s.nis || idx}>
                        <td>{idx + 1}</td>
                        <td>{s.nis}</td>
                        <td style={{ fontWeight: 600 }}>{s.nama}</td>
                        <td>
                          <span
                            style={{
                              background: '#f1f5f9',
                              padding: '4px 8px',
                              borderRadius: '4px',
                              fontSize: '0.9rem',
                              fontWeight: 600,
                            }}
                          >
                            {s.kelas}
                          </span>
                        </td>
                        <td>
                          {s.isReturned ? (
                            <span className={styles.statusBadgeReturned}>
                              <i className="fa-solid fa-circle-check"></i> Sudah Kembali
                            </span>
                          ) : (
                            <span className={styles.statusBadgeMissing}>
                              <i className="fa-solid fa-circle-xmark"></i> Belum Kembali
                            </span>
                          )}
                        </td>
                        <td>
                          {s.isReturned ? (
                            <div className={styles.dateCell}>
                              <span className={styles.dateMain}>{fmt.dateLabel}</span>
                              {fmt.timeLabel && (
                                <span className={styles.dateTime}>Pukul {fmt.timeLabel}</span>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* MODAL CONFIG */}
      {showConfigModal && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <h2 className={styles.modalTitle}>Pengaturan Rentang Tanggal</h2>
            <form onSubmit={handleSaveConfig}>
              <div className={styles.formGroup}>
                <label>Tanggal Mulai</label>
                <input
                  type="date"
                  className={styles.input}
                  style={{ width: '100%' }}
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className={styles.formGroup}>
                <label>Tanggal Akhir (Opsional)</label>
                <input
                  type="date"
                  className={styles.input}
                  style={{ width: '100%' }}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setShowConfigModal(false)}
                >
                  Batal
                </button>
                <button type="submit" className={styles.btnPrimary} disabled={isSubmitting}>
                  Simpan Pengaturan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL INPUT PENGEMBALIAN */}
      {showInputModal && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent} style={{ overflow: 'visible' }}>
            <h2 className={styles.modalTitle}>Input Pengembalian Rapor</h2>
            <form onSubmit={handleSaveInput}>
              <div className={styles.formGroup} style={{ position: 'relative' }}>
                <label>Cari Nama / NIS Siswa</label>
                <input
                  type="text"
                  className={styles.input}
                  style={{ width: '100%' }}
                  placeholder="Ketik nama atau NIS..."
                  value={
                    selectedStudent
                      ? `${selectedStudent.nis} - ${selectedStudent.nama}`
                      : inputSearch
                  }
                  onChange={(e) => {
                    setInputSearch(e.target.value);
                    setSelectedStudent(null);
                  }}
                />
                {!selectedStudent && searchResults.length > 0 && (
                  <div className={styles.suggestions}>
                    {searchResults.map((s: any, idx: number) => (
                      <div
                        key={idx}
                        className={styles.suggestionItem}
                        onClick={() => {
                          setSelectedStudent(s);
                          setInputSearch('');
                        }}
                      >
                        <strong>{s.nis}</strong> - {s.nama}{' '}
                        <span style={{ float: 'right', color: '#64748b' }}>{s.kelas}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className={styles.formGroup}>
                <label>Tanggal Pengembalian</label>
                <input
                  type="date"
                  className={styles.input}
                  style={{ width: '100%' }}
                  value={inputTanggal}
                  onChange={(e) => setInputTanggal(e.target.value)}
                />
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setShowInputModal(false)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className={styles.btnPrimary}
                  disabled={!selectedStudent || isSubmitting}
                >
                  {isSubmitting ? 'Menyimpan...' : 'Tandai Dikembalikan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
