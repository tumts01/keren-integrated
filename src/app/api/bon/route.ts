import { NextResponse } from 'next/server';
import { getBontuDoc } from '@/lib/google-sheets';

// Helper: angka ke terbilang
function terbilang(angka: number): string {
  const satuan = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan',
    'sepuluh', 'sebelas', 'dua belas', 'tiga belas', 'empat belas', 'lima belas', 'enam belas',
    'tujuh belas', 'delapan belas', 'sembilan belas'];
  
  if (angka < 20) return satuan[angka];
  if (angka < 100) return satuan[Math.floor(angka / 10)] + ' puluh' + (angka % 10 !== 0 ? ' ' + satuan[angka % 10] : '');
  if (angka < 200) return 'seratus' + (angka % 100 !== 0 ? ' ' + terbilang(angka % 100) : '');
  if (angka < 1000) return satuan[Math.floor(angka / 100)] + ' ratus' + (angka % 100 !== 0 ? ' ' + terbilang(angka % 100) : '');
  if (angka < 2000) return 'seribu' + (angka % 1000 !== 0 ? ' ' + terbilang(angka % 1000) : '');
  if (angka < 1000000) return terbilang(Math.floor(angka / 1000)) + ' ribu' + (angka % 1000 !== 0 ? ' ' + terbilang(angka % 1000) : '');
  if (angka < 1000000000) return terbilang(Math.floor(angka / 1000000)) + ' juta' + (angka % 1000000 !== 0 ? ' ' + terbilang(angka % 1000000) : '');
  return terbilang(Math.floor(angka / 1000000000)) + ' miliar' + (angka % 1000000000 !== 0 ? ' ' + terbilang(angka % 1000000000) : '');
}

