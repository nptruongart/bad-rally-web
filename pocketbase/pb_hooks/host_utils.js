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

// Tài khoản chủ sân còn dùng được: không bị khóa và chưa quá hạn (expiresMs = 0 → không có hạn)
function hostActive(disabled, expiresMs, now) {
  return !disabled && (!expiresMs || expiresMs > now);
}

// Hạn dùng nhập ở trang quản lý: "" → 0 (không hạn); "YYYY-MM-DD" → mốc 23:59:59 ngày đó giờ Việt Nam (UTC+7);
// sai định dạng / ngày không có thật → -1
function expiresMs(day) {
  const s = String(day || "").trim();
  if (s === "") return 0;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return -1;
  const y = +m[1], mo = +m[2], d = +m[3];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return -1;
  return Date.UTC(y, mo - 1, d, 16, 59, 59);
}

// ---- Phần dưới dùng API của PocketBase (chỉ chạy trong hook) ----

// Ghi PIN mới: muối mới + HMAC, gỡ đếm sai / tạm khóa
function setPin(rec, pin) {
  const salt = $security.randomString(32);
  rec.set("host_pin_salt", salt);
  rec.set("host_pin_hash", $security.hs256(pin, salt));
  rec.set("login_fails", 0);
  rec.set("login_lock_until", 0);
}

function pinMatches(rec, pin) {
  const hash = rec.getString("host_pin_hash");
  return hash !== "" && $security.equal($security.hs256(String(pin || ""), rec.getString("host_pin_salt")), hash);
}

// Một dòng trong danh sách của trang quản lý (không có PIN băm / muối)
function hostRow(rec) {
  return {
    id: rec.id,
    name: rec.getString("host_name"),
    hasPin: rec.getString("host_pin_hash") !== "",
    active: rec.getBool("is_host"),
    disabled: rec.getBool("host_disabled"),
    expires: rec.getInt("host_expires"),
    note: rec.getString("host_note"),
    lastLogin: rec.getInt("host_last_login"),
    created: rec.getString("created"),
  };
}

// Áp thay đổi của quản lý lên bản ghi (chưa lưu). creating = tạo mới → bắt buộc có tên + PIN.
// Khóa hoặc cấp lại PIN → mọi máy đang đăng nhập bị thoát: đổi khóa phiên và đổi luôn mật khẩu nội bộ
// (máy được cấp quyền kiểu cũ còn giữ email + mật khẩu của bản ghi → không tự đăng nhập lại được nữa).
function kickAll(rec) {
  rec.setRandomPassword();
  rec.refreshTokenKey();
}

function applyHostChanges(app, rec, body, creating) {
  // Bản ghi chưa từng là tài khoản chủ sân (người chơi thường): chỉ nhận khi quản lý đặt tên cho nó
  const known = rec.getString("host_key") !== "" || rec.getBool("is_host") || rec.getBool("host_disabled") || rec.getInt("host_expires") > 0;
  if (!creating && !known && body.name === undefined) throw new BadRequestError("Đây không phải tài khoản chủ sân.");
  if (creating || body.name !== undefined) {
    const name = String(body.name || "").trim().replace(/\s+/g, " ");
    const errName = checkName(name);
    if (errName) throw new BadRequestError(errName);
    const key = hostKey(name);
    let taken = false;
    try { app.findFirstRecordByFilter("users", "host_key = {:k} && id != {:id}", { k: key, id: rec.id || "-" }); taken = true; } catch (_) { /* chưa ai dùng */ }
    if (taken) throw new BadRequestError("Tên này đã có chủ sân khác dùng, chọn tên khác.");
    rec.set("host_name", name);
    rec.set("host_key", key);
  }
  if (creating || body.pin !== undefined) {
    const pin = String(body.pin || "");
    const errPin = checkPin(pin);
    if (errPin) throw new BadRequestError(errPin);
    if (rec.getString("host_key") === "") throw new BadRequestError("Đặt tên chủ sân trước khi cấp PIN.");
    setPin(rec, pin);
    if (!creating) kickAll(rec);
  }
  if (body.expires !== undefined) {
    const ms = expiresMs(body.expires);
    if (ms < 0) throw new BadRequestError("Hạn dùng phải có dạng NĂM-THÁNG-NGÀY, ví dụ 2027-12-31.");
    rec.set("host_expires", ms);
  }
  if (body.note !== undefined) rec.set("host_note", String(body.note || "").trim().slice(0, 200));
  if (body.disabled !== undefined) {
    const off = body.disabled === true;
    if (off && !rec.getBool("host_disabled")) kickAll(rec);
    rec.set("host_disabled", off);
  }
  rec.set("is_host", hostActive(rec.getBool("host_disabled"), rec.getInt("host_expires"), Date.now()));
}

// Kiểm tra PIN trong 1 giao dịch (đọc lại bản ghi, so PIN, ghi số lần sai) → nhiều yêu cầu dò PIN gửi cùng lúc
// không vượt được giới hạn 5 lần. Trả { ok: true } khi đúng; { error, status } khi sai hoặc đang tạm khóa.
function verifyPin(app, id, pin, now, wrongMsg) {
  let out = null;
  app.runInTransaction((tx) => {
    const rec = tx.findRecordById("users", id);
    const lockUntil = rec.getInt("login_lock_until");
    if (lockUntil > now) { out = { status: 429, error: "Nhập sai nhiều lần, thử lại sau " + Math.ceil((lockUntil - now) / 60000) + " phút." }; return; }
    if (!pinMatches(rec, pin)) {
      const s = afterFail(rec.getInt("login_fails"), now);
      rec.set("login_fails", s.fails);
      rec.set("login_lock_until", s.lockUntil);
      tx.save(rec);
      out = { status: 400, error: s.lockUntil ? "Nhập sai " + MAX_FAILS + " lần, tạm khóa 15 phút." : wrongMsg };
      return;
    }
    if (rec.getInt("login_fails") !== 0 || lockUntil !== 0) { rec.set("login_fails", 0); rec.set("login_lock_until", 0); tx.save(rec); }
    out = { ok: true };
  });
  return out;
}

module.exports = { verifyPin, kickAll, hostKey, checkName, checkPin, afterFail, hostActive, expiresMs, setPin, pinMatches, hostRow, applyHostChanges, MAX_FAILS, LOCK_MS };
