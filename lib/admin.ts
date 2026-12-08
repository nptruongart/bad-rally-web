import PocketBase, { BaseAuthStore } from 'pocketbase';
import { PUBLIC_APP_URL } from './pb';

// Trang quản lý (/quan-ly): đăng nhập bằng tài khoản QUẢN LÝ (collection managers, chỉ có quyền cấp / khóa tài khoản
// chủ sân) — không phải tài khoản quản trị PocketBase, vì máy chủ thật chặn đăng nhập quản trị từ internet.
// Dùng kết nối riêng, phiên chỉ giữ trong bộ nhớ (đóng hoặc tải lại trang là thoát) → không lẫn với tài khoản
// người chơi / chủ sân của máy và không để lại quyền quản trị trên máy.
const admin = new PocketBase(process.env.NEXT_PUBLIC_PB_URL || PUBLIC_APP_URL, new BaseAuthStore());
admin.autoCancellation(false);

export type HostRow = {
  id: string; name: string; hasPin: boolean; active: boolean; disabled: boolean;
  expires: number; note: string; lastLogin: number; created: string;
};
export type HostChange = { name?: string; pin?: string; disabled?: boolean; expires?: string; note?: string };

const errMsg = (e: unknown) => {
  const err = e as { status?: number; response?: { message?: string } };
  if (err?.status === 401 || err?.status === 403) return 'Phiên quản lý đã hết, đăng nhập lại.';
  return err?.response?.message || 'Không kết nối được máy chủ, thử lại.';
};
const call = async <T,>(path: string, body?: unknown): Promise<T> => {
  try { return await admin.send(path, body === undefined ? { method: 'GET' } : { method: 'POST', body }); }
  catch (e) { throw new Error(errMsg(e)); }
};

export const adminSignedIn = () => admin.authStore.isValid;
export const adminLogout = () => admin.authStore.clear();
export async function adminLogin(email: string, password: string): Promise<void> {
  try { await admin.collection('managers').authWithPassword(email, password); }
  catch (e) {
    const status = (e as { status?: number })?.status;
    throw new Error(status === 400 ? 'Email hoặc mật khẩu quản lý không đúng.' : status === 429 ? 'Thử quá nhiều lần, đợi một lát rồi thử lại.' : 'Không kết nối được máy chủ, thử lại.');
  }
}

const H = '/api/badrally/admin/hosts';
export const listHosts = () => call<{ items: HostRow[]; now: number }>(H);
export const createHost = (c: HostChange) => call<HostRow>(H, c);
export const updateHost = (id: string, c: HostChange) => call<HostRow>(`${H}/${id}`, c);

// Hạn dùng (ms) ↔ ngày theo giờ Việt Nam, dạng YYYY-MM-DD cho ô chọn ngày
export const expiresToDay = (ms: number) => ms > 0 ? new Date(ms + 7 * 3600_000).toISOString().slice(0, 10) : '';
export const dayLabel = (ms: number) => { const d = expiresToDay(ms); return d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : ''; };

// PIN ngẫu nhiên 6 số, tránh dãy server chê dễ đoán
const WEAK = ['000000', '111111', '222222', '333333', '444444', '555555', '666666', '777777', '888888', '999999', '123456', '654321', '123123', '112233'];
export function randomPin(): string {
  for (;;) {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    const p = String(a[0] % 1_000_000).padStart(6, '0');
    if (!WEAK.includes(p)) return p;
  }
}
