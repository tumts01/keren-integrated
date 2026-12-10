import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export interface EcoPoinCatalogItem {
  id: string;
  nama: string;
  hargaPoin: number;
  icon: string;
  deskripsi?: string;
}

export interface EcoPoinConfig {
  poinPerBotol: number;
  katalog: EcoPoinCatalogItem[];
}

export const DEFAULT_ECO_POIN_CONFIG: EcoPoinConfig = {
  poinPerBotol: 2,
  katalog: [
    { id: 'pulpen', nama: 'Pulpen', hargaPoin: 10, icon: 'fa-pen', deskripsi: 'Pulpen gel / ballpoint standar' },
    { id: 'buku_tulis', nama: 'Buku Tulis', hargaPoin: 20, icon: 'fa-book', deskripsi: 'Buku tulis 38–58 lembar' },
    { id: 'pensil', nama: 'Pensil 2B', hargaPoin: 6, icon: 'fa-pencil-alt', deskripsi: 'Pensil 2B ujian / tulis' },
    { id: 'penghapus', nama: 'Penghapus', hargaPoin: 4, icon: 'fa-eraser', deskripsi: 'Penghapus pensil bersih' },
    { id: 'tipex', nama: 'Tipe-X / Correction', hargaPoin: 14, icon: 'fa-highlighter', deskripsi: 'Tipe-X cair / pita koreksi' },
    { id: 'penggaris', nama: 'Penggaris 30cm', hargaPoin: 8, icon: 'fa-ruler', deskripsi: 'Penggaris mika 30 cm' },
  ],
};

function getWibDateTime() {
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const wib = new Date(utc + 7 * 3600000);

  const yyyy = wib.getFullYear();
  const mm = String(wib.getMonth() + 1).padStart(2, '0');
  const dd = String(wib.getDate()).padStart(2, '0');
  const tanggal = `${yyyy}-${mm}-${dd}`;

  const hh = String(wib.getHours()).padStart(2, '0');
  const min = String(wib.getMinutes()).padStart(2, '0');
  const ss = String(wib.getSeconds()).padStart(2, '0');
  const jam = `${hh}:${min}:${ss}`;

  return { tanggal, jam, iso: now.toISOString() };
}

async function loadConfig(): Promise<{ rowId: number | null; config: EcoPoinConfig }> {
  const { data, error } = await supabase
    .from('profil_lembaga')
    .select('id, metadata')
    .eq('jenis', 'ECO_POIN_CONFIG')
    .limit(1)
    .maybeSingle();

  if (error) throw error;

  if (!data || !data.metadata) {
    return { rowId: null, config: DEFAULT_ECO_POIN_CONFIG };
  }

  const meta = data.metadata || {};
  const poinPerBotol = Number(meta.poinPerBotol) > 0 ? Number(meta.poinPerBotol) : 2;
  const katalog =
    Array.isArray(meta.katalog) && meta.katalog.length > 0
      ? meta.katalog
      : DEFAULT_ECO_POIN_CONFIG.katalog;

  return { rowId: data.id, config: { poinPerBotol, katalog } };
}

async function loadTransactions() {
  const { data, error } = await supabase
    .from('profil_lembaga')
    .select('id, metadata')
    .eq('jenis', 'ECO_POIN_TX')
    .order('id', { ascending: false })
    .range(0, 4999);

  if (error) throw error;

  return (data || []).map((row: any) => ({
    id: row.id,
    ...(row.metadata || {}),
  }));
}

