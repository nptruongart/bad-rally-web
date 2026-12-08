// Chuẩn bị PocketBase LOCAL: tài khoản quản trị test (lưu ở .local/admin.json) để đăng nhập trang quản lý
// http://localhost:3000/quan-ly và cấp tài khoản chủ sân thử.
// Dùng (sau khi .\scripts\local-pb.ps1 đang chạy): node scripts/seed-local.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const ADMIN_FILE = '.local/admin.json';
const rnd = (n) => randomBytes(n).toString('base64url').slice(0, n);

let admin;
if (existsSync(ADMIN_FILE)) admin = JSON.parse(readFileSync(ADMIN_FILE, 'utf8'));
else {
  admin = { email: 'test-admin@local.test', password: rnd(24) };
  writeFileSync(ADMIN_FILE, JSON.stringify(admin));
}
execFileSync('.local/pocketbase/pocketbase.exe', ['superuser', 'upsert', admin.email, admin.password, '--dir=.local/pb_data'], { stdio: 'ignore' });

// Tài khoản quản lý (collection managers) chỉ được tạo sẵn từ superuser có lúc migration chạy;
// pb_data mới tinh thì chưa có, nên tạo / cập nhật ở đây cho cùng email + mật khẩu.
const PB = process.env.PB_URL || 'http://127.0.0.1:8090';
const call = async (path, init = {}) => {
  const res = await fetch(PB + path, { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(body)}`);
  return body;
};
const su = await call('/api/collections/_superusers/auth-with-password', {
  method: 'POST', body: JSON.stringify({ identity: admin.email, password: admin.password }),
});
const auth = { Authorization: su.token };
const found = await call(`/api/collections/managers/records?filter=${encodeURIComponent(`email="${admin.email}"`)}`, { headers: auth });
const data = JSON.stringify({ email: admin.email, password: admin.password, passwordConfirm: admin.password, verified: true });
if (found.items.length) await call(`/api/collections/managers/records/${found.items[0].id}`, { method: 'PATCH', headers: auth, body: data });
else await call('/api/collections/managers/records', { method: 'POST', headers: auth, body: data });

console.log('Đã có tài khoản quản trị local (email + mật khẩu trong .local/admin.json).');
console.log('Mở http://localhost:3000/quan-ly để cấp tài khoản chủ sân thử.');
