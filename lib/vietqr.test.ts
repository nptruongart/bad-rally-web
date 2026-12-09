import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc16, vietQrPayload, plainNote, BANKS, validAccount } from './vietqr.ts';

// Tách chuỗi TLV (id 2 số + độ dài 2 số + giá trị) để kiểm tra từng trường
const tlv = (s: string) => {
  const out: Record<string, string> = {};
  for (let i = 0; i < s.length;) { const len = Number(s.slice(i + 2, i + 4)); out[s.slice(i, i + 2)] = s.slice(i + 4, i + 4 + len); i += 4 + len; }
  return out;
};

test('crc16 CCITT-FALSE: giá trị kiểm chuẩn', () => {
  assert.equal(crc16('123456789'), '29B1');
});

test('mã có số tiền: đúng ngân hàng, số tài khoản, số tiền, nội dung và mã kiểm', () => {
  const p = vietQrPayload({ bin: '970436', account: '0123456789', amount: 75000, note: 'BR Dean 0612' });
  const f = tlv(p);
  assert.equal(f['00'], '01');
  assert.equal(f['01'], '12');
  const acc = tlv(f['38']);
  assert.equal(acc['00'], 'A000000727');
  assert.deepEqual(tlv(acc['01']), { '00': '970436', '01': '0123456789' });
  assert.equal(acc['02'], 'QRIBFTTA');
  assert.equal(f['53'], '704');
  assert.equal(f['54'], '75000');
  assert.equal(f['58'], 'VN');
  assert.equal(tlv(f['62'])['08'], 'BR Dean 0612');
  assert.equal(p.slice(-8, -4), '6304');
  assert.equal(p.slice(-4), crc16(p.slice(0, -4)));
});

test('mã không có số tiền: mã tĩnh, không có trường số tiền và nội dung', () => {
  const f = tlv(vietQrPayload({ bin: '970422', account: '999' }));
  assert.equal(f['01'], '11');
  assert.equal('54' in f, false);
  assert.equal('62' in f, false);
});

// Chuỗi mẫu do chính dịch vụ VietQR (api.vietqr.io/v2/generate) sinh ra cho cùng dữ liệu thử
test('khớp từng ký tự với mã do VietQR sinh ra (mã tĩnh và mã có số tiền)', () => {
  assert.equal(vietQrPayload({ bin: '970436', account: '0000111122' }),
    '00020101021138540010A00000072701240006970436011000001111220208QRIBFTTA53037045802VN63048E48');
  assert.equal(vietQrPayload({ bin: '970436', account: '0000111122', amount: 75000, note: 'Buoi cau long 09122026 Cuong' }),
    '00020101021238540010A00000072701240006970436011000001111220208QRIBFTTA53037045405750005802VN62320828Buoi cau long 09122026 Cuong63045898');
});

test('plainNote: bỏ dấu tiếng Việt và ký tự lạ, cắt 50 ký tự', () => {
  assert.equal(plainNote('Cầu lông – Đức Nguyễn (06/12)'), 'Cau long Duc Nguyen 06 12');
  assert.equal(plainNote('a'.repeat(80)).length, 50);
});

test('validAccount: chỉ nhận 4–19 chữ và số', () => {
  assert.equal(validAccount('0123456789'), true);
  assert.equal(validAccount('NGUYENVANA'), true);
  assert.equal(validAccount('12 34'), false);
  assert.equal(validAccount('123'), false);
});

test('danh sách ngân hàng: mã BIN 6 số, không trùng', () => {
  assert.equal(BANKS.every(b => /^\d{6}$/.test(b.bin) && b.name.length > 0), true);
  assert.equal(new Set(BANKS.map(b => b.bin)).size, BANKS.length);
  assert.equal(BANKS.find(b => b.name === 'Vietcombank')?.bin, '970436');
});
