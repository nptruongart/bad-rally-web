// Hàm dùng chung cho host_login.pb.js (đăng nhập chủ sân bằng tên + PIN trên máy khác).
// Mỗi handler PocketBase chạy trong VM riêng nên phải require file này BÊN TRONG handler:
// const u = require(`${__hooks}/host_utils.js`). Có test ở lib/hostLogin.test.ts.

const MAX_FAILS = 5;            // sai liên tiếp bao nhiêu lần thì khóa
const LOCK_MS = 15 * 60000;     // khóa 15 phút

// Khóa tìm kiếm: gộp khoảng trắng, hạ chữ (giữ dấu tiếng Việt) → "Sân A" và "sân  a" là một
function hostKey(name) {
  return String(name || "").trim().replace(/\s+/g, " ").toLowerCase();
}

// Trả "" nếu hợp lệ, ngược lại là câu báo lỗi
function checkName(name) {
  const n = String(name || "").trim().replace(/\s+/g, " ");
  if (n.length < 3 || n.length > 30) return "Tên chủ sân dài 3–30 ký tự.";
  // Không dùng \p{L}: JS trong PocketBase (goja) không hỗ trợ → liệt kê chữ Latin + tiếng Việt (bỏ × ÷)
  if (!/^[A-Za-z0-9À-ÖØ-öø-ɏḀ-ỿ ._-]+$/.test(n)) return "Tên chỉ gồm chữ, số, khoảng trắng và . _ -";
  return "";
}

const WEAK = ["000000", "111111", "222222", "333333", "444444", "555555", "666666", "777777", "888888", "999999", "123456", "654321", "123123", "112233"];
function checkPin(pin) {
  const p = String(pin || "");
  if (!/^\d{6}$/.test(p)) return "Mã PIN gồm đúng 6 chữ số.";
  if (WEAK.indexOf(p) >= 0) return "Mã PIN quá dễ đoán, chọn dãy khác.";
  return "";
}

// Sau một lần nhập sai: tăng đếm; đủ MAX_FAILS thì khóa LOCK_MS và đếm lại
function afterFail(fails, now) {
  const f = (fails || 0) + 1;
  return f >= MAX_FAILS ? { fails: 0, lockUntil: now + LOCK_MS } : { fails: f, lockUntil: 0 };
}

module.exports = { hostKey, checkName, checkPin, afterFail, MAX_FAILS, LOCK_MS };
