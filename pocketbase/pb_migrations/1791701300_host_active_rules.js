/// <reference path="../pb_data/types.d.ts" />
// Tài khoản chủ sân bị khóa / hết hạn (is_host = false) không điều khiển tiếp được phòng và giải đang mở:
// trước đây chỉ lúc TẠO phòng / giải mới kiểm tra is_host. Vẫn cho đóng phòng của mình và lưu lịch sử buổi đang dở
// (tài khoản đã được cấp tên, dù hết hạn) để không mất kết quả.
const ACTIVE = "@request.auth.is_host = true";
const T_HOST = /((?:[@\w.]+\.)?hosts\.id \?= @request\.auth\.id)/g;
const T_GATED = /\(((?:[@\w.]+\.)?hosts\.id \?= @request\.auth\.id) && @request\.auth\.is_host = true\)/g;
const OLD_SESSION = "@request.auth.id != '' && @request.auth.is_host = true && @request.body.host = @request.auth.id";
const NEW_SESSION = "@request.auth.id != '' && (@request.auth.is_host = true || @request.auth.host_key != '') && @request.body.host = @request.auth.id";
const P_BODY = "@request.body.room.host = @request.auth.id";
const P_ROOM = "room.host = @request.auth.id";
const RULES = ["createRule", "updateRule", "deleteRule"];
const wrap = (s) => "(" + s + " && " + ACTIVE + ")";

// Bọc nhánh "là chủ phòng" trong luật của players (không bọc nhầm phần room.host nằm trong @request.body.room.host)
function gatePlayers(rule, on) {
  if (!rule) return rule;
  if (on) return rule.split(P_BODY).map((part) => part.split(P_ROOM).join(wrap(P_ROOM))).join(wrap(P_BODY));
  return rule.split(wrap(P_BODY)).join(P_BODY).split(wrap(P_ROOM)).join(P_ROOM);
}

migrate((app) => {
  const rooms = app.findCollectionByNameOrId("rooms");
  rooms.updateRule = ACTIVE + " && " + rooms.updateRule;
  app.save(rooms);

  const players = app.findCollectionByNameOrId("players");
  for (const k of RULES) players[k] = gatePlayers(players[k], true);
  app.save(players);

  // Mọi collection của giải đấu có luật "là ban tổ chức" (hosts.id ?= tài khoản đang gọi)
  for (const c of app.findAllCollections()) {
    let changed = false;
    for (const k of RULES) {
      if (c[k] && c[k].indexOf("hosts.id ?= @request.auth.id") >= 0) { c[k] = c[k].replace(T_HOST, "($1 && " + ACTIVE + ")"); changed = true; }
    }
    if (changed) app.save(c);
  }

  const sessions = app.findCollectionByNameOrId("sessions");
  sessions.createRule = NEW_SESSION;
  app.save(sessions);

  // Tài khoản chủ sân dùng email giả → tắt thư "đăng nhập từ thiết bị mới"
  const users = app.findCollectionByNameOrId("users");
  users.authAlert.enabled = false;
  app.save(users);
}, (app) => {
  const rooms = app.findCollectionByNameOrId("rooms");
  rooms.updateRule = rooms.updateRule.split(ACTIVE + " && ").join("");
  app.save(rooms);

  const players = app.findCollectionByNameOrId("players");
  for (const k of RULES) players[k] = gatePlayers(players[k], false);
  app.save(players);

  for (const c of app.findAllCollections()) {
    let changed = false;
    for (const k of RULES) {
      if (c[k] && T_GATED.test(c[k])) { T_GATED.lastIndex = 0; c[k] = c[k].replace(T_GATED, "$1"); changed = true; }
      T_GATED.lastIndex = 0;
    }
    if (changed) app.save(c);
  }

  const sessions = app.findCollectionByNameOrId("sessions");
  sessions.createRule = OLD_SESSION;
  app.save(sessions);
});
