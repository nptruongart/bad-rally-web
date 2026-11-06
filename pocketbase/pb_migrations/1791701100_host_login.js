/// <reference path="../pb_data/types.d.ts" />
// Đăng nhập chủ sân bằng tên + PIN: máy/trình duyệt khác (kể cả icon ở màn hình chính) dùng lại đúng
// tài khoản chủ sân cũ → giữ quyền chủ sân và lịch sử buổi chơi. Đặt/kiểm tra qua pb_hooks/host_login.pb.js.
// PIN không lưu thật, chỉ lưu HMAC + muối; các trường bí mật ẩn khỏi API; người dùng không tự sửa được.
const LOCKED = ["host_name", "host_key", "host_pin_hash", "host_pin_salt", "login_fails", "login_lock_until"];
const noLocked = LOCKED.map((f) => ` && @request.body.${f}:isset = false`).join("");

migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  users.fields.add(new TextField({ name: "host_name", max: 30 }));                   // tên hiển thị (chính chủ xem được)
  users.fields.add(new TextField({ name: "host_key", max: 30, hidden: true }));      // tên đã chuẩn hóa để tra
  users.fields.add(new TextField({ name: "host_pin_hash", max: 128, hidden: true }));
  users.fields.add(new TextField({ name: "host_pin_salt", max: 64, hidden: true }));
  users.fields.add(new NumberField({ name: "login_fails", onlyInt: true, hidden: true }));
  users.fields.add(new NumberField({ name: "login_lock_until", onlyInt: true, hidden: true }));
  users.addIndex("idx_users_host_key", true, "host_key", "host_key != ''");
  users.createRule = "@request.body.is_host:isset = false" + noLocked;
  users.updateRule = "id = @request.auth.id && @request.body.is_host:isset = false" + noLocked;
  users.authToken.duration = 90 * 86400; // giữ đăng nhập 90 ngày (tự gia hạn mỗi lần mở app)
  app.save(users);
}, (app) => {
  const users = app.findCollectionByNameOrId("users");
  users.removeIndex("idx_users_host_key");
  for (const f of LOCKED) users.fields.removeByName(f);
  users.createRule = "@request.body.is_host:isset = false";
  users.updateRule = "id = @request.auth.id && @request.body.is_host:isset = false";
  app.save(users);
});
