import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { getGuruSessionFromRequest } from '@/lib/auth-session';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const promises = [
      supabase.from('data_surat_keluar').select('*').order('id', { ascending: false }).limit(5000),
      supabase.from('data_surat_masuk').select('*').order('id', { ascending: false }).limit(5000),
      supabase.from('data_kode_surat').select('*').order('id', { ascending: true }),
      supabase.from('data_riwayat_cetak_surat').select('*').order('id', { ascending: false }).limit(1000)
    ];

    const [keluarRes, masukRes, kodeRes, riwayatRes] = await Promise.all(promises);

    if (keluarRes.error) throw keluarRes.error;
    if (masukRes.error) throw masukRes.error;
    if (kodeRes.error) throw kodeRes.error;
    if (riwayatRes.error) throw riwayatRes.error;

    const dataKeluar = (keluarRes.data || []).map((row: any) => {
      const meta = row.metadata || {};
      return {
        id: row.id,
        rowNumber: row.id, // Fallback for frontend
        no: meta['NO'] || '',
        tanggal: meta['TANGGAL'] || '',
        namaSurat: meta['NAMA SURAT'] || '',
        yangDitugaskan: meta['yang Ditugaskan'] || meta['YANG DITUGASKAN'] || meta['NAMA KORBAN'] || '',
        topik: meta['TOPIK'] || '',
        pj: meta['PJ'] || '',
        noSurat: meta['NO. SURAT'] || '',
        batasWaktu: meta['BATAS WAKTU TUGAS'] || '',
        fileScan: (() => {
          const val = meta['FILE/SCAN SURAT'] || '';
          if (val.toLowerCase().includes('klik disini') || !val.includes('http')) {
            return '';
          }
          return val;
        })(),
      };
    }).filter((item: any) => item.noSurat || item.namaSurat);

    const dataMasuk = (masukRes.data || []).map((row: any) => {
      const meta = row.metadata || {};
      // Handle various header variations from the legacy Google Sheet
      const headerTanggal = Object.keys(meta).find(h => h.includes('TANGGAL') || h.includes('TGL')) || 'TANGGAL';
      const headerNamaSurat = Object.keys(meta).find(h => h.includes('NAMA SURAT') || h.includes('PERIHAL')) || 'NAMA SURAT';
      const headerPengirim = Object.keys(meta).find(h => h.includes('INSTANSI') || h.includes('ASAL') || h.includes('PENGIRIM')) || 'NAMA INSTANSI';
      const headerFile = Object.keys(meta).find(h => h.includes('FILE') || h.includes('SCAN')) || 'FILE SURAT';

      return {
        id: row.id,
        rowNumber: row.id,
        tanggal: meta[headerTanggal] || '',
        namaSurat: meta[headerNamaSurat] || '',
        pengirim: meta[headerPengirim] || '',
        fileScan: (() => {
          const val = meta[headerFile] || '';
          if (val.toLowerCase().includes('klik disini') || !val.includes('http')) {
            return '';
          }
          return val;
        })()
      };
    }).filter((item: any) => item.namaSurat || item.pengirim || item.fileScan);

    const kodeSuratList = (kodeRes.data || [])
      .map((row: any) => ({
        id: row.id,
        kode: String(row.kode || '').trim(),
        topik: String(row.topik || '').trim(),
      }))
      .filter((item: any) => item.topik);

    const listTopik = kodeSuratList.map((item: any) => item.topik);

    const riwayatCetak = (riwayatRes.data || []).map((row: any) => {
      const parsed = row.data_json;
      return parsed.payload ? parsed.payload : parsed;
    });

    const instansiList = Array.from(new Set(dataMasuk.map((item: any) => item.pengirim).filter(Boolean))).sort();

    return NextResponse.json({ 
      success: true, 
      suratKeluar: dataKeluar,
      suratMasuk: dataMasuk,
      topikList: listTopik,
      kodeSuratList,
      instansiList,
      riwayatCetak,
    }, {
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' }
    });

  } catch (error: any) {
    console.error('API Persuratan Error:', error);
    return NextResponse.json({ success: false, error: 'Gagal memuat data dari Supabase: ' + error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const { action, noSurat, ...data } = payload;

    const adminOnlyActions = new Set(['delete', 'edit', 'add_topik', 'edit_topik', 'delete_topik']);
    if (adminOnlyActions.has(action)) {
      const session = await getGuruSessionFromRequest(request);
      const role = String(session?.role || '').trim().toLowerCase();
      if (!session || !role.includes('admin')) {
        return NextResponse.json(
          { success: false, error: 'Akses ditolak. Fitur ini khusus untuk Admin.' },
          { status: 403 }
        );
      }
    }

    if (action === 'delete') {
      const targetId = payload.id || payload.rowNumber;
      if (!targetId) return NextResponse.json({ success: false, error: 'ID tidak valid' }, { status: 400 });
      
      const table = payload.type === 'masuk' ? 'data_surat_masuk' : 'data_surat_keluar';
      const { error } = await supabase.from(table).delete().eq('id', targetId);
      if (error) throw error;
      
      return NextResponse.json({ success: true });
    }

    if (action === 'generate' || action === 'generate_no_surat') {
      const reqData = data.payload || data;
      const { topik } = reqData;
      
      // Ambil kode surat
      const { data: kodeRows, error: kodeErr } = await supabase.from('data_kode_surat').select('*').eq('topik', topik).single();
      if (kodeErr || !kodeRows) {
        return NextResponse.json({ success: false, error: `Kode surat tidak ditemukan untuk topik: ${topik}` }, { status: 400 });
      }
      const kodeTopik = kodeRows.kode;

      const dateObj = reqData.tanggal ? new Date(reqData.tanggal) : new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta' }));
      const monthRoman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][dateObj.getMonth()];
      const year = dateObj.getFullYear();

      // Cari nomor surat terakhir (NO max) untuk tahun yang sama
      const { data: allSurat } = await supabase
        .from('data_surat_keluar')
        .select('metadata')
        .order('id', { ascending: false })
        .limit(5000);
      let maxNo = 0;
      allSurat?.forEach(s => {
        const rowNoSurat = (s.metadata?.['NO. SURAT'] || '').trim();
        if (!rowNoSurat) return;

        // Pastikan surat tahun yang sama
        if (!rowNoSurat.endsWith('/' + year.toString())) return;

        // Ekstrak angka di depan "/" pertama: "322/YPA/..." → 322
        const match = rowNoSurat.match(/^(\d+)\//);
        if (match) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxNo) maxNo = num;
        }
      });
      const nextNo = maxNo + 1;
      const formattedNo = String(nextNo).padStart(3, '0');

      // Format resmi: 000/YPA/MTs-01.KODE/BULAN/TAHUN
      const newNoSurat = `${formattedNo}/YPA/MTs-01.${kodeTopik}/${monthRoman}/${year}`;

      const { data: inserted, error: insertErr } = await supabase.from('data_surat_keluar').insert([{
        metadata: {
          'NO': nextNo,
          'TANGGAL': reqData.tanggal,
          'NAMA SURAT': reqData.namaSurat,
          'yang Ditugaskan': reqData.yangDitugaskan,
          'TOPIK': topik,
          'PJ': reqData.pj,
          'BATAS WAKTU TUGAS': reqData.batasWaktu,
          'NO. SURAT': newNoSurat,
          'FILE/SCAN SURAT': ''
        }
      }]).select().single();

      if (insertErr) throw insertErr;

      return NextResponse.json({
        success: true,
        id: inserted.id,
        rowNumber: inserted.id,
        newRowNumber: inserted.id,
        no: String(nextNo),
        noSurat: newNoSurat
      });
    }

    if (action === 'edit') {
      const targetId = payload.id || payload.rowNumber;
      if (!targetId) return NextResponse.json({ success: false, error: 'ID tidak valid' }, { status: 400 });

      const reqData = data.payload || data;

      if (payload.type === 'masuk') {
        const { data: existing, error: getErr } = await supabase.from('data_surat_masuk').select('*').eq('id', targetId).single();
        if (getErr || !existing) return NextResponse.json({ success: false, error: 'Surat masuk tidak ditemukan' }, { status: 404 });

        const headerTanggal = Object.keys(existing.metadata || {}).find(h => h.includes('TANGGAL') || h.includes('TGL')) || 'TANGGAL';
        const headerNamaSurat = Object.keys(existing.metadata || {}).find(h => h.includes('NAMA SURAT') || h.includes('PERIHAL')) || 'NAMA SURAT';
        const headerPengirim = Object.keys(existing.metadata || {}).find(h => h.includes('INSTANSI') || h.includes('ASAL') || h.includes('PENGIRIM')) || 'NAMA INSTANSI';
        const headerFile = Object.keys(existing.metadata || {}).find(h => h.includes('FILE') || h.includes('SCAN')) || 'FILE SURAT';

        const newMeta = {
          ...existing.metadata,
          [headerTanggal]: reqData.tanggal !== undefined ? reqData.tanggal : existing.metadata?.[headerTanggal],
          [headerNamaSurat]: reqData.namaSurat !== undefined ? reqData.namaSurat : existing.metadata?.[headerNamaSurat],
          [headerPengirim]: reqData.pengirim !== undefined ? reqData.pengirim : existing.metadata?.[headerPengirim],
          [headerFile]: reqData.fileScan !== undefined ? reqData.fileScan : existing.metadata?.[headerFile],
        };

        const { error: updateErr } = await supabase.from('data_surat_masuk').update({ metadata: newMeta }).eq('id', targetId);
        if (updateErr) throw updateErr;

        return NextResponse.json({ success: true });
      }

      // Surat Keluar
      const { data: existing, error: getErr } = await supabase.from('data_surat_keluar').select('*').eq('id', targetId).single();
      if (getErr || !existing) return NextResponse.json({ success: false, error: 'Surat tidak ditemukan' }, { status: 404 });

      const newMeta = {
        ...existing.metadata,
        'TANGGAL': reqData.tanggal !== undefined ? reqData.tanggal : existing.metadata?.['TANGGAL'],
        'NAMA SURAT': reqData.namaSurat !== undefined ? reqData.namaSurat : existing.metadata?.['NAMA SURAT'],
        'yang Ditugaskan': reqData.yangDitugaskan !== undefined ? reqData.yangDitugaskan : existing.metadata?.['yang Ditugaskan'],
        'TOPIK': reqData.topik !== undefined ? reqData.topik : existing.metadata?.['TOPIK'],
        'PJ': reqData.pj !== undefined ? reqData.pj : existing.metadata?.['PJ'],
        'BATAS WAKTU TUGAS': reqData.batasWaktu !== undefined ? reqData.batasWaktu : existing.metadata?.['BATAS WAKTU TUGAS'],
        'NO. SURAT': reqData.noSurat !== undefined ? reqData.noSurat : existing.metadata?.['NO. SURAT'],
        'NO': reqData.no !== undefined ? reqData.no : existing.metadata?.['NO'],
        'FILE/SCAN SURAT': reqData.fileScan !== undefined ? reqData.fileScan : existing.metadata?.['FILE/SCAN SURAT'],
      };

      const { error: updateErr } = await supabase.from('data_surat_keluar').update({ metadata: newMeta }).eq('id', targetId);
      if (updateErr) throw updateErr;

      return NextResponse.json({ success: true });
    }

    if (action === 'upload_scan') {
      const targetId = payload.id || payload.rowNumber;
      if (!targetId) return NextResponse.json({ success: false, error: 'ID tidak valid' }, { status: 400 });

      const { data: existing, error: getErr } = await supabase.from('data_surat_keluar').select('*').eq('id', targetId).single();
      if (getErr || !existing) return NextResponse.json({ success: false, error: 'Surat tidak ditemukan' }, { status: 404 });

      const newMeta = {
        ...existing.metadata,
        'FILE/SCAN SURAT': data.fileScan
      };

      const { error: updateErr } = await supabase.from('data_surat_keluar').update({ metadata: newMeta }).eq('id', targetId);
      if (updateErr) throw updateErr;

      return NextResponse.json({ success: true });
    }

    if (action === 'save_riwayat') {
      const { error } = await supabase.from('data_riwayat_cetak_surat').insert([{ data_json: data.payload }]);
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    if (action === 'add_topik') {
      const kode = String(data.kode || '').trim();
      const topik = String(data.topik || '').trim();
      if (!kode || !topik) {
        return NextResponse.json({ success: false, error: 'Kode surat dan nama topik wajib diisi.' }, { status: 400 });
      }

      const { data: existingList, error: checkErr } = await supabase.from('data_kode_surat').select('id, topik');
      if (checkErr) throw checkErr;

      const isDup = (existingList || []).some(
        (row: any) => String(row.topik || '').trim().toLowerCase() === topik.toLowerCase()
      );
      if (isDup) {
        return NextResponse.json({ success: false, error: `Topik "${topik}" sudah terdaftar.` }, { status: 400 });
      }

      const { data: inserted, error: insertErr } = await supabase
        .from('data_kode_surat')
        .insert([{ kode, topik }])
        .select('id, kode, topik')
        .single();
      if (insertErr) throw insertErr;

      return NextResponse.json({ success: true, item: inserted });
    }

    if (action === 'edit_topik') {
      const targetId = payload.id;
      const kode = String(data.kode || '').trim();
      const topik = String(data.topik || '').trim();
      if (!targetId || !kode || !topik) {
        return NextResponse.json({ success: false, error: 'ID, kode surat, dan nama topik wajib diisi.' }, { status: 400 });
      }

      const { data: existingList, error: checkErr } = await supabase.from('data_kode_surat').select('id, topik');
      if (checkErr) throw checkErr;

      const isDup = (existingList || []).some(
        (row: any) => Number(row.id) !== Number(targetId) && String(row.topik || '').trim().toLowerCase() === topik.toLowerCase()
      );
      if (isDup) {
        return NextResponse.json({ success: false, error: `Topik "${topik}" sudah digunakan oleh entri lain.` }, { status: 400 });
      }

      const { data: updated, error: updateErr } = await supabase
        .from('data_kode_surat')
        .update({ kode, topik })
        .eq('id', targetId)
        .select('id, kode, topik')
        .single();
      if (updateErr) throw updateErr;

      return NextResponse.json({ success: true, item: updated });
    }

    if (action === 'delete_topik') {
      const targetId = payload.id;
      if (!targetId) {
        return NextResponse.json({ success: false, error: 'ID topik tidak valid.' }, { status: 400 });
      }

      const { error: delErr } = await supabase.from('data_kode_surat').delete().eq('id', targetId);
      if (delErr) throw delErr;

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: 'Aksi tidak valid' }, { status: 400 });

  } catch (error: any) {
    console.error('POST Persuratan Error:', error);
    return NextResponse.json({ success: false, error: 'Gagal memproses data: ' + error.message }, { status: 500 });
  }
}
