/** Crops a photo to a 4:5 portrait around the centre-top (where faces usually are) and shrinks it to a small JPEG. */
export async function portraitJpeg(file: File, width = 600): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const h = Math.round(width * 1.25);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = h;
  const x = c.getContext('2d')!;
  const want = 4 / 5;
  let sw = bitmap.width;
  let sh = bitmap.height;
  if (sw / sh > want) sw = sh * want; else sh = sw / want;
  const sx = (bitmap.width - sw) / 2;
  const sy = Math.max(0, (bitmap.height - sh) * 0.3);
  x.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, h);
  bitmap.close();
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read that photo.'))), 'image/jpeg', 0.86));
}
