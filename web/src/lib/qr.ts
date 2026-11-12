/** A QR code (as a PNG data URL) that opens the Spark's share link. The library loads only when first needed. */
export async function qrDataUrl(text: string): Promise<string> {
  const { default: QRCode } = await import('qrcode');
  return QRCode.toDataURL(text, { margin: 1, width: 512, color: { dark: '#1c1b19', light: '#ffffff' } });
}

const MAX_TITLE = 40;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not draw the QR code'));
    img.src = src;
  });
}

/** A printable 1024x1280 PNG for posters: the Spark's name, the code, and "Scan to join". */
export async function qrPoster(title: string, url: string): Promise<Blob> {
  const img = await loadImage(await qrDataUrl(url));
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1280;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not draw the poster');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1c1b19';
  ctx.font = '600 56px system-ui, sans-serif';
  ctx.fillText(title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title, 512, 160);
  ctx.drawImage(img, 192, 240, 640, 640);
  ctx.font = '500 48px system-ui, sans-serif';
  ctx.fillText('Scan to join', 512, 1010);
  ctx.font = '400 32px ui-monospace, monospace';
  ctx.fillStyle = '#6b6862';
  ctx.fillText('Spark', 512, 1110);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not save the poster'))), 'image/png'),
  );
}
