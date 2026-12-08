/// <reference path="../pb_data/types.d.ts" />
// Quản lý tài khoản chủ sân (trang /quan-ly). Chỉ tài khoản quản lý (collection managers) hoặc quản trị viên
// PocketBase gọi được. Trang /quan-ly đăng nhập bằng tài khoản quản lý vì Caddy chặn đăng nhập quản trị từ internet.
// Tài khoản chủ sân = 1 bản ghi users có tên + PIN; is_host = đang dùng được (không khóa, chưa quá hạn).

// Danh sách: mọi tài khoản chủ sân (kể cả máy được cấp quyền kiểu cũ chưa có tên, và tài khoản đang khóa)
routerAdd("GET", "/api/badrally/admin/hosts", (e) => {
  const u = require(`${__hooks}/host_utils.js`);
  const recs = e.app.findRecordsByFilter("users", "is_host = true || host_key != '' || host_disabled = true || host_expires > 0", "-created", 0, 0);
  return e.json(200, { items: recs.map((r) => u.hostRow(r)), now: Date.now() });
}, $apis.requireAuth("managers", "_superusers"));

// Tạo tài khoản chủ sân mới: tên + PIN (bắt buộc), hạn dùng và ghi chú (tùy chọn)
routerAdd("POST", "/api/badrally/admin/hosts", (e) => {
  const u = require(`${__hooks}/host_utils.js`);
  const body = e.requestInfo().body || {};
  const rec = new Record(e.app.findCollectionByNameOrId("users"));
  rec.set("email", $security.randomStringWithAlphabet(24, "abcdefghijklmnopqrstuvwxyz0123456789") + "@host.badrally.app");
  rec.setRandomPassword();
  u.applyHostChanges(e.app, rec, { name: body.name, pin: body.pin, expires: body.expires === undefined ? "" : body.expires, note: body.note, disabled: false }, true);
  e.app.save(rec);
  return e.json(200, u.hostRow(rec));
}, $apis.requireAuth("managers", "_superusers"));

// Sửa tài khoản: chỉ gửi trường cần đổi — name, pin (cấp lại), disabled (khóa / mở), expires ("YYYY-MM-DD" hoặc ""), note
routerAdd("POST", "/api/badrally/admin/hosts/{id}", (e) => {
  const u = require(`${__hooks}/host_utils.js`);
  let rec;
  try { rec = e.app.findRecordById("users", e.request.pathValue("id")); } catch (_) { throw new NotFoundError("Không tìm thấy tài khoản."); }
  u.applyHostChanges(e.app, rec, e.requestInfo().body || {}, false);
  e.app.save(rec);
  return e.json(200, u.hostRow(rec));
}, $apis.requireAuth("managers", "_superusers"));

// Mỗi 10 phút: tài khoản quá hạn dùng → tắt quyền chủ sân
cronAdd("badrally_host_expiry", "*/10 * * * *", () => {
  const recs = $app.findRecordsByFilter("users", "is_host = true && host_expires > 0 && host_expires < {:now}", "", 0, 0, { now: Date.now() });
  for (const r of recs) { r.set("is_host", false); $app.save(r); }
});
