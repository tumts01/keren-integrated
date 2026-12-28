/**
 * Utilitas kompresi PDF otomatis di sisi client (browser) menggunakan pdfjs-dist + jsPDF.
 * Cocok untuk berkas scan rapor / dokumen multi-halaman agar teks & angka nilai tetap terbaca jelas
 * namun ukuran berkas turun drastis hingga aman diunggah (< 3.2 MB).
 */

export interface PdfCompressProgress {
  currentPage: number;
  totalPages: number;
  attempt: number;
  message: string;
}

export interface PdfCompressOptions {
  /** Ambang batas ukuran file mulai dikompresi. Default: 2.5 MB */
  triggerBytes?: number;
  /** Target maksimal ukuran PDF akhir. Default: 3.2 MB (aman di bawah batas 4.5 MB Vercel) */
  targetMaxBytes?: number;
  /** Callback progres per halaman */
  onProgress?: (info: PdfCompressProgress) => void;
}

export interface PdfCompressionResult {
  file: File;
  isCompressed: boolean;
  originalSize: number;
  compressedSize: number;
  ratioPercent: number;
  pageCount: number;
}

export function formatPdfSize(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function compressPdfDocument(
  file: File,
  options: PdfCompressOptions = {}
): Promise<PdfCompressionResult> {
  const originalSize = file.size;
  const triggerBytes = options.triggerBytes ?? 2.5 * 1024 * 1024;
  const targetMaxBytes = options.targetMaxBytes ?? 3.2 * 1024 * 1024;

  // Jika ukuran sudah kecil dan aman, tidak perlu dikompresi ulang agar kualitas asli terjaga
  if (originalSize <= triggerBytes) {
    return {
      file,
      isCompressed: false,
      originalSize,
      compressedSize: originalSize,
      ratioPercent: 0,
      pageCount: 0,
    };
  }

  const pdfjsLib: any = await import('pdfjs-dist');
  const { jsPDF } = await import('jspdf');

  // Gunakan worker lokal dari /public agar tidak bergantung CDN luar
  if (pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdfDoc = await loadingTask.promise;
  const totalPages: number = pdfDoc.numPages || 1;

  const passes =
    totalPages > 12
      ? [
          { maxSidePx: 1400, quality: 0.65 },
          { maxSidePx: 1180, quality: 0.54 },
          { maxSidePx: 980, quality: 0.44 },
        ]
      : [
          { maxSidePx: 1680, quality: 0.74 },
          { maxSidePx: 1320, quality: 0.58 },
          { maxSidePx: 1060, quality: 0.46 },
        ];

  let bestBlob: Blob | null = null;

  try {
    for (let attemptIdx = 0; attemptIdx < passes.length; attemptIdx++) {
      const { maxSidePx, quality } = passes[attemptIdx];
      let outPdf: any = null;

      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        options.onProgress?.({
          currentPage: pageNum,
          totalPages,
          attempt: attemptIdx + 1,
          message:
            attemptIdx === 0
              ? `Mengompresi halaman ${pageNum} dari ${totalPages}...`
              : `Mengoptimalkan ukuran (tahap ${attemptIdx + 1}) - halaman ${pageNum}/${totalPages}...`,
        });

        const page = await pdfDoc.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1 });
        const pageWidthPt = baseViewport.width;
        const pageHeightPt = baseViewport.height;
        const longestPt = Math.max(pageWidthPt, pageHeightPt);

        // Skala render proporsional agar resolusi tajam namun tidak memicu crash RAM di HP
        const renderScale = Math.min(2.0, Math.max(0.65, maxSidePx / Math.max(1, longestPt)));
        const renderViewport = page.getViewport({ scale: renderScale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(renderViewport.width));
        canvas.height = Math.max(1, Math.round(renderViewport.height));

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Gagal membuat canvas browser untuk kompresi PDF.');
        }

        // Latar belakang putih solid agar halaman PDF transparan tidak menjadi hitam
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({
          canvasContext: ctx,
          viewport: renderViewport,
        }).promise;

        const imgDataUrl = canvas.toDataURL('image/jpeg', quality);

        // Bersihkan memori canvas segera setelah halaman selesai dirender
        canvas.width = 0;
        canvas.height = 0;

        const orientation = pageWidthPt > pageHeightPt ? 'l' : 'p';
        const format: [number, number] = [pageWidthPt, pageHeightPt];

        if (!outPdf) {
          outPdf = new jsPDF({
            orientation,
            unit: 'pt',
            format,
            compress: true,
          });
        } else {
          outPdf.addPage(format, orientation);
        }

        outPdf.addImage(imgDataUrl, 'JPEG', 0, 0, pageWidthPt, pageHeightPt, undefined, 'FAST');
      }

      if (outPdf) {
        const candidateBlob: Blob = outPdf.output('blob');
        if (!bestBlob || candidateBlob.size < bestBlob.size) {
          bestBlob = candidateBlob;
        }
        if (candidateBlob.size <= targetMaxBytes) {
          break;
        }
      }
    }
  } finally {
    try {
      await pdfDoc.destroy();
    } catch {}
  }

  // Gunakan hasil kompresi bila lebih kecil dari asli (atau file asli melewati batas target)
  if (bestBlob && (bestBlob.size < originalSize || originalSize > targetMaxBytes)) {
    const cleanName = file.name.toLowerCase().endsWith('.pdf')
      ? file.name
      : `${file.name.replace(/\.[^.]+$/, '')}.pdf`;
    const compressedFile = new File([bestBlob], cleanName, {
      type: 'application/pdf',
      lastModified: Date.now(),
    });
    const ratio = Math.max(0, Math.round(((originalSize - bestBlob.size) / originalSize) * 100));

    return {
      file: compressedFile,
      isCompressed: true,
      originalSize,
      compressedSize: bestBlob.size,
      ratioPercent: ratio,
      pageCount: totalPages,
    };
  }

  return {
    file,
    isCompressed: false,
    originalSize,
    compressedSize: originalSize,
    ratioPercent: 0,
    pageCount: totalPages,
  };
}
