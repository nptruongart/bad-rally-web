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

console.log('Đã có tài khoản quản trị local (email + mật khẩu trong .local/admin.json).');
console.log('Mở http://localhost:3000/quan-ly để cấp tài khoản chủ sân thử.');
