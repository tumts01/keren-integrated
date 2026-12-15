import { canAccessSpmbPembayaran } from '@/lib/auth-session';

export type NavCategoryId =
  | 'utama'
  | 'akademik'
  | 'administrasi'
  | 'event'
  | 'keuangan'
  | 'lainnya';

export interface NavSubItem {
  name: string;
  path: string;
  icon?: string;
  description?: string;
  subItems?: { name: string; path: string }[];
}

export interface NavMenuItem {
  name: string;
  path: string;
  icon: string;
  description?: string;
  accentBg?: string;
  accentColor?: string;
  subItems?: NavSubItem[];
}

export interface NavCategory {
  id: NavCategoryId;
  title: string;
  shortTitle: string;
  icon: string;
  accentBg: string;
  accentColor: string;
  items: NavMenuItem[];
}

export interface FlatNavEntry {
  name: string;
  displayName: string;
  parentName?: string;
  path: string;
  icon: string;
  categoryId: NavCategoryId;
  categoryTitle: string;
  accentBg: string;
  accentColor: string;
  description?: string;
}

export interface NavUserContext {
  role?: string | null;
  nama?: string | null;
  jabatan?: string | null;
}

export const FAVORITES_STORAGE_KEY = 'keren_favorite_menus';
export const RECENT_STORAGE_KEY = 'keren_recent_menus';
export const NAV_PREFS_EVENT = 'keren_nav_prefs_updated';
const MAX_RECENT_ITEMS = 8;

