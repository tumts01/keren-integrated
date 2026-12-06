import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = ['diterima', 'cadangan', 'tidak_diterima', 'proses'] as const;
type StatusPenerimaan = (typeof VALID_STATUSES)[number];

interface AssignmentItem {
  id: string | number;
  statusKelulusan: string;
  catatan?: string;
  clearCatatan?: boolean;
}

const CHUNK_SIZE = 15;

async function runBatchedUpdates(
  tasks: Array<{ id: string | number; metadata: Record<string, any> }>
): Promise<{ updatedCount: number; failedCount: number }> {
  let updatedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < tasks.length; i += CHUNK_SIZE) {
    const chunk = tasks.slice(i, i + CHUNK_SIZE);
    const results = await Promise.all(
      chunk.map(async (item) => {
        const { error } = await supabase
          .from('data_spmb')
          .update({ metadata: item.metadata })
          .eq('id', item.id);
        return !error;
      })
    );
    for (const ok of results) {
      if (ok) updatedCount++;
      else failedCount++;
    }
  }

  return { updatedCount, failedCount };
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const nowIso = new Date().toISOString();

    // Skenario 0: Assignments per murid (mendukung status & catatan berbeda per murid dalam 1 eksekusi)
    if (Array.isArray(body.assignments) && body.assignments.length > 0) {
      const rawAssignments: AssignmentItem[] = body.assignments;
      const assignmentMap = new Map<string, { status: StatusPenerimaan; catatan?: string; clearCatatan?: boolean }>();
      const targetIds: (string | number)[] = [];

      for (const item of rawAssignments) {
        if (item?.id === undefined || item?.id === null) continue;
        const st = String(item.statusKelulusan || '').trim().toLowerCase() as StatusPenerimaan;
        if (!VALID_STATUSES.includes(st)) continue;
        const key = String(item.id);
        if (!assignmentMap.has(key)) {
          targetIds.push(item.id);
        }
        assignmentMap.set(key, {
          status: st,
          catatan: typeof item.catatan === 'string' ? item.catatan.trim() : undefined,
          clearCatatan: Boolean(item.clearCatatan),
        });
      }

      if (targetIds.length === 0) {
        return NextResponse.json(
          { success: false, error: 'Tidak ada data murid valid yang akan diperbarui.' },
          { status: 400 }
        );
      }

      // Fetch existing metadata in batches of 200 to stay safely within query limits
      const existingRows: any[] = [];
      for (let i = 0; i < targetIds.length; i += 200) {
        const idBatch = targetIds.slice(i, i + 200);
        const { data: rows, error: fetchError } = await supabase
          .from('data_spmb')
          .select('id, metadata')
          .in('id', idBatch);
        if (fetchError) throw fetchError;
        if (rows) existingRows.push(...rows);
      }

      const updateTasks: Array<{ id: string | number; metadata: Record<string, any> }> = [];
      for (const row of existingRows) {
        const spec = assignmentMap.get(String(row.id));
        if (!spec) continue;
        const meta = { ...(row.metadata || {}) };

        meta.status_kelulusan = spec.status;
        meta.tgl_keputusan_penerimaan = spec.status === 'proses' ? '' : nowIso;

        if (spec.clearCatatan) {
          meta.catatan_kelulusan = '';
        } else if (spec.catatan !== undefined && spec.catatan !== '') {
          meta.catatan_kelulusan = spec.catatan;
        }

        updateTasks.push({ id: row.id, metadata: meta });
      }

      const { updatedCount, failedCount } = await runBatchedUpdates(updateTasks);

      return NextResponse.json({
        success: true,
        updatedCount,
        failedCount,
        skippedCount: Math.max(0, targetIds.length - existingRows.length),
        mode: 'assignments',
      });
    }

    // Legacy & Filter-based Skenario 1 (ids) & Skenario 2 (targetJalur / targetJalurs)
    const ids: (string | number)[] = Array.isArray(body.ids) ? body.ids : [];
    const targetJalur = (body.targetJalur || '').trim();
    const targetJalurs: string[] = Array.isArray(body.targetJalurs)
      ? body.targetJalurs.map((j: any) => String(j || '').trim().toLowerCase()).filter(Boolean)
      : [];
    const statusKelulusan = (body.statusKelulusan || '').trim().toLowerCase() as StatusPenerimaan;
    const onlyProses = Boolean(body.onlyProses);
    const catatan = (body.catatan || '').trim();
    const clearCatatan = Boolean(body.clearCatatan);

    if (!statusKelulusan) {
      return NextResponse.json(
        { success: false, error: 'Status penerimaan harus dipilih' },
        { status: 400 }
      );
    }

    if (!VALID_STATUSES.includes(statusKelulusan)) {
      return NextResponse.json(
        { success: false, error: `Status penerimaan "${statusKelulusan}" tidak valid. Pilihan: diterima, cadangan, tidak_diterima, proses` },
        { status: 400 }
      );
    }

    const buildUpdatedMeta = (meta: Record<string, any>) => {
      const next: Record<string, any> = {
        ...meta,
        status_kelulusan: statusKelulusan,
        tgl_keputusan_penerimaan: statusKelulusan === 'proses' ? '' : nowIso,
      };
      if (clearCatatan) {
        next.catatan_kelulusan = '';
      } else if (catatan) {
        next.catatan_kelulusan = catatan;
      }
      return next;
    };

    // Skenario 1: Eksekusi berdasarkan daftar ID yang dipilih
    if (ids.length > 0) {
      const existingRows: any[] = [];
      for (let i = 0; i < ids.length; i += 200) {
        const idBatch = ids.slice(i, i + 200);
        const { data: rows, error: fetchError } = await supabase
          .from('data_spmb')
          .select('id, metadata')
          .in('id', idBatch);
        if (fetchError) throw fetchError;
        if (rows) existingRows.push(...rows);
      }

      const updateTasks: Array<{ id: string | number; metadata: Record<string, any> }> = [];
      let skippedCount = 0;

      for (const row of existingRows) {
        const meta = row.metadata || {};
        const currentStatus = (meta.status_kelulusan || 'proses').toLowerCase();
        if (onlyProses && currentStatus !== 'proses') {
          skippedCount++;
          continue;
        }
        updateTasks.push({ id: row.id, metadata: buildUpdatedMeta(meta) });
      }

      const { updatedCount, failedCount } = await runBatchedUpdates(updateTasks);

      return NextResponse.json({
        success: true,
        updatedCount,
        skippedCount,
        failedCount,
        statusKelulusan,
        mode: 'by_ids',
      });
    }

    // Skenario 2: Eksekusi massal berdasarkan Jalur Pendaftaran (mendukung 1 atau banyak jalur)
    const { data: rows, error: fetchError } = await supabase
      .from('data_spmb')
      .select('id, metadata');

    if (fetchError) throw fetchError;

    const isSemuaJalur =
      targetJalurs.length === 0 &&
      (!targetJalur || targetJalur.toLowerCase() === 'semua jalur' || targetJalur.toLowerCase() === 'semua');

    const updateTasks: Array<{ id: string | number; metadata: Record<string, any> }> = [];
    let skippedCount = 0;

    for (const row of rows || []) {
      const meta = row.metadata || {};
      const jalur = (meta['Jalur Pendaftaran'] || 'Reguler').toLowerCase();
      const currentStatus = (meta.status_kelulusan || 'proses').toLowerCase();

      if (!isSemuaJalur) {
        if (targetJalurs.length > 0) {
          if (!targetJalurs.includes(jalur)) continue;
        } else if (jalur !== targetJalur.toLowerCase()) {
          continue;
        }
      }

      if (onlyProses && currentStatus !== 'proses') {
        skippedCount++;
        continue;
      }

      updateTasks.push({ id: row.id, metadata: buildUpdatedMeta(meta) });
    }

    const { updatedCount, failedCount } = await runBatchedUpdates(updateTasks);

    return NextResponse.json({
      success: true,
      updatedCount,
      skippedCount,
      failedCount,
      targetJalur,
      targetJalurs,
      statusKelulusan,
      mode: 'by_jalur',
    });
  } catch (err: any) {
    console.error('Update Status Penerimaan Massal Error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
