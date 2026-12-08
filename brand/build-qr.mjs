// Xuất thẻ mã QR để in/gửi. Chạy: node brand/build-qr.mjs
//  - public/qr-app.png: QR người chơi (khung vàng), mở trang chủ app.
//  - private/qr-quan-ly.png: QR quản lý (khung xanh dương), mở trang /quan-ly. Thư mục private/ không đưa lên git.
//  (Thẻ QR chủ sân khung đỏ đã ngừng dùng từ 08/12/2026: chủ sân đăng nhập bằng tên + PIN.)
import sharp from 'sharp';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { art, NAVY } from './_parts.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://146-235-22-130.sslip.io';
const FONT = "Inter, 'Segoe UI', Roboto, Arial, sans-serif";
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

function card({ url, frame, title, sub, note }) {
  const qr = QRCode.create(url, { errorCorrectionLevel: 'H' });
  const n = qr.modules.size, d = qr.modules.data;
  const W = 840, H = note ? 1090 : 1040, Q = 640, cell = Q / n, x0 = (W - Q) / 2, y0 = 190;
  let dots = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (d[r * n + c])
    dots += `M${(x0 + c * cell).toFixed(2)} ${(y0 + r * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`;
  const L = 132, lx = x0 + (Q - L) / 2, ly = y0 + (Q - L) / 2; // logo giữa mã, ~4% diện tích (mức sửa lỗi H chịu được 30%)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="${frame}"/>
<rect x="22" y="22" width="${W - 44}" height="${H - 44}" rx="28" fill="#ffffff"/>
<g transform="translate(${W / 2 - 215} 62)"><g transform="scale(0.72)"><rect width="120" height="120" rx="26" fill="${NAVY}"/>${art}</g>
<text x="106" y="64" font-family="${FONT}" font-weight="900" font-size="60" fill="${NAVY}">BAD <tspan fill="#4d7c0f">RALLY</tspan></text></g>
<rect x="${x0 - 22}" y="${y0 - 22}" width="${Q + 44}" height="${Q + 44}" rx="22" fill="#ffffff" stroke="${NAVY}" stroke-width="6"/>
<path d="${dots}" fill="${NAVY}"/>
<rect x="${lx - 12}" y="${ly - 12}" width="${L + 24}" height="${L + 24}" rx="30" fill="#ffffff"/>
<g transform="translate(${lx} ${ly}) scale(${L / 120})"><rect width="120" height="120" rx="26" fill="${NAVY}"/>${art}</g>
<text x="${W / 2}" y="${y0 + Q + 92}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="44" fill="${NAVY}">${esc(title)}</text>
<text x="${W / 2}" y="${y0 + Q + 146}" text-anchor="middle" font-family="${FONT}" font-weight="600" font-size="28" fill="#475569">${esc(sub)}</text>
${note ? `<text x="${W / 2}" y="${y0 + Q + 196}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="24" fill="${frame}">${esc(note)}</text>` : ''}
</svg>`;
}

async function decode(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data || '';
}
async function write(svg, out, expect) {
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(out);
  if ((await decode(out)) !== expect) throw new Error(`Mã QR vừa xuất không đọc lại đúng: ${out}`);
}

await write(card({ url: APP_URL, frame: '#facc15', title: 'Quét để vào app xếp trận', sub: APP_URL.replace(/^https?:\/\//, '') }),
  join(root, 'public', 'qr-app.png'), APP_URL);
console.log('public/qr-app.png: xong, đã quét thử lại đúng');

// QR quản lý (khung xanh dương): mở trang /quan-ly. Link không bí mật (vào được vẫn phải có mật khẩu quản trị),
// nhưng thẻ chỉ dành cho người quản lý nên để trong private/.
const adminUrl = APP_URL + '/quan-ly';
mkdirSync(join(root, 'private'), { recursive: true });
await write(card({ url: adminUrl, frame: '#2563eb', title: 'Mã QR QUẢN LÝ', sub: 'Cấp, khóa, gia hạn tài khoản chủ sân', note: 'Chỉ dành cho người quản lý' }),
  join(root, 'private', 'qr-quan-ly.png'), adminUrl);
console.log('private/qr-quan-ly.png: xong, đã quét thử lại đúng');
