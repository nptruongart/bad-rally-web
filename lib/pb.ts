import PocketBase from 'pocketbase';

// Địa chỉ web công khai (để sinh link QR). Trên app Capacitor, window.location.origin là https://localhost nên không dùng được.
export const PUBLIC_APP_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://146-235-22-130.sslip.io').replace(/\/$/, '');

// PocketBase chạy cùng tên miền (Caddy chuyển /api/* sang PocketBase)
export const pb = new PocketBase(process.env.NEXT_PUBLIC_PB_URL || PUBLIC_APP_URL);
pb.autoCancellation(false);

// id bản ghi phòng suy ra từ PIN → khách mở phòng bằng PIN mà không cần quyền liệt kê phòng
export const roomIdFromPin = (pin: string) => `room${pin}00000`;

const CREDS_KEY = 'badRallyAnon';
const KICKED_KEY = 'badRallyHostKicked'; // tên tài khoản chủ sân vừa bị thoát khỏi máy này (bị khóa / đổi PIN)

const randomToken = () => (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '');

let authPromise: Promise<string> | null = null;

// Mỗi thiết bị tự có 1 tài khoản ẩn danh (email/mật khẩu ngẫu nhiên lưu trên máy) → không cần đăng ký.
// Chỉ xác thực với server 1 lần mỗi phiên mở app; các lần gọi sau dùng lại kết quả.
export function ensureAuth(): Promise<string> {
  if (!authPromise) authPromise = doAuth().catch((e) => { authPromise = null; throw e; });
  return authPromise;
}

async function doAuth(): Promise<string> {
  if (pb.authStore.isValid && pb.authStore.record) {
    // Token còn hạn nhưng tài khoản có thể đã bị xóa trên server → kiểm tra lại
    try {
      const auth = await pb.collection('users').authRefresh();
      return auth.record.id;
    } catch (e) {
      // Chỉ bỏ phiên khi server từ chối hẳn (tài khoản bị xóa / bị quản lý thoát). Mất mạng, server bận → giữ phiên, thử lại sau.
      const status = (e as { status?: number })?.status;
      if (status !== 401 && status !== 403 && status !== 404) throw e;
      const kicked = pb.authStore.record?.host_name;
      if (kicked) { try { localStorage.setItem(KICKED_KEY, kicked); } catch { /* bộ nhớ bị chặn */ } }
      pb.authStore.clear();
    }
  }

  let creds: { email: string; password: string } | null = null;
  try { creds = JSON.parse(localStorage.getItem(CREDS_KEY) || 'null'); } catch { creds = null; }

  if (creds) {
    try {
      const auth = await pb.collection('users').authWithPassword(creds.email, creds.password);
      return auth.record.id;
    } catch (e) {
      console.warn('Không đăng nhập lại được tài khoản ẩn danh, tạo tài khoản mới', e);
    }
  }

  const email = `${randomToken().slice(0, 24)}@anon.badrally.app`;
  const password = randomToken();
  await pb.collection('users').create({ email, password, passwordConfirm: password });
  try { localStorage.setItem(CREDS_KEY, JSON.stringify({ email, password })); } catch { /* bộ nhớ bị chặn: vẫn dùng được trong phiên này */ }
  const auth = await pb.collection('users').authWithPassword(email, password);
  return auth.record.id;
}

// Máy này đang đăng nhập tài khoản chủ sân còn dùng được (theo phiên đã lưu; server vẫn kiểm tra lại khi tạo phòng)
export const isHostAccount = () => !!pb.authStore.record?.is_host;

// ---- Tài khoản chủ sân: tên + PIN do quản lý cấp ở trang /quan-ly; đăng nhập được trên nhiều máy ----
const HOST_NAME_KEY = 'badRallyHostName';
const errMsg = (e: unknown) => (e as { response?: { message?: string } })?.response?.message || 'Không kết nối được máy chủ, thử lại.';
const rememberHostName = (name: string) => { try { localStorage.setItem(HOST_NAME_KEY, name); } catch { /* bộ nhớ bị chặn */ } };

export const rememberedHostName = () => { try { return localStorage.getItem(HOST_NAME_KEY) || ''; } catch { return ''; } };
export const currentHostName = (): string => pb.authStore.record?.host_name || '';

// Máy này đang dùng tài khoản chủ sân đăng nhập bằng tên + PIN (không phải tài khoản riêng của máy)
export function isHostLoginSession(): boolean {
  try {
    const own = JSON.parse(localStorage.getItem(CREDS_KEY) || 'null');
    return !!pb.authStore.record && pb.authStore.record.email !== own?.email;
  } catch { return false; }
}

// Chủ sân tự đổi PIN (phải nhập đúng PIN đang dùng). Tên do quản lý đặt. Lỗi → ném Error với câu báo của server.
// Đổi xong các máy khác bị thoát; máy này nhận phiên mới.
export async function changeHostPin(current: string, pin: string): Promise<void> {
  await ensureAuth();
  try {
    const r = await pb.send('/api/badrally/host-pin', { method: 'POST', body: { current, pin } });
    pb.authStore.save(r.token, r.record);
  } catch (e) { throw new Error(errMsg(e)); }
}

// Tên tài khoản chủ sân vừa bị thoát khỏi máy này (quản lý khóa hoặc PIN đã đổi); '' nếu không có
export const kickedHostName = () => { try { return localStorage.getItem(KICKED_KEY) || ''; } catch { return ''; } };
const clearKicked = () => { try { localStorage.removeItem(KICKED_KEY); } catch { /* bộ nhớ bị chặn */ } };

// Máy đang đăng nhập một tài khoản chủ sân nhưng tài khoản đó đã bị khóa / hết hạn → câu báo; ngược lại ''
export function hostBlockedReason(): string {
  const r = pb.authStore.record;
  if (!r || r.is_host || !r.host_name) return '';
  return r.host_disabled ? 'Tài khoản chủ sân này đang bị khóa.' : 'Tài khoản chủ sân này đã hết hạn dùng.';
}

// Đăng nhập bằng tên + PIN → máy này dùng chính tài khoản chủ sân đó (quyền chủ sân + lịch sử buổi chơi)
export async function hostLogin(name: string, pin: string): Promise<void> {
  try {
    const r = await pb.send('/api/badrally/host-login', { method: 'POST', body: { name, pin } });
    pb.authStore.save(r.token, r.record);
    clearKicked();
    authPromise = Promise.resolve(r.record.id as string);
    rememberHostName(r.record.host_name || name);
  } catch (e) { throw new Error(errMsg(e)); }
}

// Thoát tài khoản chủ sân trên máy này → quay về tài khoản riêng của máy
export async function hostLogout(): Promise<void> {
  pb.authStore.clear();
  authPromise = null;
  await ensureAuth();
}
