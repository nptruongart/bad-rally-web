// Thử luật của collection fees (trang /tinh-phi) trên PocketBase LOCAL.
// Dùng: .\scripts\local-pb.ps1 đang chạy + đã chạy node scripts/seed-local.mjs → node scripts/fee-rules-test.mjs
// Tạo 2 tài khoản chủ sân thử (tên test-fee-...), xong thì xóa bảng phí thử và khóa 2 tài khoản đó.
import { readFileSync, writeFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';

const PB = process.env.PB_URL || 'http://127.0.0.1:8090';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(PB)) { console.error('Chỉ chạy trên PocketBase local (PB_URL phải là 127.0.0.1 / localhost).'); process.exit(1); }
const KEEP = process.argv.includes('--keep'); // giữ lại tài khoản A (ghi vào .local/test-fee-host.json) để thử trên trình duyệt
const admin = JSON.parse(readFileSync('.local/admin.json', 'utf8'));
let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name); } };
const call = async (path, { method = 'GET', token, body } = {}) => {
  const res = await fetch(PB + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const pin = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

const mgr = (await call('/api/collections/managers/auth-with-password', { method: 'POST', body: { identity: admin.email, password: admin.password } })).body.token;
if (!mgr) { console.error('Không đăng nhập được tài khoản quản lý local (chạy node scripts/seed-local.mjs trước).'); process.exit(1); }

const mkHost = async (tag) => {
  const name = `test-fee-${tag}-${Date.now().toString(36)}`, p = pin();
  const made = await call('/api/badrally/admin/hosts', { method: 'POST', token: mgr, body: { name, pin: p, expires: '', note: 'fee-rules-test' } });
  const login = await call('/api/badrally/host-login', { method: 'POST', body: { name, pin: p } });
  return { name, pin: p, id: login.body.record?.id, token: login.body.token, made: made.status };
};
const A = await mkHost('a'), B = await mkHost('b');
ok(!!A.token && !!B.token, 'tạo và đăng nhập 2 tài khoản chủ sân thử');

// người chơi ẩn danh (không phải chủ sân)
const email = `test-${Date.now().toString(36)}@anon.badrally.app`, pw = 'p' + pin() + pin() + pin();
await call('/api/collections/users/records', { method: 'POST', body: { email, password: pw, passwordConfirm: pw } });
const anon = (await call('/api/collections/users/auth-with-password', { method: 'POST', body: { identity: email, password: pw } })).body;

const data = { members: [{ id: 0, name: 'An', attend: true, hours: 2, water: false }], expenses: [{ title: 'Phí sân', payer: 0, amount: 100000, method: 'hours', picked: [] }], collector: 0, paid: [] };
const base = '/api/collections/fees/records';

ok((await call(base, { method: 'POST', body: { host: A.id, day: '2026-12-09', data } })).status >= 400, 'chưa đăng nhập không tạo được');
ok((await call(base, { method: 'POST', token: anon.token, body: { host: anon.record.id, day: '2026-12-09', data } })).status >= 400, 'người chơi (không phải chủ sân) không tạo được');
ok((await call(base, { method: 'POST', token: A.token, body: { host: B.id, day: '2026-12-09', data } })).status >= 400, 'chủ sân A không tạo hộ được cho B');
ok((await call(base, { method: 'POST', token: A.token, body: { host: A.id, day: '09/12/2026', data } })).status >= 400, 'ngày sai định dạng bị từ chối');
const made = await call(base, { method: 'POST', token: A.token, body: { host: A.id, title: 'Nhóm thử', day: '2026-12-09', data } });
ok(made.status === 200 && made.body.data?.members?.[0]?.name === 'An', 'chủ sân A tạo được bảng phí');
const id = made.body.id;

ok((await call(base, { token: A.token })).body.items?.length === 1, 'A thấy đúng 1 bảng của mình');
ok((await call(base, { token: B.token })).body.items?.length === 0, 'B không thấy bảng của A');
ok((await call(`${base}/${id}`, { token: B.token })).status === 404, 'B không mở được bảng của A');
ok((await call(`${base}/${id}`, { token: anon.token })).status === 404, 'người chơi không mở được bảng của A');
ok((await call(`${base}/${id}`, { method: 'PATCH', token: B.token, body: { title: 'hack' } })).status === 404, 'B không sửa được bảng của A');
ok((await call(`${base}/${id}`, { method: 'DELETE', token: B.token })).status === 404, 'B không xóa được bảng của A');
ok((await call(`${base}/${id}`, { method: 'PATCH', token: A.token, body: { host: B.id } })).status >= 400, 'A không chuyển bảng sang B được');
const upd = await call(`${base}/${id}`, { method: 'PATCH', token: A.token, body: { data: { ...data, paid: [0] }, title: 'Đổi tên', day: '2026-12-10' } });
ok(upd.status === 200 && upd.body.data.paid[0] === 0 && upd.body.title === 'Đổi tên' && upd.body.day === '2026-12-10', 'A sửa được bảng của mình');
ok((await call(`${base}/${id}`, { method: 'PATCH', token: A.token, body: { data: { big: 'x'.repeat(120000) } } })).status >= 400, 'dữ liệu quá lớn bị từ chối');

// khóa A: không sửa, không tạo; phiên cũ bị thoát
await call(`/api/badrally/admin/hosts/${A.id}`, { method: 'POST', token: mgr, body: { disabled: true } });
ok((await call(`${base}/${id}`, { method: 'PATCH', token: A.token, body: { title: 'sau khi khóa' } })).status >= 400, 'tài khoản bị khóa không sửa được bằng phiên cũ');
await call(`/api/badrally/admin/hosts/${A.id}`, { method: 'POST', token: mgr, body: { disabled: false } });
const A2 = (await call('/api/badrally/host-login', { method: 'POST', body: { name: A.name, pin: A.pin } })).body.token;
ok((await call(`${base}/${id}`, { token: A2 })).body.title === 'Đổi tên', 'mở khóa, đăng nhập lại vẫn còn bảng phí');

// hết hạn: vẫn xem và xóa được, không sửa / tạo
await call(`/api/badrally/admin/hosts/${A.id}`, { method: 'POST', token: mgr, body: { expires: '2020-01-01' } });
ok((await call(`${base}/${id}`, { token: A2 })).status === 200, 'tài khoản hết hạn vẫn xem được bảng cũ');
ok((await call(`${base}/${id}`, { method: 'PATCH', token: A2, body: { title: 'x' } })).status >= 400, 'tài khoản hết hạn không sửa được');
ok((await call(base, { method: 'POST', token: A2, body: { host: A.id, day: '2026-12-11', data } })).status >= 400, 'tài khoản hết hạn không tạo được');
ok((await call(`${base}/${id}`, { method: 'DELETE', token: A2 })).status === 204, 'tài khoản hết hạn vẫn xóa được bảng của mình');

// dọn
await call(`/api/badrally/admin/hosts/${A.id}`, { method: 'POST', token: mgr, body: { expires: '' } });
await call(`/api/badrally/admin/hosts/${B.id}`, { method: 'POST', token: mgr, body: { disabled: true } });
if (KEEP) { writeFileSync('.local/test-fee-host.json', JSON.stringify({ name: A.name, pin: A.pin })); console.log('Giữ tài khoản A để thử trên trình duyệt: .local/test-fee-host.json'); }
else await call(`/api/badrally/admin/hosts/${A.id}`, { method: 'POST', token: mgr, body: { disabled: true } });

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
