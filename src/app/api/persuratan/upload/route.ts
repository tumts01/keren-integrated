import { NextResponse } from 'next/server';
import { uploadFileToDrive } from '@/lib/google-drive';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function inferMimeType(fileName: string, rawType?: string): string {
  if (rawType && rawType.trim()) return rawType.trim();
  const lower = (fileName || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lower.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.doc')) return 'application/msword';
  return 'application/octet-stream';
}

function isAllowedDriveUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'drive.google.com' ||
      host === 'docs.google.com' ||
      host.endsWith('.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

// GET: Menyediakan konfigurasi upload langsung ke Google Drive (hanya untuk staf/guru terautentikasi via proxy.ts)
// Dipakai saat ukuran file > 3.5 MB agar tidak terbentur batas payload 4.5 MB Vercel Serverless
export async function GET() {
  const uploadUrl = process.env.GOOGLE_APPS_SCRIPT_UPLOAD_URL || '';
  const folderId = process.env.GOOGLE_DRIVE_PERSURATAN_FOLDER_ID || '';

  if (!uploadUrl || !folderId) {
    return NextResponse.json(
      { success: false, error: 'Konfigurasi Google Drive Persuratan belum lengkap di server' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    uploadUrl,
    folderId,
  });
}

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get('content-type') || '';
    let rowNumber: string | number | null = null;
    let type = '';
    let fileUrl = '';

    // Mode 1: JSON (setelah upload langsung ke Google Drive untuk file besar > 3.5 MB)
    if (contentType.includes('application/json')) {
      const body = await req.json();
      rowNumber = body.rowNumber ?? null;
      type = String(body.type || '').trim();
      fileUrl = String(body.fileUrl || body.url || '').trim();

      if (!rowNumber || !type || !fileUrl) {
        return NextResponse.json(
          { success: false, error: 'Data tidak lengkap (rowNumber, type, atau fileUrl hilang)' },
          { status: 400 }
        );
      }

      if (!isAllowedDriveUrl(fileUrl)) {
        return NextResponse.json(
          { success: false, error: 'Tautan arsip harus berasal dari Google Drive yang valid' },
          { status: 400 }
        );
      }
    } else {
      // Mode 2: Multipart FormData (upload normal melalui server untuk file <= 3.5 MB)
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      rowNumber = formData.get('rowNumber') as string | null;
      type = String(formData.get('type') || '').trim(); // 'keluar' or 'masuk'

      if (!file || !rowNumber || !type) {
        return NextResponse.json(
          { success: false, error: 'Data tidak lengkap (file, rowNumber, atau type hilang)' },
          { status: 400 }
        );
      }

      const folderId = process.env.GOOGLE_DRIVE_PERSURATAN_FOLDER_ID;
      if (!folderId) {
        return NextResponse.json(
          { success: false, error: 'Folder ID Google Drive belum dikonfigurasi' },
          { status: 500 }
        );
      }

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const mimeType = inferMimeType(file.name, file.type);

      const driveRes = await uploadFileToDrive(buffer, file.name, mimeType, folderId);
      fileUrl = driveRes.webViewLink || '';

      if (!fileUrl) {
        return NextResponse.json(
          { success: false, error: 'Gagal mendapatkan link dari Google Drive' },
          { status: 500 }
        );
      }
    }

    // Update Supabase
    const tableName = type === 'keluar' ? 'data_surat_keluar' : 'data_surat_masuk';
    const targetId = parseInt(String(rowNumber), 10);

    if (isNaN(targetId)) {
      return NextResponse.json(
        { success: false, error: 'ID baris surat tidak valid' },
        { status: 400 }
      );
    }

    const { data: existing, error: getErr } = await supabase
      .from(tableName)
      .select('metadata')
      .eq('id', targetId)
      .single();

    if (getErr || !existing) {
      return NextResponse.json(
        { success: false, error: 'Baris surat tidak ditemukan di Database' },
        { status: 404 }
      );
    }

    const newMeta = {
      ...existing.metadata,
      'FILE/SCAN SURAT': fileUrl,
    };

    const { error: updateErr } = await supabase
      .from(tableName)
      .update({ metadata: newMeta })
      .eq('id', targetId);

    if (updateErr) throw updateErr;

    return NextResponse.json({ success: true, url: fileUrl, fileUrl });
  } catch (error: any) {
    console.error('POST Persuratan Upload Error:', error);
    return NextResponse.json(
      { success: false, error: 'Gagal mengupload file: ' + (error?.message || 'Kesalahan server') },
      { status: 500 }
    );
  }
}
