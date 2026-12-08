// Thử tài khoản chủ sân do quản lý cấp (tên + PIN) trên PocketBase LOCAL (không đụng server thật).
// Dùng (sau khi .\scripts\local-pb.ps1 và node scripts/seed-local.mjs): node scripts/host-login-test.mjs
import { readFileSync } from "node:fs";

const B = process.env.PB_URL || "http://127.0.0.1:8090";
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(B)) { console.error("Chỉ chạy với PocketBase local"); process.exit(1); }
const admin = JSON.parse(readFileSync(".local/admin.json", "utf8"));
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
  return { token: a.j.token, id: a.j.record.id, email, password };
}
const createRoom = async (token, hostId) => {
  const pin = String(Math.floor(100000 + Math.random() * 900000));
  const r = await api("/api/collections/rooms/records", { token, body: { id: `room${pin}00000`, pin, host: hostId } });
  return { ...r, roomId: `room${pin}00000` };
};
const H = "/api/badrally/admin/hosts";

const su = (await api("/api/collections/_superusers/auth-with-password", { body: { identity: admin.email, password: admin.password } })).j.token;
const guest = await anonDevice();

// ---- Tài khoản quản lý (trang /quan-ly dùng tài khoản này, không dùng quản trị PocketBase) ----
const mg = await api("/api/collections/managers/auth-with-password", { body: { identity: admin.email, password: admin.password } });
check(mg.status === 200 && !!mg.j.token, "quản lý đăng nhập bằng tài khoản quản lý (cùng email + mật khẩu quản trị lúc khởi tạo)");
check((await api("/api/collections/managers/auth-with-password", { body: { identity: admin.email, password: "sai-mat-khau-0000" } })).status === 400, "sai mật khẩu quản lý bị từ chối");
check((await api("/api/badrally/admin/hosts", { token: mg.j.token })).status === 200, "tài khoản quản lý xem được danh sách chủ sân");
check((await api("/api/collections/users/records", { token: mg.j.token })).j?.items?.length === 0 || (await api("/api/collections/users/records", { token: mg.j.token })).status >= 400, "tài khoản quản lý không đọc được bảng người dùng");
check((await api("/api/collections", { token: mg.j.token })).status >= 400, "tài khoản quản lý không có quyền quản trị máy chủ");
check((await api("/api/collections/managers/records", { token: guest.token, body: { email: "x" + rnd() + "@lau.test", password: "matkhau-lau-123", passwordConfirm: "matkhau-lau-123" } })).status >= 400, "không ai tự tạo được tài khoản quản lý");
check((await api("/api/collections/sessions/records", { token: mg.j.token })).j?.items?.length === 0, "tài khoản quản lý không đọc được lịch sử buổi chơi của chủ sân");

// ---- Chỉ quản lý mới vào được phần quản lý ----
check((await api(H)).status === 401, "chưa đăng nhập không xem được danh sách tài khoản");
check((await api(H, { token: guest.token })).status === 403, "người chơi thường không xem được danh sách tài khoản");
check((await api(H, { token: guest.token, body: { name: "Sân Lậu " + rnd().slice(0, 4), pin: "482913" } })).status === 403, "người chơi thường không tự tạo được tài khoản chủ sân");

// ---- Mã mời kiểu cũ đã ngừng dùng ----
const old = await api("/api/badrally/redeem-host", { token: guest.token, body: { code: "x".repeat(24) } });
check(old.status === 400 && /ngừng|không còn/.test(old.j.message), "mã mời chủ sân kiểu cũ bị từ chối");
check((await api("/api/badrally/host-credentials", { token: guest.token, body: { name: "Sân Tự Đặt", pin: "482913" } })).status === 400, "app bản cũ tự đặt tên + PIN bị từ chối (có câu báo)");
check((await api(`${H}/${guest.id}`, { token: su, body: { note: "nhầm" } })).status === 400, "quản lý không vô tình biến người chơi thường thành chủ sân");
check((await createRoom(guest.token, guest.id)).status >= 400, "người chơi thường không tạo được phòng");

