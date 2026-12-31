export const IMAGE_MAX_WIDTH = 1400;
export const IMAGE_MAX_HEIGHT = 1800;
/** Files larger than this keep their own bytes when they need no downscale. */
export const IMAGE_MAX_INLINE_BYTES = 1.5 * 1024 * 1024;

export interface ImageSize {
  width: number;
  height: number;
}

/** Scales a size down to fit the limits, keeping the aspect ratio. Never scales up. */
export function fitImageSize(
  width: number,
  height: number,
  maxWidth: number = IMAGE_MAX_WIDTH,
  maxHeight: number = IMAGE_MAX_HEIGHT
): ImageSize {
  const w = Math.max(1, Math.round(width || 0));
  const h = Math.max(1, Math.round(height || 0));
  if (!Number.isFinite(w) || !Number.isFinite(h) || width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  if (scale >= 1) return { width: w, height: h };
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** True when the file looks like an image the browser can show. */
export function isImageFile(file: { type?: string; name?: string }): boolean {
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(file.name || '');
}

/** A plain alt text made from the file name: "growth-chart.png" -> "growth chart". */
export function altTextFromFileName(name: string): string {
  return (name || '')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Camera files have generic names ("IMG_4821.JPG"); give them a plain alt text. */
export function imageAltFromFileName(name: string): string {
  const base = (name || '').trim();
  if (/^(img|dsc|dscn|pxl|photo|image|screenshot|camera)[\s_-]*\d+/i.test(base)) {
    return 'Photo';
  }
  return altTextFromFileName(base) || 'Image';
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not open the image.'));
    img.src = src;
  });
}

/**
 * Reads a local image file into a data URL the page can show and export.
 * Large photos are downscaled with a canvas so the saved chapter stays small.
 */
export async function imageFileToDataUrl(
  file: File,
  limits: { maxWidth?: number; maxHeight?: number; quality?: number } = {}
): Promise<{ dataUrl: string; width: number; height: number; downscaled: boolean }> {
  const maxWidth = limits.maxWidth ?? IMAGE_MAX_WIDTH;
  const maxHeight = limits.maxHeight ?? IMAGE_MAX_HEIGHT;
  const quality = limits.quality ?? 0.82;
  const type = (file.type || '').toLowerCase();

  // Vector and animated files cannot go through a canvas without losing content.
  if (type === 'image/svg+xml' || type === 'image/gif') {
    const dataUrl = await readAsDataUrl(file);
    return { dataUrl, width: 0, height: 0, downscaled: false };
  }

  const original = await readAsDataUrl(file);
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return { dataUrl: original, width: 0, height: 0, downscaled: false };
  }

  const img = await loadImageElement(original);
  const naturalWidth = img.naturalWidth || img.width || 0;
  const naturalHeight = img.naturalHeight || img.height || 0;
  if (naturalWidth <= 0 || naturalHeight <= 0) {
    return { dataUrl: original, width: naturalWidth, height: naturalHeight, downscaled: false };
  }

  const target = fitImageSize(naturalWidth, naturalHeight, maxWidth, maxHeight);
  const needsResize = target.width < naturalWidth || target.height < naturalHeight;
  if (!needsResize) {
    const tooBig = file.size > IMAGE_MAX_INLINE_BYTES;
    if (!tooBig) {
      return { dataUrl: original, width: naturalWidth, height: naturalHeight, downscaled: false };
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl: original, width: naturalWidth, height: naturalHeight, downscaled: false };
  ctx.drawImage(img, 0, 0, target.width, target.height);
  const keepPng = type === 'image/png';
  const dataUrl = keepPng
    ? canvas.toDataURL('image/png')
    : canvas.toDataURL('image/jpeg', quality);
  return { dataUrl, width: target.width, height: target.height, downscaled: true };
}
