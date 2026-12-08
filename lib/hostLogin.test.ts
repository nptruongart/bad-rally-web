import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// Hàm dùng chung với hook server (pocketbase/pb_hooks/host_utils.js) → test thẳng file đó
const require = createRequire(import.meta.url);
const u = require('../pocketbase/pb_hooks/host_utils.js') as {
  hostKey: (name: string) => string;
  checkName: (name: string) => string;
  checkPin: (pin: string) => string;
  afterFail: (fails: number, now: number) => { fails: number; lockUntil: number };
  hostActive: (disabled: boolean, expiresMs: number, now: number) => boolean;
  expiresMs: (day: string) => number;
  MAX_FAILS: number; LOCK_MS: number;
};

test('tài khoản dùng được: không bị khóa và chưa quá hạn (0 = không hạn)', () => {
  assert.equal(u.hostActive(false, 0, 1000), true);
  assert.equal(u.hostActive(true, 0, 1000), false);
  assert.equal(u.hostActive(false, 2000, 1000), true);
  assert.equal(u.hostActive(false, 1000, 1000), false);
  assert.equal(u.hostActive(false, 999, 1000), false);
  assert.equal(u.hostActive(true, 2000, 1000), false);
});

test('hạn dùng: rỗng = không hạn; YYYY-MM-DD = hết ngày đó theo giờ Việt Nam; sai định dạng = -1', () => {
  assert.equal(u.expiresMs(''), 0);
  assert.equal(u.expiresMs('2027-01-31'), Date.UTC(2027, 0, 31, 16, 59, 59));
  assert.equal(u.expiresMs('2027-02-30'), -1);
  assert.equal(u.expiresMs('31/01/2027'), -1);
  assert.equal(u.expiresMs('2027-1-5'), -1);
});

test('khóa tên: bỏ khoảng trắng thừa, không phân biệt hoa thường', () => {
  assert.equal(u.hostKey('  CLB  Phú   Thọ '), 'clb phú thọ');
  assert.equal(u.hostKey('Sân A'), u.hostKey('sân a'));
});

test('tên chủ sân: 3–30 ký tự, chỉ chữ (có dấu), số, khoảng trắng, . _ -', () => {
  assert.equal(u.checkName('San Phu Tho'), '');
  assert.equal(u.checkName('Sân Phú Thọ_2'), '');
  assert.notEqual(u.checkName('ab'), '');
  assert.notEqual(u.checkName('x'.repeat(31)), '');
  assert.notEqual(u.checkName('abc<script>'), '');
  assert.equal(u.checkName('Đường Ưu Ởi Ỹ'), '');
  assert.notEqual(u.checkName('ab×cd'), '');
});

test('PIN: đúng 6 chữ số, không nhận dãy quá dễ đoán', () => {
  assert.equal(u.checkPin('482913'), '');
  assert.notEqual(u.checkPin('12345'), '');
  assert.notEqual(u.checkPin('12345a'), '');
  assert.notEqual(u.checkPin('000000'), '');
  assert.notEqual(u.checkPin('123456'), '');
  assert.notEqual(u.checkPin('654321'), '');
});

test('sai PIN: đếm lần sai; tới lần thứ 5 thì khóa 15 phút và đếm lại từ 0', () => {
  assert.equal(u.MAX_FAILS, 5);
  assert.equal(u.LOCK_MS, 15 * 60_000);
  assert.deepEqual(u.afterFail(0, 1000), { fails: 1, lockUntil: 0 });
  assert.deepEqual(u.afterFail(3, 1000), { fails: 4, lockUntil: 0 });
  assert.deepEqual(u.afterFail(4, 1000), { fails: 0, lockUntil: 1000 + 15 * 60_000 });
});


