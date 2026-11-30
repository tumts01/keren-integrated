export interface DistanceInfo {
  distanceKm: number;
  zona: 'ring1' | 'ring2' | 'ring3' | 'ring4' | 'ring5' | 'ring6' | 'unknown';
  zonaLabel: string;
  detectedArea: string;
  badgeBg: string;
  badgeColor: string;
}

interface AreaRule {
  keywords: string[];
  label: string;
  km: number;
  zona: DistanceInfo['zona'];
}

// Titik acuan: MTs Almaarif 01 Singosari (Jl. Masjid No. 33, Pagentan, Kec. Singosari, Kab. Malang)
// Urutan dari yang paling spesifik (desa/kelurahan sekitar Singosari) ke kecamatan, kota, hingga luar provinsi
const AREA_RULES: AreaRule[] = [
  // RING 1: Kecamatan Singosari Inti (0 - 5.5 km)
  { keywords: ['pagentan', 'jl. masjid', 'jalan masjid'], label: 'Pagentan, Singosari', km: 0.5, zona: 'ring1' },
  { keywords: ['candirenggo', 'tumapel'], label: 'Candirenggo, Singosari', km: 1.5, zona: 'ring1' },
  { keywords: ['losari'], label: 'Losari, Singosari', km: 2.0, zona: 'ring1' },
  { keywords: ['watugede'], label: 'Watugede, Singosari', km: 2.5, zona: 'ring1' },
  { keywords: ['randuagung'], label: 'Randuagung, Singosari', km: 2.8, zona: 'ring1' },
  { keywords: ['banjararum'], label: 'Banjararum, Singosari', km: 3.0, zona: 'ring1' },
  { keywords: ['ardimulyo'], label: 'Ardimulyo, Singosari', km: 3.5, zona: 'ring1' },
  { keywords: ['tamanharjo'], label: 'Tamanharjo, Singosari', km: 3.5, zona: 'ring1' },
  { keywords: ['dengkol'], label: 'Dengkol, Singosari', km: 4.0, zona: 'ring1' },
  { keywords: ['tunjungtirto'], label: 'Tunjungtirto, Singosari', km: 4.0, zona: 'ring1' },
  { keywords: ['baturetno'], label: 'Baturetno, Singosari', km: 4.2, zona: 'ring1' },
  { keywords: ['klampok'], label: 'Klampok, Singosari', km: 4.5, zona: 'ring1' },
  { keywords: ['gunungrejo'], label: 'Gunungrejo, Singosari', km: 4.8, zona: 'ring1' },
  { keywords: ['purwoasri'], label: 'Purwoasri, Singosari', km: 5.0, zona: 'ring1' },
  { keywords: ['toyomarto'], label: 'Toyomarto, Singosari', km: 5.0, zona: 'ring1' },
  { keywords: ['langlang'], label: 'Langlang, Singosari', km: 5.2, zona: 'ring1' },
  { keywords: ['wonorejo singosari', 'singosari'], label: 'Singosari', km: 3.2, zona: 'ring1' },

  // RING 2: Perbatasan Langsung Singosari & Malang Utara (5.5 - 12.5 km)
  { keywords: ['karanglo', 'tasikmadu'], label: 'Karanglo / Tasikmadu', km: 5.8, zona: 'ring2' },
  { keywords: ['arjosari', 'balearjosari', 'polowijen'], label: 'Arjosari / Blimbing Utara', km: 6.5, zona: 'ring2' },
  { keywords: ['karangploso', 'ngijo', 'kepuharjo', 'giripurno', 'tawangargo', 'nGENEP', 'ngenep', 'ampeldento', 'donowarih'], label: 'Karangploso', km: 7.0, zona: 'ring2' },
  { keywords: ['lawang', 'bedali', 'kalirejo', 'ketindan', 'mulyoarjo', 'sidodadi lawang', 'sumberngepoh', 'sumberporong', 'turirejo'], label: 'Lawang', km: 7.5, zona: 'ring2' },
  { keywords: ['blimbing', 'pandanwangi', 'purwantoro', 'bunulrejo', 'purwodadi malang', 'kesatrian', 'polehan', 'jodipan'], label: 'Blimbing, Kota Malang', km: 8.5, zona: 'ring2' },
  { keywords: ['pakis', 'pakisjajar', 'pakiskembar', 'mangliawan', 'wendit', 'asrikaton', 'saptorenggo', 'tirtomoyo', 'sekarputih', 'bunut wetan', 'ampeldento pakis'], label: 'Pakis', km: 9.0, zona: 'ring2' },
  { keywords: ['lowokwaru', 'tlogomas', 'dinoyo', 'ketawanggede', 'jatimulyo', 'tunggulwulung', 'mojolangu', 'tulusrejo', 'sumbersari', 'merjosari'], label: 'Lowokwaru, Kota Malang', km: 10.5, zona: 'ring2' },
  { keywords: ['klojen', 'rampal', 'celaket', 'kauman', 'kasin', 'bareng', 'gadingkasri', 'penanggungan', 'oro-oro dowo', 'samaan'], label: 'Klojen, Kota Malang', km: 12.0, zona: 'ring2' },
  { keywords: ['dau', 'landungsari', 'mulyoagung', 'sumbersekar', 'karangwidoro'], label: 'Dau, Malang', km: 12.5, zona: 'ring2' },

  // RING 3: Malang Raya & Perbatasan Pasuruan Selatan (13 - 30 km)
  { keywords: ['kedungkandang', 'sawojajar', 'lesanpuro', 'madyopuro', 'cemoro kandang', 'cemorokandang', 'buring', 'wonokoyo', 'bumiayu', 'arjowinangun', 'mergosono', 'kotalama'], label: 'Kedungkandang, Kota Malang', km: 14.0, zona: 'ring3' },
  { keywords: ['sukun', 'gadang', 'kebonsari', 'bandulan', 'karangbesuki', 'pisangcandi', 'mulyorejo', 'tanjungrejo', 'bakalan krajan'], label: 'Sukun, Kota Malang', km: 15.0, zona: 'ring3' },
  { keywords: ['jabung', 'kemiri jabung', 'sukolilo jabung', 'argosari jabung'], label: 'Jabung, Malang', km: 15.5, zona: 'ring3' },
  { keywords: ['purwodadi'], label: 'Purwodadi, Pasuruan', km: 16.0, zona: 'ring3' },
  { keywords: ['tumpang', 'kidal', 'bokor', 'malangsuko'], label: 'Tumpang, Malang', km: 18.0, zona: 'ring3' },
  { keywords: ['pakisaji', 'karangduren', 'kendalpayak'], label: 'Pakisaji, Malang', km: 19.0, zona: 'ring3' },
  { keywords: ['kota batu', 'batu', 'junrejo', 'bumiaji', 'sisir', 'temas', 'beji batu', 'pendem'], label: 'Kota Batu', km: 20.0, zona: 'ring3' },
  { keywords: ['purwosari', 'bakalan purwosari', 'martopuro', 'tejowangi'], label: 'Purwosari, Pasuruan', km: 20.5, zona: 'ring3' },
  { keywords: ['tajinan', 'wagir'], label: 'Tajinan / Wagir, Malang', km: 21.0, zona: 'ring3' },
  { keywords: ['poncokusumo', 'wajak'], label: 'Poncokusumo / Wajak', km: 24.0, zona: 'ring3' },
  { keywords: ['pujon', 'bululawang'], label: 'Pujon / Bululawang', km: 25.0, zona: 'ring3' },
  { keywords: ['wonorejo pasuruan', 'sukorejo'], label: 'Sukorejo / Wonorejo, Pasuruan', km: 26.0, zona: 'ring3' },
  { keywords: ['kepanjen', 'ngajum', 'kromengan'], label: 'Kepanjen, Malang', km: 29.0, zona: 'ring3' },
  { keywords: ['kota malang'], label: 'Kota Malang', km: 13.0, zona: 'ring3' },
  { keywords: ['kab. malang', 'kabupaten malang', 'malang'], label: 'Kab. Malang', km: 18.0, zona: 'ring3' },

  // RING 4: Pasuruan & Kab. Malang Selatan (30 - 55 km)
  { keywords: ['pandaan', 'prigen', 'tretes'], label: 'Pandaan / Prigen, Pasuruan', km: 32.0, zona: 'ring4' },
  { keywords: ['gempol', 'beji pasuruan', 'rembang pasuruan', 'kraton pasuruan'], label: 'Gempol / Pasuruan Barat', km: 37.0, zona: 'ring4' },
  { keywords: ['gondanglegi', 'turen', 'pagelaran', 'turen'], label: 'Malang Selatan (Turen/Gondanglegi)', km: 38.0, zona: 'ring4' },
  { keywords: ['bangil', 'kejayan', 'pohjentrek', 'gondangwetan', 'grati', 'rejo', 'pasuruan'], label: 'Pasuruan', km: 42.0, zona: 'ring4' },
  { keywords: ['sumberpucung', 'ngantang', 'kasembon', 'dampit', 'tirtoyudo', 'ampelgading', 'bantur', 'gedangan', 'pagak', 'kalipare', 'donorejo', 'sumbermanjing'], label: 'Malang Selatan / Barat Jauh', km: 48.0, zona: 'ring4' },

  // RING 5: Luar Malang Raya (Jawa Timur, 60 - 260 km)
  { keywords: ['sidoarjo', 'porong', 'waru', 'krian', 'taman sidoarjo', 'gedangan sidoarjo', 'candi sidoarjo'], label: 'Sidoarjo', km: 65.0, zona: 'ring5' },
  { keywords: ['mojokerto', 'mojosari', 'trawas', 'pacet'], label: 'Mojokerto', km: 68.0, zona: 'ring5' },
  { keywords: ['blitar', 'wlingi', 'kesamben', 'kanigoro'], label: 'Blitar', km: 74.0, zona: 'ring5' },
  { keywords: ['surabaya', 'rungkut', 'wonokromo', 'gubeng', 'sukolilo surabaya'], label: 'Surabaya', km: 82.0, zona: 'ring5' },
  { keywords: ['probolinggo', 'kraksaan', 'tongas', 'dringu'], label: 'Probolinggo', km: 86.0, zona: 'ring5' },
  { keywords: ['gresik', 'driyorejo', 'menganti'], label: 'Gresik', km: 95.0, zona: 'ring5' },
  { keywords: ['kediri', 'pare', 'ngadiluwih', 'kandat'], label: 'Kediri', km: 96.0, zona: 'ring5' },
  { keywords: ['jombang', 'mojoagung', 'peterongan'], label: 'Jombang', km: 98.0, zona: 'ring5' },
  { keywords: ['lumajang', 'klakah', 'senduro', 'pasirian'], label: 'Lumajang', km: 105.0, zona: 'ring5' },
  { keywords: ['tulungagung', 'ngunut'], label: 'Tulungagung', km: 112.0, zona: 'ring5' },
  { keywords: ['lamongan', 'babat'], label: 'Lamongan', km: 122.0, zona: 'ring5' },
  { keywords: ['nganjuk', 'kertosono'], label: 'Nganjuk', km: 125.0, zona: 'ring5' },
  { keywords: ['bangkalan', 'sampang', 'pamekasan', 'sumenep', 'madura'], label: 'Madura', km: 145.0, zona: 'ring5' },
  { keywords: ['trenggalek', 'ponorogo', 'madiun', 'magetan', 'ngawi', 'bojonegoro', 'tuban', 'pacitan'], label: 'Jawa Timur Barat', km: 170.0, zona: 'ring5' },
  { keywords: ['jember', 'bondowoso', 'situbondo', 'banyuwangi'], label: 'Tapal Kuda (Jember/Banyuwangi)', km: 190.0, zona: 'ring5' },

  // RING 6: Luar Provinsi Jawa Timur / Luar Pulau (300+ km)
  { keywords: ['jawa tengah', 'solo', 'surakarta', 'semarang', 'yogyakarta', 'jogja', 'sleman', 'bantul', 'magelang', 'klaten', 'purwokerto', 'tegal', 'pekalongan', 'kudus', 'pati', 'rembang', 'blora'], label: 'Jawa Tengah / DIY', km: 350.0, zona: 'ring6' },
  { keywords: ['bali', 'denpasar', 'badung', 'gianyar', 'buleleng', 'singaraja', 'tabanan', 'jembrana', 'lombok', 'mataram', 'ntb', 'ntt', 'kupang'], label: 'Bali / Nusa Tenggara', km: 420.0, zona: 'ring6' },
  { keywords: ['jakarta', 'bogor', 'depok', 'tangerang', 'bekasi', 'bandung', 'jawa barat', 'banten', 'cirebon', 'karawang', 'cikarang', 'serang', 'sukabumi', 'tasikmalaya'], label: 'Jabodetabek / Jabar / Banten', km: 780.0, zona: 'ring6' },
  { keywords: ['kalimantan', 'balikpapan', 'samarinda', 'banjarmasin', 'pontianak', 'palangkaraya', 'tarakan', 'bontang'], label: 'Kalimantan', km: 1050.0, zona: 'ring6' },
  { keywords: ['sumatera', 'sumatra', 'medan', 'palembang', 'lampung', 'padang', 'pekanbaru', 'riau', 'batam', 'jambi', 'bengkulu', 'aceh', 'bangka'], label: 'Sumatera', km: 1200.0, zona: 'ring6' },
  { keywords: ['sulawesi', 'makassar', 'manado', 'palu', 'kendari', 'gorontalo', 'maluku', 'ambon', 'papua', 'jayapura', 'sorong', 'timika'], label: 'Sulawesi / Indonesia Timur', km: 1450.0, zona: 'ring6' },
];

