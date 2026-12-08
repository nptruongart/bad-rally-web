/// <reference path="../pb_data/types.d.ts" />
// Tài khoản QUẢN LÝ riêng cho trang /quan-ly. Trên máy chủ thật, Caddy chặn hẳn đăng nhập quản trị PocketBase
// (_superusers) từ internet nên trang /quan-ly không dùng tài khoản đó được. Collection `managers` chỉ có một quyền:
// gọi các lệnh /api/badrally/admin/* (cấp, khóa, gia hạn tài khoản chủ sân) — không đọc / sửa được dữ liệu nào khác.
// Lần đầu: mỗi quản trị viên hiện có được tạo sẵn 1 tài khoản quản lý CÙNG email + mật khẩu (chép mã băm, không
// đọc được mật khẩu gốc). Thêm / đổi mật khẩu quản lý sau này: trang quản trị PocketBase, bảng `managers`.
migrate((app) => {
  const managers = new Collection({
    type: "auth",
    name: "managers",
    listRule: null,
    viewRule: "id = @request.auth.id",
    createRule: null,
    updateRule: null,
    deleteRule: null,
    authAlert: { enabled: false },
    passwordAuth: { enabled: true, identityFields: ["email"] },
    oauth2: { enabled: false },
    otp: { enabled: false },
    mfa: { enabled: false },
    authToken: { duration: 12 * 3600 },
  });
  app.save(managers);

  const admins = app.findRecordsByFilter("_superusers", "email !~ '__pbinstaller'", "", 0, 0);
  for (const a of admins) {
    const m = new Record(managers);
    m.set("email", a.getString("email"));
    m.set("verified", true);
    m.setRandomPassword();
    app.save(m);
    app.db().newQuery("UPDATE managers SET password = (SELECT password FROM _superusers WHERE id = {:sid}) WHERE id = {:mid}")
      .bind({ sid: a.id, mid: m.id }).execute();
  }

  // Chống dò mật khẩu quản lý: mỗi địa chỉ mạng tối đa 8 lần đăng nhập / phút
  const settings = app.settings();
  const rules = [];
  for (const r of settings.rateLimits.rules) rules.push({ label: r.label, audience: r.audience, duration: r.duration, maxRequests: r.maxRequests });
  rules.push({ label: "managers:auth", audience: "", duration: 60, maxRequests: 8 });
  settings.rateLimits.rules = rules;
  app.save(settings);
}, (app) => {
  const settings = app.settings();
  const rules = [];
  for (const r of settings.rateLimits.rules) if (r.label !== "managers:auth") rules.push({ label: r.label, audience: r.audience, duration: r.duration, maxRequests: r.maxRequests });
  settings.rateLimits.rules = rules;
  app.save(settings);
  app.delete(app.findCollectionByNameOrId("managers"));
});
