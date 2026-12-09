/// <reference path="../pb_data/types.d.ts" />
// Tính phí (trang /tinh-phi): mỗi bản ghi là bảng chia tiền một buổi (người tham gia, khoản chi, ai đã trả) của một chủ sân.
// Dùng riêng, không gắn với phòng hay lịch sử buổi chơi. Chỉ chủ sân tạo ra mới xem / sửa / xóa được;
// tài khoản bị khóa / hết hạn không tạo, không sửa được (trang /tinh-phi cũng không mở cho tài khoản đó);
// bảng cũ vẫn nằm nguyên trên máy chủ, mở khóa / gia hạn xong là dùng lại.
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  const fees = new Collection({
    type: "base",
    name: "fees",
    listRule: "host = @request.auth.id",
    viewRule: "host = @request.auth.id",
    createRule: "@request.auth.id != '' && @request.auth.is_host = true && @request.body.host = @request.auth.id",
    updateRule: "host = @request.auth.id && @request.auth.is_host = true && @request.body.host:changed = false",
    deleteRule: "host = @request.auth.id",
    fields: [
      { type: "relation", name: "host", required: true, collectionId: users.id, maxSelect: 1, cascadeDelete: true },
      { type: "text", name: "title", max: 60 },
      { type: "text", name: "day", required: true, pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
      { type: "json", name: "data", maxSize: 100000 },
      { type: "autodate", name: "created", onCreate: true, onUpdate: false },
      { type: "autodate", name: "updated", onCreate: true, onUpdate: true },
    ],
    indexes: ["CREATE INDEX idx_fees_host ON fees (host, day)"],
  });
  app.save(fees);
}, (app) => {
  app.delete(app.findCollectionByNameOrId("fees"));
});
