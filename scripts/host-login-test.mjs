// Thử luồng đăng nhập chủ sân bằng tên + PIN trên PocketBase LOCAL (không đụng server thật).
// Dùng: node scripts/host-login-test.mjs <mã mời chủ sân local>
const B = process.env.PB_URL || "http://127.0.0.1:8090";
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(B)) { console.error("Chỉ chạy với PocketBase local"); process.exit(1); }
const code = process.argv[2];
const rnd = () => Math.random().toString(36).slice(2);
let failed = 0;
const check = (ok, msg) => { console.log(ok ? "PASS" : "FAIL", msg); if (!ok) failed++; };

async function api(path, { token, body, method } = {}) {
  const r = await fetch(B + path, {
    method: method || (body ? "POST" : "GET"),
    headers: { "content-type": "application/json", ...(token ? { Authorization: token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let j = null; try { j = await r.json(); } catch { /* rỗng */ }
  return { status: r.status, j };
}
async function anonDevice() {
  const email = `${rnd()}${rnd()}@anon.badrally.app`, password = rnd() + rnd() + rnd();
  await api("/api/collections/users/records", { body: { email, password, passwordConfirm: password } });
  const a = await api("/api/collections/users/auth-with-password", { body: { identity: email, password } });
  return { token: a.j.token, id: a.j.record.id };
}

const A = await anonDevice();
check((await api("/api/badrally/host-credentials", { token: A.token, body: { name: "Sân Thử", pin: "482913" } })).status === 403, "khách thường không đặt được tên + PIN");
check((await api("/api/badrally/redeem-host", { token: A.token, body: { code } })).status === 200, "máy A thành chủ sân bằng mã mời");

const name = "Sân Thử " + rnd().slice(0, 4);
check((await api("/api/badrally/host-credentials", { token: A.token, body: { name, pin: "123456" } })).status === 400, "PIN dễ đoán bị từ chối");
check((await api("/api/badrally/host-credentials", { token: A.token, body: { name: "a<b", pin: "482913" } })).status === 400, "tên có ký tự lạ bị từ chối");
const set = await api("/api/badrally/host-credentials", { token: A.token, body: { name, pin: "482913" } });
check(set.status === 200 && set.j.name === name, "chủ sân đặt tên có dấu + PIN");

const me = await api(`/api/collections/users/records/${A.id}`, { token: A.token });
check(me.j.host_name === name && !("host_pin_hash" in me.j) && !("host_pin_salt" in me.j) && !("host_key" in me.j), "API chỉ trả tên, không lộ PIN băm / muối");
check((await api(`/api/collections/users/records/${A.id}`, { token: A.token, method: "PATCH", body: { host_name: "Tên Khác" } })).status >= 400, "không tự đổi tên chủ sân qua API (phải qua lệnh đặt tên + PIN)");
// Trường ẩn: PocketBase bỏ qua khi người thường gửi lên → giá trị không đổi
await api(`/api/collections/users/records/${A.id}`, { token: A.token, method: "PATCH", body: { host_key: "ten-gia", host_pin_hash: "x", host_pin_salt: "y" } });
check((await api("/api/badrally/host-login", { body: { name: "ten-gia", pin: "482913" } })).status === 400, "tự ghi host_key qua API không có tác dụng");

const B1 = await anonDevice();
const other = await anonDevice();
await api("/api/badrally/redeem-host", { token: other.token, body: { code } });
check((await api("/api/badrally/host-credentials", { token: other.token, body: { name: name.toUpperCase(), pin: "777123" } })).status === 400, "tên trùng (khác hoa thường) bị từ chối");

const login = await api("/api/badrally/host-login", { body: { name: "  " + name.toLowerCase() + " ", pin: "482913" } });
check(login.status === 200 && login.j.record.id === A.id && login.j.record.is_host === true, "máy B đăng nhập bằng tên + PIN → đúng tài khoản chủ sân A");
check(!!login.j.token && login.j.token !== B1.token, "máy B nhận phiên đăng nhập mới");

for (let i = 1; i <= 4; i++) check((await api("/api/badrally/host-login", { body: { name, pin: "000001" } })).status === 400, `sai PIN lần ${i}`);
const fifth = await api("/api/badrally/host-login", { body: { name, pin: "000001" } });
check(fifth.status === 400 && /khóa/.test(fifth.j.message), "sai lần 5 → báo tạm khóa");
check((await api("/api/badrally/host-login", { body: { name, pin: "482913" } })).status === 429, "đang khóa thì PIN đúng cũng bị chặn");
await api(`/api/collections/users/records/${A.id}`, { token: A.token, method: "PATCH", body: { login_lock_until: 0, login_fails: 0 } });
check((await api("/api/badrally/host-login", { body: { name, pin: "482913" } })).status === 429, "tự gỡ khóa qua API không có tác dụng");
check((await api("/api/badrally/host-login", { body: { name: "khong-ton-tai-" + rnd(), pin: "482913" } })).status === 400, "tên không tồn tại → báo lỗi chung");

console.log(failed ? `\n${failed} FAIL` : "\nALL PASS");
process.exit(failed ? 1 : 0);
