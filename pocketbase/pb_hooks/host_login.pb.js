/// <reference path="../pb_data/types.d.ts" />

// Chủ sân đặt / đổi tên + PIN đăng nhập (chỉ tài khoản đã là chủ sân). PIN lưu dạng HMAC + muối.
routerAdd("POST", "/api/badrally/host-credentials", (e) => {
  const u = require(`${__hooks}/host_utils.js`);
  if (!e.auth.getBool("is_host")) throw new ForbiddenError("Chỉ chủ sân mới đặt được tên đăng nhập.");

  const body = e.requestInfo().body || {};
  const name = String(body.name || "").trim().replace(/\s+/g, " ");
  const pin = String(body.pin || "");
  const errName = u.checkName(name);
  if (errName) throw new BadRequestError(errName);
  const errPin = u.checkPin(pin);
  if (errPin) throw new BadRequestError(errPin);

  const key = u.hostKey(name);
  let taken = false;
  try { e.app.findFirstRecordByFilter("users", "host_key = {:k} && id != {:id}", { k: key, id: e.auth.id }); taken = true; } catch (_) { /* chưa ai dùng */ }
  if (taken) throw new BadRequestError("Tên này đã có chủ sân khác dùng, chọn tên khác.");

  const rec = e.app.findRecordById("users", e.auth.id);
  const salt = $security.randomString(32);
  rec.set("host_name", name);
  rec.set("host_key", key);
  rec.set("host_pin_salt", salt);
  rec.set("host_pin_hash", $security.hs256(pin, salt));
  rec.set("login_fails", 0);
  rec.set("login_lock_until", 0);
  e.app.save(rec);
  return e.json(200, { ok: true, name: name });
}, $apis.requireAuth("users"));

// Đăng nhập chủ sân trên máy khác: đúng tên + PIN → trả phiên đăng nhập của chính tài khoản chủ sân đó.
// Sai 5 lần liên tiếp → khóa 15 phút (chống dò PIN). Báo lỗi chung, không nói tên có tồn tại hay không.
routerAdd("POST", "/api/badrally/host-login", (e) => {
  const u = require(`${__hooks}/host_utils.js`);
  const body = e.requestInfo().body || {};
  const key = u.hostKey(body.name);
  const pin = String(body.pin || "");
  const wrong = "Tên chủ sân hoặc mã PIN không đúng.";
  if (!key || !/^\d{6}$/.test(pin)) throw new BadRequestError(wrong);

  let rec;
  try { rec = e.app.findFirstRecordByFilter("users", "host_key = {:k}", { k: key }); } catch (_) { throw new BadRequestError(wrong); }

  const now = Date.now();
  const lockUntil = rec.getInt("login_lock_until");
  if (lockUntil > now) throw new TooManyRequestsError("Nhập sai nhiều lần, thử lại sau " + Math.ceil((lockUntil - now) / 60000) + " phút.");

  const hash = rec.getString("host_pin_hash");
  const ok = rec.getBool("is_host") && hash !== "" && $security.equal($security.hs256(pin, rec.getString("host_pin_salt")), hash);
  if (!ok) {
    const s = u.afterFail(rec.getInt("login_fails"), now);
    rec.set("login_fails", s.fails);
    rec.set("login_lock_until", s.lockUntil);
    e.app.save(rec);
    throw new BadRequestError(s.lockUntil ? "Nhập sai " + u.MAX_FAILS + " lần, tạm khóa 15 phút." : wrong);
  }

  rec.set("login_fails", 0);
  rec.set("login_lock_until", 0);
  e.app.save(rec);
  return $apis.recordAuthResponse(e, rec, "password");
});