// Generate NoBon: BON-YYYY/MM-XXX/NamaDepan, urutan direset per tahun ajaran
async function generateNoBon(doc: any, namaDepan: string, tahunAjaran?: string, isSaldoOnly: boolean = false): Promise<string> {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const prefix = isSaldoOnly ? 'SALDO' : 'BON';

  const taStart = (now.getMonth() + 1) >= 7 ? yyyy : yyyy - 1;
  const taEnd = taStart + 1;
  const currentTA = tahunAjaran || `${taStart}/${taEnd}`;

  const sheet = doc.sheetsByTitle['BonData'];
  await sheet.loadCells('A1:C500');

  let maxNum = 0;
  for (let i = 1; i < 500; i++) {
    const cellNoBon = sheet.getCell(i, 0); 
    const cellTA   = sheet.getCell(i, 2); 
    const valNoBon = cellNoBon.value as string;
    const valTA    = cellTA.value as string;
    if (!valNoBon) continue;
    if (!valTA || valTA === currentTA || valNoBon.startsWith(`${prefix}-`)) {
      const regex = new RegExp(`${prefix}-\\d{4}\\/\\d{2}-(\\d{3})`);
      const match = valNoBon.match(regex);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) {
           if (!valTA || valTA === currentTA) maxNum = num;
        }
      }
    }
  }

  const nextNum = String(maxNum + 1).padStart(3, '0');
  return `${prefix}-${yyyy}/${mm}-${nextNum}/${namaDepan}`;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').toLowerCase();
    const status = searchParams.get('status') || '';
    const tahun = searchParams.get('tahun') || '';
    const from = searchParams.get('from') || '';
    const to = searchParams.get('to') || '';

    const doc = await getBontuDoc();
    const sheet = doc.sheetsByTitle['BonData'];
    const rows = await sheet.getRows();

    const buktiSheet = doc.sheetsByTitle['BelanjaBukti'];
    let buktiData: any[] = [];
    if (buktiSheet) {
      const buktiRows = await buktiSheet.getRows();
      buktiData = buktiRows.map(r => r.toObject());
    }

    let data = rows.map((row, idx) => {
      const obj = row.toObject();
      
      // Entry belanja sisa saldo (NoBon kosong) diberi ID virtual agar bisa ditampilkan
      if (!obj['NoBon'] && !obj['ID']) {
        const nama = (obj['Nama'] || 'UNKNOWN').trim().split(' ')[0].toUpperCase();
        obj['NoBon'] = `SISA-${nama}-${idx + 1}`;
        obj['isSisaSaldo'] = true;
      }
      
      if (!obj['JumlahRealisasi'] || !obj['RealisasiRincianJSON']) {
        const id = obj['NoBon'] || obj['ID'];
        const b = buktiData.find(b => b['NoBon'] === id || b['BonID'] === id);
        if (b) {
          obj['JumlahRealisasi'] = b['JumlahRealisasi'];
          obj['RealisasiRincianJSON'] = b['RincianJSON'];
        }
      }
      return obj;
    }).filter(r => r['NoBon'] || r['ID']);
    // Hitung saldo per pemohon (sebelum filter/search)
    const saldoMap: Record<string, number> = {};
    data.forEach(item => {
      const user = (item['Nama'] || '').trim();
      if (!user) return;
      if (!saldoMap[user]) saldoMap[user] = 0;

      const dipakai = parseFloat(item['SaldoTerpakai'] || '0');
      saldoMap[user] -= dipakai;

      if ((item['Status'] || '').toLowerCase() === 'selesai') {
         const diminta = parseFloat(item['JumlahDiminta'] || item['JumlahUang'] || '0');
         const realisasi = parseFloat(item['JumlahRealisasi'] || '0');
         saldoMap[user] += (diminta - realisasi);
      }
    });

    data = data.reverse();

    if (search) {
      data = data.filter(item =>
        (item['Nama'] || '').toLowerCase().includes(search) ||
        (item['NoBon'] || item['ID'] || '').toLowerCase().includes(search) ||
        (item['Keperluan'] || '').toLowerCase().includes(search) ||
        (item['Jabatan'] || '').toLowerCase().includes(search)
      );
    }
    if (status) data = data.filter(i => (i['Status'] || '').toLowerCase() === status.toLowerCase());
    if (tahun) data = data.filter(i => (i['TahunAjaran'] || '') === tahun);
    if (from) data = data.filter(i => (i['Tanggal'] || '') >= from);
    if (to) data = data.filter(i => (i['Tanggal'] || '') <= to);

    // Stats
    const total = data.length;
    const selesai = data.filter(i => (i['Status'] || '').toLowerCase() === 'selesai').length;
    const belumLapor = data.filter(i => (i['Status'] || '').toLowerCase() !== 'selesai').length;
    const totalNominal = data.reduce((s, i) => s + (parseFloat(i['JumlahDiminta'] || i['JumlahUang'] || '0')), 0);

    return NextResponse.json({ data, stats: { total, selesai, belumLapor, totalNominal }, saldoMap }, {
      headers: { 'Cache-Control': 'private, no-cache, no-store, max-age=0, must-revalidate' }
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  // Generate NoBon preview (called to get next number)
  try {
    const body = await request.json();
    const doc = await getBontuDoc();
    const namaDepan = (body.namaDepan || 'User').split(' ')[0];
    const noBon = await generateNoBon(doc, namaDepan);
    return NextResponse.json({ noBon });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    let noBon = searchParams.get('noBon') || '';
    let nama = searchParams.get('nama') || '';
    let tanggal = searchParams.get('tanggal') || '';
    let keperluan = searchParams.get('keperluan') || '';

    if (!noBon) {
      try {
        const body = await request.json();
        noBon = body.noBon || '';
        nama = body.nama || '';
        tanggal = body.tanggal || '';
        keperluan = body.keperluan || '';
      } catch {
        // ignore empty body
      }
    }

    if (!noBon) {
      return NextResponse.json({ success: false, error: 'NoBon wajib diisi' }, { status: 400 });
    }

    const doc = await getBontuDoc();
    const sheet = doc.sheetsByTitle['BonData'];
    const rows = await sheet.getRows();

    let targetRow: any = null;
    if (noBon.startsWith('SISA-')) {
      const parts = noBon.split('-');
      const rowIdx = parseInt(parts[parts.length - 1], 10) - 1;
      const expectedNama = parts.slice(1, -1).join('-');

      if (!isNaN(rowIdx) && rowIdx >= 0 && rowIdx < rows.length) {
        const candidate = rows[rowIdx];
        const actualNama = (candidate.get('Nama') || '').trim().split(' ')[0].toUpperCase();
        if (!candidate.get('NoBon') && !candidate.get('ID') && actualNama === expectedNama) {
          targetRow = candidate;
        }
      }

      if (!targetRow) {
        targetRow = rows.find((r: any) => {
          if (r.get('NoBon') || r.get('ID')) return false;
          const matchNama = nama
            ? (r.get('Nama') || '').trim().toLowerCase() === nama.trim().toLowerCase()
            : (r.get('Nama') || '').trim().toUpperCase().startsWith(expectedNama);
          const matchTgl = !tanggal || (r.get('Tanggal') || '').trim() === tanggal.trim();
          const matchKep = !keperluan || (r.get('Keperluan') || '').trim() === keperluan.trim();
          return matchNama && matchTgl && matchKep;
        });
      }
    } else {
      targetRow = rows.find((r: any) => r.get('NoBon') === noBon || r.get('ID') === noBon);
    }

    if (!targetRow) {
      return NextResponse.json({ success: false, error: `Data BON "${noBon}" tidak ditemukan` }, { status: 404 });
    }

    await targetRow.delete();

    // Hapus juga data realisasi terkait di BelanjaBukti (jika ada)
    const buktiSheet = doc.sheetsByTitle['BelanjaBukti'];
    if (buktiSheet && !noBon.startsWith('SISA-')) {
      const buktiRows = await buktiSheet.getRows();
      const matchedBukti = buktiRows.filter((r: any) => r.get('NoBon') === noBon || r.get('BonID') === noBon);
      for (let i = matchedBukti.length - 1; i >= 0; i--) {
        await matchedBukti[i].delete();
      }
    }

    return NextResponse.json({ success: true, message: `Data BON ${noBon} berhasil dihapus` });
  } catch (error: any) {
    console.error('Delete BON error:', error);
    return NextResponse.json({ success: false, error: error.message || 'Gagal menghapus BON' }, { status: 500 });
  }
}