export function buildNavigationCategories(ctx: NavUserContext = {}): NavCategory[] {
  const role = String(ctx.role || '').trim().toLowerCase();
  const nama = String(ctx.nama || '').trim().toLowerCase();
  const jabatan = String(ctx.jabatan || '').trim();

  const isAdmin = role === 'admin' || role === 'pimpinan';
  const isIzzatul = nama.includes('izzatul ulfa');
  const showKeuangan = isAdmin || isIzzatul;
  const showSpmbPembayaran = canAccessSpmbPembayaran({ role: ctx.role, jabatan });

  return [
    {
      id: 'utama',
      title: 'Utama',
      shortTitle: 'Utama',
      icon: 'fa-compass',
      accentBg: '#ECFDF5',
      accentColor: '#059669',
      items: [
        {
          name: 'Dashboard',
          path: '/',
          icon: 'fa-chart-pie',
          description: 'Ringkasan data & aktivitas harian',
          accentBg: '#ECFDF5',
          accentColor: '#059669',
        },
        {
          name: 'Pengumuman',
          path: '/pengumuman',
          icon: 'fa-bullhorn',
          description: 'Informasi & edaran resmi madrasah',
          accentBg: '#FEF3C7',
          accentColor: '#D97706',
        },
        {
          name: 'Absensi GTK',
          path: '/absensi-gtk',
          icon: 'fa-user-check',
          description: 'Kehadiran harian guru & tenaga kependidikan',
          accentBg: '#DBEAFE',
          accentColor: '#2563EB',
        },
        ...(isAdmin
          ? [
              {
                name: 'User Login Guru',
                path: '/user-guru',
                icon: 'fa-user-lock',
                description: 'Kelola akun, hak akses & PIN login GTK',
                accentBg: '#F3E8FF',
                accentColor: '#7C3AED',
              },
            ]
          : []),
      ],
    },
    {
      id: 'akademik',
      title: 'Akademik & KBM',
      shortTitle: 'Akademik',
      icon: 'fa-graduation-cap',
      accentBg: '#EFF6FF',
      accentColor: '#2563EB',
      items: [
        {
          name: 'Data Guru & Staf',
          path: '/guru',
          icon: 'fa-chalkboard-teacher',
          description: 'Biodata & kepegawaian pendidik',
          accentBg: '#EFF6FF',
          accentColor: '#2563EB',
        },
        {
          name: 'Data Siswa',
          path: '/siswa',
          icon: 'fa-users',
          description: 'Database induk seluruh murid aktif',
          accentBg: '#E0F2FE',
          accentColor: '#0284C7',
        },
        {
          name: 'Buku Induk',
          path: '/buku-induk-parent',
          icon: 'fa-book-open',
          description: 'Cetak buku induk, verifikasi ortu, DKN & legger',
          accentBg: '#EEF2FF',
          accentColor: '#4F46E5',
          subItems: [
            { name: 'Cetak Buku Induk', path: '/buku-induk', icon: 'fa-print', description: 'Cetak lembar buku induk murid' },
            { name: 'Verifikasi Data Ortu', path: '/buku-induk/verifikasi', icon: 'fa-user-shield', description: 'Validasi pembaruan biodata orang tua' },
            { name: 'DKN (Daftar Kumpulan Nilai)', path: '/buku-induk/dkn', icon: 'fa-table', description: 'Rekapitulasi kumpulan nilai murid' },
            { name: 'Upload Legger', path: '/buku-induk/upload', icon: 'fa-file-upload', description: 'Unggah nilai legger semester' },
            { name: 'Upload Ekstra', path: '/buku-induk/ekstrakurikuler', icon: 'fa-futbol', description: 'Unggah nilai ekstrakurikuler' },
          ],
        },
        {
          name: 'Data Kelas',
          path: '/kelas',
          icon: 'fa-chalkboard',
          description: 'Rombongan belajar & wali kelas',
          accentBg: '#F0FDFA',
          accentColor: '#0D9488',
        },
        {
          name: 'Presensi & Jurnal',
          path: '/presensi',
          icon: 'fa-calendar-check',
          description: 'Absensi siswa, piket & jurnal mengajar',
          accentBg: '#ECFDF5',
          accentColor: '#059669',
        },
        {
          name: 'Presensi Gerbang',
          path: '/presensi-gate',
          icon: 'fa-id-card',
          description: 'Scan kartu RFID kehadiran gerbang',
          accentBg: '#DCFCE7',
          accentColor: '#16A34A',
        },
        {
          name: 'Eco-Poin',
          path: '/eco-poin',
          icon: 'fa-recycle',
          description: 'Tabungan botol plastik & tukar poin RFID',
          accentBg: '#ECFCCB',
          accentColor: '#65A30D',
        },
        {
          name: 'Dispo Siswa',
          path: '/dispo-parent',
          icon: 'fa-user-clock',
          description: 'Keterlambatan, apresiasi & poin ketertiban',
          accentBg: '#FEF2F2',
          accentColor: '#DC2626',
          subItems: [
            { name: 'Keterlambatan', path: '/dispo', icon: 'fa-clock', description: 'Pencatatan izin & keterlambatan murid' },
            { name: 'Apresiasi & Pelanggaran', path: '/dispo/poin', icon: 'fa-balance-scale', description: 'Rekap poin prestasi & tata tertib' },
          ],
        },
        {
          name: 'Jadwal Mengajar',
          path: '/jadwal-mengajar',
          icon: 'fa-clock',
          description: 'Jadwal pelajaran & distribusi jam guru',
          accentBg: '#FFF7ED',
          accentColor: '#EA580C',
        },
        {
          name: 'Pengembalian Rapor',
          path: '/pengembalian-rapor',
          icon: 'fa-file-signature',
          description: 'Monitoring pengumpulan & pengembalian rapor',
          accentBg: '#FDF4FF',
          accentColor: '#C026D3',
        },
        {
          name: 'Kendaraan Siswa',
          path: '/kendaraan-siswa',
          icon: 'fa-motorcycle',
          description: 'Pendataan & perizinan kendaraan murid',
          accentBg: '#F1F5F9',
          accentColor: '#475569',
        },
        {
          name: 'EMIS & VervalPD',
          path: '/emis-parent',
          icon: 'fa-database',
          description: 'Pemadanan data EMIS & VervalPD',
          accentBg: '#ECFEFF',
          accentColor: '#0891B2',
          subItems: [
            { name: 'EMIS', path: '/emis', icon: 'fa-server', description: 'Kelola & pantau kelengkapan data EMIS' },
            { name: 'VervalPD', path: '/vervalpd', icon: 'fa-check-double', description: 'Verifikasi dan validasi peserta didik' },
          ],
        },
        {
          name: 'Perangkat Ujian',
          path: '/perangkat-ujian-parent',
          icon: 'fa-file-alt',
          description: 'Administrasi ujian, susulan, STS & rapor PK',
          accentBg: '#F5F3FF',
          accentColor: '#7C3AED',
          subItems: [
            { name: 'Mapping Foto', path: '/perangkat-ujian/mapping-foto', icon: 'fa-id-badge', description: 'Pemetaan foto kartu peserta ujian' },
            { name: 'Sekretaris', path: '/perangkat-ujian', icon: 'fa-clipboard-list', description: 'Perangkat administrasi sekretaris ujian' },
            { name: 'Bendahara', path: '/perangkat-ujian/bendahara', icon: 'fa-coins', description: 'Honorarium & anggaran kepanitiaan ujian' },
            { name: 'Susulan', path: '/perangkat-ujian/susulan', icon: 'fa-redo-alt', description: 'Pendataan & pemantauan ujian susulan' },
            { name: 'STS', path: '/perangkat-ujian/sts', icon: 'fa-file-contract', description: 'Administrasi Sumatif Tengah Semester' },
            { name: 'Nilai Program Khusus', path: '/nilai-siswa', icon: 'fa-award', description: 'Input nilai & cetak rapor program khusus' },
          ],
        },
      ],
    },
    {
      id: 'administrasi',
      title: 'Administrasi',
      shortTitle: 'Admin',
      icon: 'fa-briefcase',
      accentBg: '#FEF3C7',
      accentColor: '#D97706',
      items: [
        {
          name: 'Persuratan',
          path: '/persuratan',
          icon: 'fa-envelope-open-text',
          description: 'Penomoran surat keluar, surat tugas & arsip',
          accentBg: '#FEF3C7',
          accentColor: '#D97706',
        },
        {
          name: 'Loker Digital',
          path: '/loker-digital',
          icon: 'fa-folder-open',
          description: 'Penyimpanan berkas pribadi & dokumen GTK',
          accentBg: '#FFEDD5',
          accentColor: '#EA580C',
        },
        {
          name: 'SPMB',
          path: '/spmb-parent',
          icon: 'fa-user-graduate',
          description: 'Penerimaan murid baru, wawancara & kelas',
          accentBg: '#ECFDF5',
          accentColor: '#059669',
          subItems: [
            { name: 'Pendaftaran', path: '/spmb', icon: 'fa-edit', description: 'Formulir & kelola pendaftaran SPMB' },
            { name: 'Rekap Data Siswa', path: '/spmb/rekap', icon: 'fa-list-alt', description: 'Tabel pendaftar, status penerimaan & ekspor' },
            { name: 'Pemantauan Input', path: '/spmb/pemantauan', icon: 'fa-chart-line', description: 'Statistik progres pendaftaran per jalur' },
            { name: 'Pemetaan Kelas', path: '/spmb/pemetaan-kelas', icon: 'fa-sitemap', description: 'Penempatan rombel calon murid baru' },
            ...(showSpmbPembayaran
              ? [
                  {
                    name: 'Pembayaran',
                    path: '/spmb/pembayaran',
                    icon: 'fa-money-check-alt',
                    description: 'Daftar ulang & angsuran DPP murid baru',
                  },
                ]
              : []),
          ],
        },
        {
          name: 'Data Prestasi',
          path: '/prestasi',
          icon: 'fa-trophy',
          description: 'Rekap kejuaraan murid, guru & staf',
          accentBg: '#FEF9C3',
          accentColor: '#CA8A04',
        },
        {
          name: 'Arsip Foto',
          path: '/arsip-foto',
          icon: 'fa-images',
          description: 'Galeri dokumentasi kegiatan madrasah',
          accentBg: '#FCE7F3',
          accentColor: '#DB2777',
        },
        {
          name: 'Sajian Data',
          path: '/sajian-data',
          icon: 'fa-chart-pie',
          description: 'Visualisasi statistik & profil madrasah',
          accentBg: '#E0E7FF',
          accentColor: '#4F46E5',
        },
        {
          name: 'Jurnal & LPJ Kegiatan',
          path: '/jurnal-kegiatan-parent',
          icon: 'fa-book-open',
          description: 'Jurnal kegiatan kepanitiaan & laporan diklat',
          accentBg: '#E0F2FE',
          accentColor: '#0284C7',
          subItems: [
            { name: 'Jurnal Kegiatan', path: '/jurnal-kegiatan', icon: 'fa-book', description: 'Catatan pelaksanaan kegiatan madrasah' },
            { name: 'Laporan Diklat', path: '/laporan-diklat', icon: 'fa-certificate', description: 'LPJ pelatihan & pengembangan diri GTK' },
          ],
        },
        {
          name: 'Survey Madrasah',
          path: '/survey-madrasah',
          icon: 'fa-poll-h',
          description: 'Kuesioner kepuasan & evaluasi layanan',
          accentBg: '#F3E8FF',
          accentColor: '#9333EA',
        },
        {
          name: 'Penilaian Diri',
          path: '/penilaian-diri',
          icon: 'fa-clipboard-check',
          description: 'Instrumen karakter & pembiasaan murid',
          accentBg: '#CCFBF1',
          accentColor: '#0D9488',
        },
      ],
    },
    {
      id: 'event',
      title: 'Event Madrasah',
      shortTitle: 'Event',
      icon: 'fa-medal',
      accentBg: '#FCE7F3',
      accentColor: '#DB2777',
      items: [
        {
          name: 'AKSI',
          path: '/aksi',
          icon: 'fa-star',
          description: 'Ajang kreasi, bakat & kompetisi murid',
          accentBg: '#FEF3C7',
          accentColor: '#D97706',
        },
        {
          name: 'Olimpiade & Seni',
          path: '/olimpiade-parent',
          icon: 'fa-medal',
          description: 'Pendaftaran, CBT olimpiade & penilaian juri seni',
          accentBg: '#FCE7F3',
          accentColor: '#DB2777',
          subItems: [
            { name: 'Pendaftaran', path: '/olimpiade-seni', icon: 'fa-user-plus', description: 'Registrasi peserta olimpiade & lomba seni' },
            { name: 'Rekap Data', path: '/olimpiade-seni/rekap', icon: 'fa-table', description: 'Data peserta & verifikasi pendaftaran' },
            { name: 'Juri Lomba Seni', path: '/olimpiade-seni/admin-juri', icon: 'fa-gavel', description: 'Panel penilaian dewan juri lomba seni' },
            { name: 'Monitoring CBT & Sesi', path: '/olimpiade-seni/cbt-monitoring', icon: 'fa-desktop', description: 'Pantau ujian CBT & sesi peserta' },
            { name: 'Monitoring Pemenang', path: '/olimpiade-seni/monitoring', icon: 'fa-crown', description: 'Klasemen nilai & daftar juara lomba' },
            { name: 'Bank Soal CBT', path: '/olimpiade-seni/admin-soal', icon: 'fa-layer-group', description: 'Kelola butir soal ujian olimpiade' },
          ],
        },
      ],
    },
    {
      id: 'keuangan',
      title: 'Keuangan',
      shortTitle: 'Keuangan',
      icon: 'fa-coins',
      accentBg: '#DCFCE7',
      accentColor: '#15803D',
      items: [
        ...(showKeuangan
          ? [
              {
                name: 'Bendahara',
                path: '/bendahara',
                icon: 'fa-wallet',
                description: 'Kas madrasah & pembukuan bendahara',
                accentBg: '#DCFCE7',
                accentColor: '#15803D',
              },
              {
                name: 'Pembayaran',
                path: '/pembayaran',
                icon: 'fa-money-bill-wave',
                description: 'Pencatatan & rekap pembayaran',
                accentBg: '#ECFDF5',
                accentColor: '#059669',
              },
              {
                name: 'Nota Bon',
                path: '/bon',
                icon: 'fa-file-invoice-dollar',
                description: 'Pengajuan & laporan realisasi belanja',
                accentBg: '#EDE9FE',
                accentColor: '#6D28D9',
              },
            ]
          : []),
        {
          name: 'Bantuan PIP',
          path: '/keuangan/pip',
          icon: 'fa-hand-holding-heart',
          description: 'Data nominasi & penerima bantuan PIP',
          accentBg: '#FFE4E6',
          accentColor: '#E11D48',
        },
      ],
    },
    {
      id: 'lainnya',
      title: 'Lainnya',
      shortTitle: 'Lainnya',
      icon: 'fa-ellipsis-h',
      accentBg: '#F1F5F9',
      accentColor: '#475569',
      items: [
        ...(isAdmin
          ? [
              {
                name: 'Buku Tamu',
                path: '/buku-tamu',
                icon: 'fa-address-book',
                description: 'Buku kunjungan tamu & instansi luar',
                accentBg: '#E0F2FE',
                accentColor: '#0369A1',
              },
            ]
          : []),
        {
          name: "Game's Zone",
          path: '/games-zone',
          icon: 'fa-gamepad',
          description: 'Permainan edukatif & hiburan interaktif',
          accentBg: '#F3E8FF',
          accentColor: '#7E22CE',
        },
        {
          name: 'Panduan',
          path: '/panduan',
          icon: 'fa-book-reader',
          description: 'Dokumentasi & petunjuk pemakaian aplikasi',
          accentBg: '#FEF3C7',
          accentColor: '#B45309',
        },
      ],
    },
  ];
}