// ---- Quản lý tạo tài khoản ----
const name = "Sân Thử " + rnd().slice(0, 4);
check((await api(H, { token: su, body: { name, pin: "123456" } })).status === 400, "PIN dễ đoán bị từ chối");
check((await api(H, { token: su, body: { name: "a<b", pin: "482913" } })).status === 400, "tên có ký tự lạ bị từ chối");
check((await api(H, { token: su, body: { name, pin: "482913", expires: "31/12/2027" } })).status === 400, "hạn dùng sai định dạng bị từ chối");
const made = await api(H, { token: mg.j.token, body: { name, pin: "482913", note: "ghi chú thử" } });
check(made.status === 200 && made.j.name === name && made.j.active === true && made.j.hasPin === true, "quản lý tạo tài khoản chủ sân (tên có dấu + PIN)");
const id = made.j.id;
check(!("host_pin_hash" in made.j) && !("pin" in made.j), "kết quả tạo không trả lại PIN");
check((await api(H, { token: su, body: { name: name.toUpperCase(), pin: "777123" } })).status === 400, "tên trùng (khác hoa thường) bị từ chối");
const list = await api(H, { token: su });
check(list.status === 200 && list.j.items.some((h) => h.id === id && h.note === "ghi chú thử"), "danh sách có tài khoản vừa tạo, kèm ghi chú");

// ---- Chủ sân đăng nhập và dùng ----
const login = await api("/api/badrally/host-login", { body: { name: "  " + name.toLowerCase() + " ", pin: "482913" } });
check(login.status === 200 && login.j.record.id === id && login.j.record.is_host === true, "chủ sân đăng nhập bằng tên + PIN được cấp");
const tok = login.j.token;
check(!("host_pin_hash" in login.j.record) && !("host_pin_salt" in login.j.record) && !("host_key" in login.j.record) && !("host_note" in login.j.record), "phiên đăng nhập không lộ PIN băm / muối / ghi chú");
check((await createRoom(tok, id)).status === 200, "chủ sân có tài khoản tạo được phòng");
check((await api(`/api/collections/users/records/${id}`, { token: tok, method: "PATCH", body: { host_name: "Tên Khác" } })).status >= 400, "chủ sân không tự đổi tên qua API");
check((await api(`/api/collections/users/records/${id}`, { token: tok, method: "PATCH", body: { host_disabled: false } })).status >= 400, "chủ sân không tự sửa trạng thái khóa qua API");
check((await api(`/api/collections/users/records/${id}`, { token: tok, method: "PATCH", body: { host_expires: 0 } })).status >= 400, "chủ sân không tự sửa hạn dùng qua API");
check((await api(H, { token: tok })).status === 403, "chủ sân không vào được phần quản lý");

// ---- Chủ sân tự đổi PIN (phải biết PIN cũ) ----
check((await api("/api/badrally/host-pin", { token: guest.token, body: { current: "482913", pin: "905172" } })).status === 403, "người chơi thường không đổi được PIN");
check((await api("/api/badrally/host-pin", { token: tok, body: { current: "000001", pin: "905172" } })).status === 400, "đổi PIN sai PIN cũ bị từ chối");
check((await api("/api/badrally/host-pin", { token: tok, body: { current: "482913", pin: "111111" } })).status === 400, "đổi sang PIN dễ đoán bị từ chối");
const other = (await api("/api/badrally/host-login", { body: { name, pin: "482913" } })).j.token; // máy thứ hai đang đăng nhập
const changed = await api("/api/badrally/host-pin", { token: tok, body: { current: "482913", pin: "905172" } });
check(changed.status === 200 && !!changed.j.token && changed.j.record.id === id, "chủ sân đổi PIN khi nhập đúng PIN cũ, máy đang dùng nhận phiên mới");
check((await api("/api/collections/users/auth-refresh", { token: other, method: "POST" })).status === 401, "đổi PIN xong thì máy khác đang đăng nhập bị thoát");
check((await api("/api/collections/users/auth-refresh", { token: changed.j.token, method: "POST" })).status === 200, "máy vừa đổi PIN vẫn dùng tiếp được");
const tok2 = changed.j.token;
check((await api("/api/badrally/host-login", { body: { name, pin: "482913" } })).status === 400, "PIN cũ không còn đăng nhập được");
check((await api("/api/badrally/host-login", { body: { name, pin: "905172" } })).status === 200, "PIN mới đăng nhập được");

