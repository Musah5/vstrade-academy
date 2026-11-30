export interface ProcessedReceipt {
  dataUrl: string;
  thumbUrl: string;
  isPdf: boolean;
}

const ALLOWED_RASTER_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

export async function compressImageToDataUrl(
  file: Blob,
  maxWidth = 1200,
  maxBytes = 320_000
): Promise<string> {
  if (file.size > 15_000_000) {
    throw new Error('Selected image file is too large (max 15 MB).');
  }
  if (file.type && !ALLOWED_RASTER_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Please upload a PNG, JPG, WebP, or GIF image.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or unsupported image file.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        let quality = 0.84;
        let out = canvas.toDataURL('image/jpeg', quality);
        while (out.length > maxBytes && quality > 0.35) {
          quality -= 0.1;
          out = canvas.toDataURL('image/jpeg', quality);
        }
        if (out.length > maxBytes) {
          const smallerW = Math.round(w * 0.72);
          const smallerH = Math.round(h * 0.72);
          canvas.width = smallerW;
          canvas.height = smallerH;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, smallerW, smallerH);
          ctx.drawImage(img, 0, 0, smallerW, smallerH);
          out = canvas.toDataURL('image/jpeg', 0.65);
        }
        if (out.length > maxBytes) {
          reject(new Error('Compressed image still exceeds storage size budget. Try cropping closer.'));
          return;
        }
        resolve(out);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function processReceiptFile(file: File | Blob): Promise<ProcessedReceipt> {
  const isPdf = file.type === 'application/pdf';
  if (isPdf) {
    if (file.size > 360_000) {
      throw new Error('PDF receipt must be 350 KB or smaller. You can upload a screenshot instead.');
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read PDF file.'));
      reader.onload = () => {
        const result = String(reader.result || '');
        if (!/^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i.test(result)) {
          reject(new Error('Invalid PDF file encoding.'));
          return;
        }
        resolve(result);
      };
      reader.readAsDataURL(file);
    });
    return {
      dataUrl,
      thumbUrl: '',
      isPdf: true,
    };
  }
  const dataUrl = await compressImageToDataUrl(file, 1300, 420_000);
  const thumbUrl = await compressImageToDataUrl(file, 360, 72_000);
  return {
    dataUrl,
    thumbUrl,
    isPdf: false,
  };
}