export function flattenNavigationEntries(categories: NavCategory[]): FlatNavEntry[] {
  const result: FlatNavEntry[] = [];

  for (const cat of categories) {
    for (const item of cat.items) {
      const accentBg = item.accentBg || cat.accentBg;
      const accentColor = item.accentColor || cat.accentColor;

      if (!item.subItems || item.subItems.length === 0) {
        result.push({
          name: item.name,
          displayName: item.name,
          path: item.path,
          icon: item.icon,
          categoryId: cat.id,
          categoryTitle: cat.title,
          accentBg,
          accentColor,
          description: item.description,
        });
      } else {
        for (const sub of item.subItems) {
          if (!sub.subItems || sub.subItems.length === 0) {
            result.push({
              name: sub.name,
              displayName: `${item.name} › ${sub.name}`,
              parentName: item.name,
              path: sub.path,
              icon: sub.icon || item.icon,
              categoryId: cat.id,
              categoryTitle: cat.title,
              accentBg,
              accentColor,
              description: sub.description || item.description,
            });
          } else {
            for (const ss of sub.subItems) {
              result.push({
                name: ss.name,
                displayName: `${item.name} › ${sub.name} › ${ss.name}`,
                parentName: `${item.name} › ${sub.name}`,
                path: ss.path,
                icon: sub.icon || item.icon,
                categoryId: cat.id,
                categoryTitle: cat.title,
                accentBg,
                accentColor,
                description: sub.description || item.description,
              });
            }
          }
        }
      }
    }
  }

  return result;
}

