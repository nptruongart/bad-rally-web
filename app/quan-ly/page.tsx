import type { Metadata } from "next";
import ManageHosts from "./ManageHosts";

export const metadata: Metadata = { title: "Quản lý tài khoản chủ sân – Bad Rally", robots: { index: false, follow: false } };

// Trang quản lý (/quan-ly): người quản lý cấp, khóa, gia hạn tài khoản chủ sân
export default function QuanLyPage() {
  return <ManageHosts />;
}