export async function GET() {
  try {
    const [{ config }, transactions] = await Promise.all([loadConfig(), loadTransactions()]);

    return NextResponse.json(
      {
        success: true,
        config,
        transactions,
      },
      {
        headers: {
          'Cache-Control': 'private, no-cache, no-store, max-age=0, must-revalidate',
        },
      }
    );
  } catch (err: any) {
    console.error('GET /api/eco-poin Error:', err);
    return NextResponse.json(
      { success: false, error: 'Gagal memuat data Eco-Poin: ' + (err?.message || '') },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const action = String(body.action || '').trim().toLowerCase();
    const { tanggal, jam, iso } = getWibDateTime();

    if (action === 'save_config') {
      const poinPerBotol = Math.max(1, Math.min(100, Number(body.poinPerBotol) || 2));
      const rawKatalog = Array.isArray(body.katalog) ? body.katalog : DEFAULT_ECO_POIN_CONFIG.katalog;
      const katalog: EcoPoinCatalogItem[] = rawKatalog
        .map((item: any, idx: number) => ({
          id: String(item.id || `item_${idx}_${Date.now()}`),
          nama: String(item.nama || '').trim(),
          hargaPoin: Math.max(1, Number(item.hargaPoin) || 1),
          icon: String(item.icon || 'fa-gift').trim(),
          deskripsi: String(item.deskripsi || '').trim(),
        }))
        .filter((i: EcoPoinCatalogItem) => i.nama.length > 0);

      if (katalog.length === 0) {
        return NextResponse.json(
          { success: false, error: 'Minimal harus ada 1 item di katalog koperasi.' },
          { status: 400 }
        );
      }

      const { rowId } = await loadConfig();
      const newMeta = { poinPerBotol, katalog, updatedAt: iso };

      if (rowId) {
        const { error } = await supabase
          .from('profil_lembaga')
          .update({ metadata: newMeta })
          .eq('id', rowId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('profil_lembaga').insert([
          {
            jenis: 'ECO_POIN_CONFIG',
            isi: 'ECO_POIN_CONFIG',
            metadata: newMeta,
          },
        ]);
        if (error) throw error;
      }

      return NextResponse.json({
        success: true,
        message: 'Pengaturan Eco-Poin berhasil disimpan',
        config: { poinPerBotol, katalog },
      });
    }

    if (action === 'setor') {
      const siswaId = String(body.siswaId || '').trim();
      const nama = String(body.nama || '').trim();
      const kelas = String(body.kelas || '').trim();
      const rfidUid = String(body.rfidUid || '').trim();
      const foto = String(body.foto || '').trim();
      const petugas = String(body.petugas || 'Petugas Eco-Poin').trim();
      const jumlahBotol = Math.max(1, Math.round(Number(body.jumlahBotol) || 1));

      if (!siswaId || !nama) {
        return NextResponse.json(
          { success: false, error: 'Data siswa tidak lengkap.' },
          { status: 400 }
        );
      }

      const { config } = await loadConfig();
      const poinDidapat =
        body.customPoin !== undefined && Number(body.customPoin) > 0
          ? Math.round(Number(body.customPoin))
          : jumlahBotol * config.poinPerBotol;

      const txMeta = {
        tipe: 'setor' as const,
        siswaId,
        rfidUid,
        nama,
        kelas: kelas || '-',
        foto,
        jumlahBotol,
        poin: poinDidapat,
        items: [],
        keterangan: String(body.keterangan || `Setor ${jumlahBotol} botol plastik bersih`).trim(),
        petugas,
        tanggal: String(body.tanggal || tanggal),
        jam,
        createdAt: iso,
      };

      const { data: inserted, error } = await supabase
        .from('profil_lembaga')
        .insert([
          {
            jenis: 'ECO_POIN_TX',
            isi: `${txMeta.tanggal} | SETOR | ${nama}`,
            metadata: txMeta,
          },
        ])
        .select('id, metadata')
        .single();

      if (error) throw error;

      // Hitung total saldo terbaru siswa ini
      const allTx = await loadTransactions();
      const saldoSiswa = allTx
        .filter((t: any) => String(t.siswaId) === siswaId)
        .reduce((acc: number, t: any) => acc + Number(t.poin || 0), 0);

      return NextResponse.json({
        success: true,
        transaction: { id: inserted.id, ...inserted.metadata },
        poinDidapat,
        saldoTerbaru: saldoSiswa,
      });
    }

    if (action === 'tukar') {
      const siswaId = String(body.siswaId || '').trim();
      const nama = String(body.nama || '').trim();
      const kelas = String(body.kelas || '').trim();
      const rfidUid = String(body.rfidUid || '').trim();
      const foto = String(body.foto || '').trim();
      const petugas = String(body.petugas || 'Pengurus Koperasi').trim();
      const items = Array.isArray(body.items) ? body.items : [];

      if (!siswaId || !nama || items.length === 0) {
        return NextResponse.json(
          { success: false, error: 'Pilih siswa dan minimal 1 item untuk ditukarkan.' },
          { status: 400 }
        );
      }

      const cleanedItems = items
        .map((it: any) => ({
          id: String(it.id || ''),
          nama: String(it.nama || '').trim(),
          hargaPoin: Math.max(1, Number(it.hargaPoin) || 1),
          qty: Math.max(1, Math.round(Number(it.qty) || 1)),
        }))
        .filter((it: any) => it.nama.length > 0 && it.qty > 0);

      const totalBiayaPoin = cleanedItems.reduce(
        (sum: number, it: any) => sum + it.hargaPoin * it.qty,
        0
      );

      if (totalBiayaPoin <= 0) {
        return NextResponse.json(
          { success: false, error: 'Total poin penukaran tidak valid.' },
          { status: 400 }
        );
      }

      const allTx = await loadTransactions();
      const saldoSaatIni = allTx
        .filter((t: any) => String(t.siswaId) === siswaId)
        .reduce((acc: number, t: any) => acc + Number(t.poin || 0), 0);

      if (saldoSaatIni < totalBiayaPoin) {
        return NextResponse.json(
          {
            success: false,
            error: `Saldo poin ${nama} (${saldoSaatIni} poin) tidak mencukupi untuk penukaran ${totalBiayaPoin} poin.`,
          },
          { status: 400 }
        );
      }

      const itemSummary = cleanedItems
        .map((it: any) => `${it.qty}x ${it.nama}`)
        .join(', ');

      const txMeta = {
        tipe: 'tukar' as const,
        siswaId,
        rfidUid,
        nama,
        kelas: kelas || '-',
        foto,
        jumlahBotol: 0,
        poin: -totalBiayaPoin,
        items: cleanedItems,
        keterangan: `Tukar Koperasi: ${itemSummary}`,
        petugas,
        tanggal: String(body.tanggal || tanggal),
        jam,
        createdAt: iso,
      };

      const { data: inserted, error } = await supabase
        .from('profil_lembaga')
        .insert([
          {
            jenis: 'ECO_POIN_TX',
            isi: `${txMeta.tanggal} | TUKAR | ${nama}`,
            metadata: txMeta,
          },
        ])
        .select('id, metadata')
        .single();

      if (error) throw error;

      const sisaPoin = saldoSaatIni - totalBiayaPoin;

      return NextResponse.json({
        success: true,
        transaction: { id: inserted.id, ...inserted.metadata },
        totalBiayaPoin,
        sisaPoin,
      });
    }

    if (action === 'edit_tx') {
      const id = Number(body.id);
      if (!id || isNaN(id)) {
        return NextResponse.json({ success: false, error: 'ID transaksi tidak valid.' }, { status: 400 });
      }

      const { data: existing, error: getErr } = await supabase
        .from('profil_lembaga')
        .select('id, metadata')
        .eq('id', id)
        .eq('jenis', 'ECO_POIN_TX')
        .maybeSingle();

      if (getErr || !existing) {
        return NextResponse.json({ success: false, error: 'Transaksi tidak ditemukan.' }, { status: 404 });
      }

      const prevMeta = existing.metadata || {};
      const nextMeta = {
        ...prevMeta,
        ...(body.jumlahBotol !== undefined ? { jumlahBotol: Math.max(0, Math.round(Number(body.jumlahBotol) || 0)) } : {}),
        ...(body.poin !== undefined ? { poin: Math.round(Number(body.poin) || 0) } : {}),
        ...(body.keterangan !== undefined ? { keterangan: String(body.keterangan || '').trim() } : {}),
        ...(body.tanggal !== undefined && body.tanggal ? { tanggal: String(body.tanggal).trim() } : {}),
      };

      const { error: updErr } = await supabase
        .from('profil_lembaga')
        .update({ metadata: nextMeta })
        .eq('id', id);

      if (updErr) throw updErr;

      return NextResponse.json({
        success: true,
        message: 'Transaksi berhasil diperbarui',
        transaction: { id, ...nextMeta },
      });
    }

    return NextResponse.json({ success: false, error: 'Aksi tidak dikenali.' }, { status: 400 });
  } catch (err: any) {
    console.error('POST /api/eco-poin Error:', err);
    return NextResponse.json(
      { success: false, error: 'Gagal memproses transaksi Eco-Poin: ' + (err?.message || '') },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const reset = searchParams.get('reset');
    const id = searchParams.get('id');

    if (reset === 'all') {
      const { error } = await supabase
        .from('profil_lembaga')
        .delete()
        .eq('jenis', 'ECO_POIN_TX');

      if (error) throw error;
      return NextResponse.json({
        success: true,
        message: 'Seluruh riwayat transaksi Eco-Poin berhasil dikosongkan.',
      });
    }

    if (!id) {
      return NextResponse.json({ success: false, error: 'Parameter id diperlukan.' }, { status: 400 });
    }

    const { error } = await supabase
      .from('profil_lembaga')
      .delete()
      .eq('id', Number(id))
      .eq('jenis', 'ECO_POIN_TX');

    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Transaksi berhasil dihapus.' });
  } catch (err: any) {
    console.error('DELETE /api/eco-poin Error:', err);
    return NextResponse.json(
      { success: false, error: 'Gagal menghapus transaksi: ' + (err?.message || '') },
      { status: 500 }
    );
  }
}
