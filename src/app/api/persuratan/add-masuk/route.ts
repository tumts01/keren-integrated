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

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get('content-type') || '';
    let tanggal = '';
    let namaSurat = '';
    let asalSurat = '';
    let fileUrl = '';

    if (contentType.includes('application/json')) {
      const body = await req.json();
      tanggal = String(body.tanggal || '').trim();
      namaSurat = String(body.namaSurat || '').trim();
      asalSurat = String(body.asalSurat || '').trim();
      fileUrl = String(body.fileUrl || body.url || '').trim();

      if (!tanggal || !namaSurat || !asalSurat || !fileUrl) {
        return NextResponse.json(
          { success: false, error: 'Semua field dan file wajib diisi' },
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
      const formData = await req.formData();
      tanggal = String(formData.get('tanggal') || '').trim();
      namaSurat = String(formData.get('namaSurat') || '').trim();
      asalSurat = String(formData.get('asalSurat') || '').trim();
      const file = formData.get('file') as File | null;

      if (!tanggal || !namaSurat || !asalSurat || !file) {
        return NextResponse.json(
          { success: false, error: 'Semua field dan file wajib diisi' },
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

    const newRow = {
      'TANGGAL TERIMA': tanggal,
      'NAMA SURAT': namaSurat,
      'NAMA INSTANSI': asalSurat,
      'FILE/SCAN SURAT': fileUrl,
    };

    const { data: inserted, error } = await supabase
      .from('data_surat_masuk')
      .insert([{ metadata: newRow }])
      .select('id')
      .single();

    if (error) throw error;

    return NextResponse.json({
      success: true,
      url: fileUrl,
      fileUrl,
      rowNumber: inserted?.id,
    });
  } catch (error: any) {
    console.error('POST Add Surat Masuk Error:', error);
    return NextResponse.json(
      { success: false, error: 'Gagal menambah surat masuk: ' + (error?.message || 'Kesalahan server') },
      { status: 500 }
    );
  }
}