const ZONA_META: Record<DistanceInfo['zona'], { label: string; bg: string; color: string }> = {
  ring1: { label: 'Sangat Dekat (Singosari)', bg: '#dcfce7', color: '#15803d' },
  ring2: { label: 'Dekat (Sekitar Singosari)', bg: '#e0f2fe', color: '#0369a1' },
  ring3: { label: 'Sedang (Malang Raya)', bg: '#eef2ff', color: '#4338ca' },
  ring4: { label: 'Agak Jauh (Pasuruan/Malang Sel.)', bg: '#fef3c7', color: '#b45309' },
  ring5: { label: 'Jauh (Luar Malang Raya)', bg: '#ffedd5', color: '#c2410c' },
  ring6: { label: 'Sangat Jauh (Luar Provinsi)', bg: '#fee2e2', color: '#b91c1c' },
  unknown: { label: 'Wilayah Belum Terdeteksi', bg: '#f1f5f9', color: '#64748b' },
};

export function estimateApplicantDistance(alamatLengkap?: string, alamatSekolahAsal?: string): DistanceInfo {
  const sources = [
    String(alamatLengkap || '').toLowerCase(),
    String(alamatSekolahAsal || '').toLowerCase(),
  ];

  for (const text of sources) {
    if (!text.trim()) continue;
    for (const rule of AREA_RULES) {
      if (rule.keywords.some(kw => text.includes(kw.toLowerCase()))) {
        const meta = ZONA_META[rule.zona];
        return {
          distanceKm: rule.km,
          zona: rule.zona,
          zonaLabel: meta.label,
          detectedArea: rule.label,
          badgeBg: meta.bg,
          badgeColor: meta.color,
        };
      }
    }
  }

  const unk = ZONA_META.unknown;
  return {
    distanceKm: 9999,
    zona: 'unknown',
    zonaLabel: unk.label,
    detectedArea: 'Belum terdeteksi',
    badgeBg: unk.bg,
    badgeColor: unk.color,
  };
}
