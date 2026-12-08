/// <reference path="../pb_data/types.d.ts" />
// Tài khoản chủ sân do quản lý cấp: quản lý (superuser) tạo tên + PIN, khóa / mở, đặt hạn dùng ở trang /quan-ly
// (pb_hooks/host_admin.pb.js). Mã mời chủ sân kiểu cũ ngừng dùng → tắt hết các mã đang bật.
// is_host vẫn là cờ "đang dùng được": server tự tắt khi bị khóa hoặc quá hạn.
const LOCKED = ["host_name", "host_key", "host_pin_hash", "host_pin_salt", "login_fails", "login_lock_until",
  "host_disabled", "host_expires", "host_note", "host_last_login"];
const OLD_LOCKED = LOCKED.slice(0, 6);
const rules = (fields) => fields.map((f) => ` && @request.body.${f}:isset = false`).join("");

migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  users.fields.add(new BoolField({ name: "host_disabled" }));                              // quản lý đã khóa
  users.fields.add(new NumberField({ name: "host_expires", onlyInt: true }));              // hạn dùng (ms), 0 = không hạn
  users.fields.add(new TextField({ name: "host_note", max: 200, hidden: true }));          // ghi chú của quản lý
  users.fields.add(new NumberField({ name: "host_last_login", onlyInt: true, hidden: true }));
  users.createRule = "@request.body.is_host:isset = false" + rules(LOCKED);
  users.updateRule = "id = @request.auth.id && @request.body.is_host:isset = false" + rules(LOCKED);
  app.save(users);

  const invites = app.findRecordsByFilter("host_invites", "active = true", "", 0, 0);
  for (const inv of invites) { inv.set("active", false); app.save(inv); }
}, (app) => {
  const users = app.findCollectionByNameOrId("users");
  for (const f of ["host_disabled", "host_expires", "host_note", "host_last_login"]) users.fields.removeByName(f);
  users.createRule = "@request.body.is_host:isset = false" + rules(OLD_LOCKED);
  users.updateRule = "id = @request.auth.id && @request.body.is_host:isset = false" + rules(OLD_LOCKED);
  app.save(users);
});
