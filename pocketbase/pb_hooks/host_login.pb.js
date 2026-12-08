/// <reference path="../pb_data/types.d.ts" />
// Tài khoản chủ sân do quản lý cấp ở trang /quan-ly (host_admin.pb.js). Ở đây: chủ sân đăng nhập và tự đổi PIN.

// Chủ sân tự đổi PIN: phải nhập đúng PIN đang dùng. Tên do quản lý đặt, chủ sân không tự đổi.
// Đổi xong: các máy khác đang đăng nhập bị thoát; máy vừa đổi nhận phiên mới.
routerAdd("POST", "/api/badrally/host-pin", (e) => {
  const u = require(`${__hooks}/host_utils.js`);
  if (!e.auth.getBool("is_host") || e.auth.getString("host_key") === "") throw new ForbiddenError("Chỉ tài khoản chủ sân mới đổi được PIN.");

  const body = e.requestInfo().body || {};
  const pin = String(body.pin || "");
  const errPin = u.checkPin(pin);
  if (errPin) throw new BadRequestError(errPin);
  const v = u.verifyPin(e.app, e.auth.id, body.current, Date.now(), "PIN đang dùng không đúng.");
  if (v.error) { if (v.status === 429) throw new TooManyRequestsError(v.error); throw new BadRequestError(v.error); }

  const rec = e.app.findRecordById("users", e.auth.id);
  u.setPin(rec, pin);
  rec.refreshTokenKey();
  e.app.save(rec);
  return $apis.recordAuthResponse(e, rec, "password");
}, $apis.requireAuth("users"));

// Đăng nhập chủ sân: đúng tên + PIN → trả phiên đăng nhập của tài khoản chủ sân đó.
// Sai 5 lần liên tiếp → khóa 15 phút (chống dò PIN). Báo lỗi chung, không nói tên có tồn tại hay không.
// Tài khoản bị quản lý khóa / quá hạn: chỉ báo sau khi đã nhập đúng PIN.
routerAdd("POST", "/api/badrally/host-login", (e) => {
  const u = require(`${__hooks}/host_utils.js`);
  const body = e.requestInfo().body || {};
  const key = u.hostKey(body.name);
  const pin = String(body.pin || "");
  const wrong = "Tên chủ sân hoặc mã PIN không đúng.";
  if (!key || !/^\d{6}$/.test(pin)) throw new BadRequestError(wrong);

  let found;
  try { found = e.app.findFirstRecordByFilter("users", "host_key = {:k}", { k: key }); } catch (_) { throw new BadRequestError(wrong); }

  const now = Date.now();
  const v = u.verifyPin(e.app, found.id, pin, now, wrong);
  if (v.error) { if (v.status === 429) throw new TooManyRequestsError(v.error); throw new BadRequestError(v.error); }

  const rec = e.app.findRecordById("users", found.id);
  const active = u.hostActive(rec.getBool("host_disabled"), rec.getInt("host_expires"), now);
  rec.set("is_host", active);
  if (active) rec.set("host_last_login", now);
  e.app.save(rec);
  if (rec.getBool("host_disabled")) throw new ForbiddenError("Tài khoản chủ sân này đang bị khóa. Liên hệ quản lý Bad Rally.");
  if (!active) throw new ForbiddenError("Tài khoản chủ sân này đã hết hạn dùng. Liên hệ quản lý Bad Rally để gia hạn.");
  return $apis.recordAuthResponse(e, rec, "password");
});
