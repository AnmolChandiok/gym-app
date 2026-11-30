"use client";

/**
 * Compress a photo in the browser before upload: longest side 1080 px,
 * WebP (or JPEG where WebP encoding isn't supported), ~150–300 KB.
 */
export async function compressImage(file: File, maxSide = 1080, quality = 0.74) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    let dataUrl = canvas.toDataURL("image/webp", quality);
    if (!dataUrl.startsWith("data:image/webp")) dataUrl = canvas.toDataURL("image/jpeg", quality + 0.04);
    // Still big (very detailed photo)? Step quality down.
    for (let q = quality - 0.1; dataUrl.length > 600_000 && q > 0.4; q -= 0.1) {
      dataUrl = canvas.toDataURL(dataUrl.startsWith("data:image/webp") ? "image/webp" : "image/jpeg", q);
    }
    return { dataUrl, w, h, bytes: Math.round(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4), originalBytes: file.size };
  } finally {
    URL.revokeObjectURL(url);
  }
}