// ---- Khóa / mở ----
const lock = await api(`${H}/${id}`, { token: su, body: { disabled: true } });
check(lock.status === 200 && lock.j.disabled === true && lock.j.active === false, "quản lý khóa tài khoản");
const lockedLogin = await api("/api/badrally/host-login", { body: { name, pin: "905172" } });
check(lockedLogin.status === 403 && /khóa/.test(lockedLogin.j.message), "tài khoản bị khóa không đăng nhập được");
check((await api("/api/collections/users/auth-refresh", { token: tok2, method: "POST" })).status === 401, "khóa xong thì phiên đang đăng nhập bị thoát");
check((await createRoom(tok2, id)).status >= 400, "tài khoản bị khóa không tạo được phòng");
const unlock = await api(`${H}/${id}`, { token: su, body: { disabled: false } });
check(unlock.status === 200 && unlock.j.active === true, "quản lý mở khóa");
const again = await api("/api/badrally/host-login", { body: { name, pin: "905172" } });
check(again.status === 200 && again.j.record.is_host === true, "mở khóa xong đăng nhập lại được");

// ---- Hạn dùng ----
const open = await createRoom(again.j.token, id); // phòng đang mở trước khi hết hạn
const expired = await api(`${H}/${id}`, { token: su, body: { expires: "2020-01-01" } });
check(expired.status === 200 && expired.j.active === false, "đặt hạn dùng đã qua → tài khoản ngừng dùng được");
const expLogin = await api("/api/badrally/host-login", { body: { name, pin: "905172" } });
check(expLogin.status === 403 && /hết hạn/.test(expLogin.j.message), "tài khoản hết hạn không đăng nhập được");
check((await createRoom(again.j.token, id)).status >= 400, "tài khoản hết hạn không tạo được phòng");
check((await api(`/api/collections/rooms/records/${open.roomId}`, { token: again.j.token, method: "PATCH", body: { settings: { x: 1 } } })).status >= 400, "tài khoản hết hạn không điều khiển tiếp được phòng đang mở");
check((await api("/api/collections/players/records", { token: again.j.token, body: { room: open.roomId, name: "Người Thử", status: "waiting" } })).status >= 400, "tài khoản hết hạn không thêm được người chơi vào phòng đang mở");
check((await api("/api/collections/sessions/records", { token: again.j.token, body: { host: id, pin: "123456", ended_at: Date.now(), data: {} } })).status === 200, "tài khoản hết hạn vẫn lưu được lịch sử buổi đang dở");
check((await api("/api/collections/sessions/records", { token: guest.token, body: { host: guest.id, pin: "123456", ended_at: Date.now(), data: {} } })).status >= 400, "người chơi thường không lưu được lịch sử");
check((await api(`/api/collections/rooms/records/${open.roomId}`, { token: again.j.token, method: "DELETE" })).status === 204, "tài khoản hết hạn vẫn đóng được phòng của mình");
const onlyExpiry = await anonDevice();
await api(`/api/collections/users/records/${onlyExpiry.id}`, { token: su, method: "PATCH", body: { is_host: true } }); // giả lập máy được cấp quyền kiểu cũ
await api(`${H}/${onlyExpiry.id}`, { token: su, body: { expires: "2020-01-01" } });
check((await api(H, { token: su })).j.items.some((h) => h.id === onlyExpiry.id), "máy kiểu cũ đã hết hạn vẫn còn trong danh sách để gia hạn");
const future = await api(`${H}/${id}`, { token: su, body: { expires: "2099-12-31" } });
check(future.status === 200 && future.j.active === true && future.j.expires === Date.UTC(2099, 11, 31, 16, 59, 59), "gia hạn → dùng lại được");
check((await api(`${H}/${id}`, { token: su, body: { expires: "" } })).j.expires === 0, "bỏ hạn dùng");

