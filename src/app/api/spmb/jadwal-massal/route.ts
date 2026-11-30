import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

interface ScheduleAssignmentItem {
  id: number | string;
  jadwalTes: string;
  detailJadwalTes?: Record<string, any> | null;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();

    // Skenario 0: Pemetaan Jadwal Tes Massal Per Sesi & Penguji (per siswa punya jadwal berbeda)
    if (Array.isArray(body.assignments) && body.assignments.length > 0) {
      const assignments: ScheduleAssignmentItem[] = body.assignments.filter(
        (a: any) => a && (a.id !== undefined && a.id !== null)
      );

      const assignmentMap = new Map<string, ScheduleAssignmentItem>();
      const targetIds: (number | string)[] = [];
      for (const item of assignments) {
        assignmentMap.set(String(item.id), item);
        targetIds.push(item.id);
      }

      const { data: rows, error: fetchError } = await supabase
        .from('data_spmb')
        .select('id, metadata')
        .in('id', targetIds);

      if (fetchError) throw fetchError;

      let updatedCount = 0;
      const chunkSize = 15;
      const allRows = rows || [];

      for (let i = 0; i < allRows.length; i += chunkSize) {
        const chunk = allRows.slice(i, i + chunkSize);
        const results = await Promise.all(
          chunk.map(async (row: any) => {
            const assigned = assignmentMap.get(String(row.id));
            if (!assigned) return false;
            const newMeta: Record<string, any> = {
              ...(row.metadata || {}),
              jadwal_tes: String(assigned.jadwalTes || '').trim(),
            };
            if (assigned.detailJadwalTes !== undefined) {
              newMeta.detail_jadwal_tes = assigned.detailJadwalTes;
            }
            const { error: updateError } = await supabase
              .from('data_spmb')
              .update({ metadata: newMeta })
              .eq('id', row.id);
            return !updateError;
          })
        );
        updatedCount += results.filter(Boolean).length;
      }

      return NextResponse.json({
        success: true,
        updatedCount,
        mode: 'by_assignments',
      });
    }

    const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
    const targetJalur = (body.targetJalur || 'Semua Jalur').trim();
    const jadwalTes = (body.jadwalTes || '').trim();

    // Skenario 1: Update berdasarkan daftar ID siswa yang dipilih (Checkbox)
    if (ids.length > 0) {
      const { data: rows, error: fetchError } = await supabase
        .from('data_spmb')
        .select('id, metadata')
        .in('id', ids);

      if (fetchError) throw fetchError;

      let updatedCount = 0;
      for (const row of rows || []) {
        const newMeta = {
          ...(row.metadata || {}),
          jadwal_tes: jadwalTes
        };

        const { error: updateError } = await supabase
          .from('data_spmb')
          .update({ metadata: newMeta })
          .eq('id', row.id);

        if (!updateError) {
          updatedCount++;
        }
      }

      return NextResponse.json({
        success: true,
        updatedCount,
        jadwalTes,
        mode: 'by_ids'
      });
    }

    // Skenario 2: Update massal berdasarkan Jalur Pendaftaran (1 atau banyak jalur)
    const targetJalurs: string[] = Array.isArray(body.targetJalurs)
      ? body.targetJalurs.map((j: any) => String(j || '').trim().toLowerCase()).filter(Boolean)
      : [];

    const { data: rows, error: fetchError } = await supabase.from('data_spmb').select('id, metadata');
    if (fetchError) throw fetchError;

    let updatedCount = 0;
    const isSemua =
      targetJalurs.length === 0 &&
      (targetJalur.toLowerCase() === 'semua jalur' || targetJalur.toLowerCase() === 'semua');

    for (const row of rows || []) {
      const meta = row.metadata || {};
      const jalur = String(meta['Jalur Pendaftaran'] || 'Reguler').trim().toLowerCase();

      const matched =
        isSemua ||
        (targetJalurs.length > 0 ? targetJalurs.includes(jalur) : jalur === targetJalur.toLowerCase());

      if (matched) {
        const newMeta = {
          ...meta,
          jadwal_tes: jadwalTes
        };

        const { error: updateError } = await supabase
          .from('data_spmb')
          .update({ metadata: newMeta })
          .eq('id', row.id);

        if (!updateError) {
          updatedCount++;
        }
      }
    }

    return NextResponse.json({
      success: true,
      updatedCount,
      targetJalur,
      jadwalTes,
      mode: 'by_jalur'
    });
  } catch (err: any) {
    console.error('Update Jadwal Massal Error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