export function isMenuItemActive(item: NavMenuItem, pathname: string): boolean {
  if (!item.subItems || item.subItems.length === 0) {
    if (item.path === '/') return pathname === '/';
    return pathname === item.path || pathname.startsWith(`${item.path}/`);
  }
  return item.subItems.some((sub) => {
    if (sub.path === pathname) return true;
    if (sub.subItems && sub.subItems.some((ss) => ss.path === pathname)) return true;
    return false;
  });
}

export function findCategoryForPath(
  categories: NavCategory[],
  pathname: string
): NavCategory | undefined {
  // 1. Exact path match first
  for (const cat of categories) {
    for (const item of cat.items) {
      if (!item.subItems && item.path === pathname) return cat;
      if (
        item.subItems &&
        item.subItems.some(
          (sub) =>
            sub.path === pathname ||
            (sub.subItems && sub.subItems.some((ss) => ss.path === pathname))
        )
      ) {
        return cat;
      }
    }
  }

  // 2. Prefix match for nested sub-pages (excluding root '/')
  let bestMatch: { cat: NavCategory; len: number } | null = null;
  for (const cat of categories) {
    for (const item of cat.items) {
      const candidatePaths: string[] = [];
      if (!item.subItems) {
        candidatePaths.push(item.path);
      } else {
        for (const sub of item.subItems) {
          candidatePaths.push(sub.path);
          if (sub.subItems) {
            for (const ss of sub.subItems) candidatePaths.push(ss.path);
          }
        }
      }
      for (const p of candidatePaths) {
        if (p !== '/' && pathname.startsWith(`${p}/`)) {
          if (!bestMatch || p.length > bestMatch.len) {
            bestMatch = { cat, len: p.length };
          }
        }
      }
    }
  }

  return bestMatch?.cat;
}

export function getStoredUserContext(): NavUserContext {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem('keren_user_data');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        role: parsed.role || '',
        nama: parsed.nama || localStorage.getItem('username') || '',
        jabatan: parsed.jabatan || '',
      };
    }
    return {
      role: '',
      nama: localStorage.getItem('username') || '',
      jabatan: '',
    };
  } catch {
    return {};
  }
}

export function getFavoritePaths(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleFavoritePath(path: string): string[] {
  if (typeof window === 'undefined') return [];
  const current = getFavoritePaths();
  const next = current.includes(path)
    ? current.filter((p) => p !== path)
    : [...current, path];
  try {
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(NAV_PREFS_EVENT));
  } catch {}
  return next;
}

export function getRecentPaths(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function recordRecentPath(path: string, validPaths?: Set<string>): void {
  if (typeof window === 'undefined') return;
  if (!path || path === '/menu' || path.startsWith('/portal') || path.startsWith('/spmb/portal')) {
    return;
  }
  if (validPaths && !validPaths.has(path)) {
    return;
  }
  try {
    const current = getRecentPaths();
    const next = [path, ...current.filter((p) => p !== path)].slice(0, MAX_RECENT_ITEMS);
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(NAV_PREFS_EVENT));
  } catch {}
}