// ---- Quản lý cấp lại PIN ----
const before = (await api("/api/badrally/host-login", { body: { name, pin: "905172" } })).j.token;
check((await api(`${H}/${id}`, { token: su, body: { pin: "640285" } })).status === 200, "quản lý cấp lại PIN");
check((await api("/api/collections/users/auth-refresh", { token: before, method: "POST" })).status === 401, "cấp lại PIN xong thì các máy đang đăng nhập bị thoát");
check((await api("/api/badrally/host-login", { body: { name, pin: "640285" } })).status === 200, "đăng nhập bằng PIN được cấp lại");
const name2 = "Sân Đổi " + rnd().slice(0, 4);
check((await api(`${H}/${id}`, { token: su, body: { name: name2 } })).j.name === name2, "quản lý đổi tên tài khoản");
check((await api("/api/badrally/host-login", { body: { name: name2, pin: "640285" } })).status === 200, "đăng nhập bằng tên mới");
check((await api(`${H}/khongtontai00000`, { token: su, body: { disabled: true } })).status === 404, "sửa tài khoản không tồn tại → 404");

// ---- Máy được cấp quyền kiểu cũ (mã QR): cấp tên + PIN xong thì máy cũ phải đăng nhập lại bằng tên + PIN ----
const legacy = await anonDevice();
await api(`/api/collections/users/records/${legacy.id}`, { token: su, method: "PATCH", body: { is_host: true } });
const lname = "Sân Cũ " + rnd().slice(0, 4);
check((await api(`${H}/${legacy.id}`, { token: su, body: { name: lname, pin: "573920" } })).status === 200, "quản lý cấp tên + PIN cho máy kiểu cũ");
check((await api("/api/collections/users/auth-refresh", { token: legacy.token, method: "POST" })).status === 401, "máy kiểu cũ bị thoát sau khi được cấp tên + PIN");
check((await api("/api/collections/users/auth-with-password", { body: { identity: legacy.email, password: legacy.password } })).status === 400, "máy kiểu cũ không tự đăng nhập lại được bằng mật khẩu lưu trong máy");
const llogin = await api("/api/badrally/host-login", { body: { name: lname, pin: "573920" } });
check(llogin.status === 200 && llogin.j.record.id === legacy.id, "máy kiểu cũ đăng nhập bằng tên + PIN → vẫn đúng tài khoản cũ (giữ lịch sử)");
await api(`${H}/${legacy.id}`, { token: su, body: { disabled: true, note: "tài khoản thử tự động, đã khóa" } });
await api(`${H}/${onlyExpiry.id}`, { token: su, body: { disabled: true, note: "tài khoản thử tự động, đã khóa" } });

// ---- Chống dò PIN (giữ nguyên như trước) ----
for (let i = 1; i <= 4; i++) check((await api("/api/badrally/host-login", { body: { name: name2, pin: "000001" } })).status === 400, `sai PIN lần ${i}`);
const fifth = await api("/api/badrally/host-login", { body: { name: name2, pin: "000001" } });
check(fifth.status === 400 && /khóa/.test(fifth.j.message), "sai lần 5 → báo tạm khóa");
check((await api("/api/badrally/host-login", { body: { name: name2, pin: "640285" } })).status === 429, "đang tạm khóa thì PIN đúng cũng bị chặn");
check((await api(`${H}/${id}`, { token: su, body: { pin: "640285" } })).status === 200 && (await api("/api/badrally/host-login", { body: { name: name2, pin: "640285" } })).status === 200, "quản lý cấp lại PIN thì gỡ tạm khóa");
check((await api("/api/badrally/host-login", { body: { name: "khong-ton-tai-" + rnd(), pin: "482913" } })).status === 400, "tên không tồn tại → báo lỗi chung");

// Dọn: khóa tài khoản thử để không còn dùng được
await api(`${H}/${id}`, { token: su, body: { disabled: true, note: "tài khoản thử tự động, đã khóa" } });

console.log(failed ? `\n${failed} FAIL` : "\nALL PASS");
process.exit(failed ? 1 : 0);
