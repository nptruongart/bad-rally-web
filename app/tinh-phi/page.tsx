import type { Metadata } from "next";
import FeeApp from "./FeeApp";

export const metadata: Metadata = { title: "Tính phí – Bad Rally" };

// Trang Tính phí (/tinh-phi): chủ sân chia tiền sân, cầu, nước cho từng buổi. Dùng riêng, không gắn với phòng.
export default function TinhPhiPage() {
  return <FeeApp />;
}
