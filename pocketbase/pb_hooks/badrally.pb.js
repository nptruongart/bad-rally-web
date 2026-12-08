/// <reference path="../pb_data/types.d.ts" />

// Mã mời chủ sân (link / mã QR khung đỏ) đã ngừng dùng: quyền chủ sân nay là tài khoản do quản lý cấp
// (tên + PIN, xem host_admin.pb.js). Giữ đường dẫn để app bản cũ nhận được câu báo rõ ràng.
routerAdd("POST", "/api/badrally/redeem-host", (e) => {
  throw new BadRequestError("Mã chủ sân đã ngừng dùng. Hãy đăng nhập bằng tên + PIN chủ sân do quản lý cấp.");
}, $apis.requireAuth("users"));

// App bản cũ (đã cài sẵn, chưa cập nhật) còn gọi lệnh tự đặt tên + PIN → báo rõ thay vì lỗi 404
routerAdd("POST", "/api/badrally/host-credentials", (e) => {
  throw new BadRequestError("Tên + PIN chủ sân nay do quản lý Bad Rally cấp. Hãy cập nhật app.");
}, $apis.requireAuth("users"));

// Người chơi mới vào phòng → base_count = trung bình số trận (đã tính base) của những người đang chơi
// (không tính người nghỉ). Phòng mới chưa ai đánh thì = 0. Ghi đè mọi giá trị client gửi lên.
onRecordCreate((e) => {
  let base = 0;
  try {
    const others = e.app.findRecordsByFilter("players", "room = {:room} && status != 'break'", "", 0, 0, { room: e.record.getString("room") });
    if (others.length > 0) {
      let sum = 0;
      for (const p of others) sum += p.getInt("play_count") + p.getInt("base_count");
      base = Math.floor(sum / others.length);
    }
  } catch (_) { /* lỗi đọc → coi như 0 */ }
  e.record.set("base_count", base);
  e.next();
}, "players");
