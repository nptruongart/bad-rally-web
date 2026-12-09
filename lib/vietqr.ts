// Mã QR chuyển khoản VietQR (chuẩn EMVCo của NAPAS), tạo ngay trên máy: số tài khoản không gửi cho dịch vụ nào.

// Mã BIN lấy từ danh sách ngân hàng công khai của VietQR (api.vietqr.io/v2/banks), các ngân hàng nhận chuyển khoản qua QR
export const BANKS: { bin: string; name: string }[] = [
  { bin: '970436', name: 'Vietcombank' }, { bin: '970415', name: 'VietinBank' }, { bin: '970418', name: 'BIDV' },
  { bin: '970405', name: 'Agribank' }, { bin: '970422', name: 'MBBank' }, { bin: '970407', name: 'Techcombank' },
  { bin: '970416', name: 'ACB' }, { bin: '970432', name: 'VPBank' }, { bin: '970423', name: 'TPBank' },
  { bin: '970403', name: 'Sacombank' }, { bin: '970437', name: 'HDBank' }, { bin: '970441', name: 'VIB' },
  { bin: '970443', name: 'SHB' }, { bin: '970448', name: 'OCB' }, { bin: '970426', name: 'MSB' },
  { bin: '970431', name: 'Eximbank' }, { bin: '970440', name: 'SeABank' }, { bin: '970449', name: 'LPBank' },
  { bin: '970429', name: 'SCB' }, { bin: '970454', name: 'VietCapitalBank (BVBank)' }, { bin: '970428', name: 'NamABank' },
  { bin: '970409', name: 'BacABank' }, { bin: '970425', name: 'ABBANK' }, { bin: '970412', name: 'PVcomBank' },
  { bin: '970419', name: 'NCB' }, { bin: '970452', name: 'KienLongBank' }, { bin: '970430', name: 'PGBank' },
  { bin: '970433', name: 'VietBank' }, { bin: '970427', name: 'VietABank' }, { bin: '970438', name: 'BaoVietBank' },
  { bin: '970400', name: 'SaigonBank' }, { bin: '970424', name: 'ShinhanBank' }, { bin: '970457', name: 'Woori' },
  { bin: '970434', name: 'IndovinaBank' }, { bin: '422589', name: 'CIMB' }, { bin: '546034', name: 'CAKE' },
  { bin: '546035', name: 'Ubank' }, { bin: '963388', name: 'Timo' },
];

export const validAccount = (s: string) => /^[A-Za-z0-9]{4,19}$/.test(s);

// CRC-16/CCITT-FALSE (đa thức 0x1021, khởi tạo 0xFFFF), 4 chữ số hex in hoa
export function crc16(s: string): string {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

// Nội dung chuyển khoản: bỏ dấu, chỉ giữ chữ, số và khoảng trắng (một số app ngân hàng từ chối ký tự khác); tối đa 50 ký tự
export function plainNote(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50).trim();
}

const f = (id: string, v: string) => id + String(v.length).padStart(2, '0') + v;

// amount > 0 → mã có sẵn số tiền + nội dung; không có amount → mã tĩnh (người chuyển tự nhập số tiền)
export function vietQrPayload(o: { bin: string; account: string; amount?: number; note?: string }): string {
  const amount = o.amount && o.amount > 0 ? Math.round(o.amount) : 0;
  const note = amount ? plainNote(o.note || '') : '';
  const body = f('00', '01') + f('01', amount ? '12' : '11')
    + f('38', f('00', 'A000000727') + f('01', f('00', o.bin) + f('01', o.account)) + f('02', 'QRIBFTTA'))
    + f('53', '704') + (amount ? f('54', String(amount)) : '') + f('58', 'VN')
    + (note ? f('62', f('08', note)) : '') + '6304';
  return body + crc16(body);
}
