import { NextResponse } from 'next/server';

import { supabase } from '@/lib/supabase';
import { getAllCachedDataInduk } from '@/lib/data-induk';

export const dynamic = 'force-dynamic';

function toWibDateString(dateInput: string | Date): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

async function getRaporData() {
  const rawSiswa = await getAllCachedDataInduk();

  const activeStudents = (rawSiswa || [])
    .map((row: any) => {
      let rombel = (row.metadata?.['ROMBEL KELAS 9'] || '').trim();
      if (!rombel) rombel = (row.metadata?.['ROMBEL KELAS 8'] || '').trim();
      if (!rombel) rombel = (row.metadata?.['ROMBEL KELAS 7'] || '').trim();
      if (!rombel) rombel = (row.metadata?.['ROMBEL'] || '').trim();

      return {
        nis: String(row.metadata?.['ID SISWA'] || row.id_siswa || '').trim(),
        nama: String(row.metadata?.['NAMA'] || row.nama || '').trim(),
        kelas: rombel,
        status: (row.metadata?.['STATUS SISWA'] || '').toLowerCase().trim(),
      };
    })
    .filter((s: any) => s.status === 'aktif' && s.kelas && s.nis);

  const configRes = await supabase
    .from('rapor_config')
    .select('key, value')
    .in('key', ['StartDate', 'EndDate']);

  const returnedResData: any[] = [];
  let rPage = 0;
  while (true) {
    const { data, error } = await supabase
      .from('rapor_pengembalian')
      .select('*')
      .range(rPage * 1000, (rPage + 1) * 1000 - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    returnedResData.push(...data);
    if (data.length < 1000) break;
    rPage++;
  }

  let startDate = '';
  let endDate = '';
  if (configRes.data) {
    const startRow = configRes.data.find((r) => r.key === 'StartDate');
    const endRow = configRes.data.find((r) => r.key === 'EndDate');
    if (startRow) startDate = startRow.value || '';
    if (endRow) endDate = endRow.value || '';
  }

  const returnedMap = new Map<string, { waktu: string; tanggal: string; ts: number }>();
  if (returnedResData.length > 0) {
    returnedResData.forEach((r) => {
      const scanData = (r.scan_data || '').trim();
      const nis = scanData.split(' ')[0];

      let isValidDate = true;
      const yyyymmdd = r.waktu ? toWibDateString(r.waktu) : '';
      if (startDate || endDate) {
        if (yyyymmdd) {
          if (startDate && yyyymmdd < startDate) isValidDate = false;
          if (endDate && yyyymmdd > endDate) isValidDate = false;
        } else {
          isValidDate = false;
        }
      }

      if (nis && isValidDate) {
        const ts = r.waktu ? new Date(r.waktu).getTime() : 0;
        const existing = returnedMap.get(nis);
        if (!existing || ts >= existing.ts) {
          returnedMap.set(nis, {
            waktu: r.waktu || '',
            tanggal: yyyymmdd,
            ts: Number.isNaN(ts) ? 0 : ts,
          });
        }
      }
    });
  }

  const missingStudents = activeStudents.filter((s: any) => !returnedMap.has(s.nis));
  const returnedList = activeStudents
    .filter((s: any) => returnedMap.has(s.nis))
    .map((s: any) => {
      const info = returnedMap.get(s.nis)!;
      return {
        nis: s.nis,
        nama: s.nama,
        kelas: s.kelas,
        waktu: info.waktu,
        tanggal: info.tanggal,
      };
    })
    .sort((a: any, b: any) => {
      const ta = a.waktu ? new Date(a.waktu).getTime() : 0;
      const tb = b.waktu ? new Date(b.waktu).getTime() : 0;
      return tb - ta;
    });

  const rekap: Record<string, { total: number; missing: number }> = {};
  for (const s of activeStudents) {
    if (!rekap[s.kelas]) {
      rekap[s.kelas] = { total: 0, missing: 0 };
    }
    rekap[s.kelas].total += 1;
  }

  for (const s of missingStudents) {
    if (rekap[s.kelas]) {
      rekap[s.kelas].missing += 1;
    }
  }

  const rekapArray = Object.keys(rekap)
    .map((k) => ({
      kelas: k,
      total: rekap[k].total,
      missing: rekap[k].missing,
      returned: rekap[k].total - rekap[k].missing,
    }))
    .sort((a, b) => a.kelas.localeCompare(b.kelas));

  return {
    startDate,
    endDate,
    rekap: rekapArray,
    missingList: missingStudents,
    returnedList,
    allActive: activeStudents,
  };
}

export async function GET() {
  try {
    const data = await getRaporData();
    return NextResponse.json({ success: true, ...data });
  } catch (error: any) {
    console.error('Rapor GET Error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { nis, nama, kelas, tanggal } = await request.json();
    if (!nis || !nama) {
      return NextResponse.json({ success: false, error: 'Data tidak lengkap' }, { status: 400 });
    }

    const scan_data = `${nis} ${nama} ${kelas}`;
    const todayWib = toWibDateString(new Date());
    let waktu = new Date().toISOString();
    if (
      tanggal &&
      typeof tanggal === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(tanggal) &&
      tanggal !== todayWib
    ) {
      waktu = new Date(`${tanggal}T08:00:00+07:00`).toISOString();
    }

    const { error } = await supabase.from('rapor_pengembalian').insert([{ scan_data, waktu }]);
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { startDate, endDate } = await request.json();

    const configData = [];
    if (startDate !== undefined) configData.push({ key: 'StartDate', value: startDate });
    if (endDate !== undefined) configData.push({ key: 'EndDate', value: endDate });

    if (configData.length > 0) {
      const { error } = await supabase
        .from('rapor_config')
        .upsert(configData, { onConflict: 'key' });
      if (error) throw error;
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
