"use client";
// Trang quản lý (/quan-ly): người quản lý Bad Rally đăng nhập bằng tài khoản quản trị PocketBase rồi
// tạo tài khoản chủ sân (tên + PIN), khóa / mở, đặt hạn dùng, cấp lại PIN. Chủ sân không tự đăng ký được.
import { useCallback, useState } from "react";
import Link from "next/link";
import { adminLogin, adminLogout, adminSignedIn, createHost, dayLabel, expiresToDay, listHosts, randomPin, updateHost, type HostChange, type HostRow } from "../../lib/admin";

const IN = "w-full rounded-xl bg-[#0e1422] border border-slate-700 px-3 py-2.5 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-lime-400";
const BTN = "rounded-full px-3.5 py-2 text-sm font-semibold disabled:opacity-50";
const pinOnly = (v: string) => v.replace(/\D/g, "").slice(0, 6);
const when = (ms: number) => ms > 0 ? new Date(ms).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "chưa lần nào";

type Issued = { name: string; pin: string };

function status(h: HostRow, now: number): { text: string; cls: string } {
  if (h.disabled) return { text: "Đã khóa", cls: "bg-rose-500/15 text-rose-300" };
  if (h.expires > 0 && h.expires <= now) return { text: "Hết hạn", cls: "bg-amber-400/15 text-amber-300" };
  if (!h.name) return { text: "Máy cũ, chưa có tên", cls: "bg-sky-400/15 text-sky-300" };
  return { text: "Đang dùng", cls: "bg-lime-400/15 text-lime-300" };
}

export default function ManageHosts() {
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [hosts, setHosts] = useState<HostRow[]>([]);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [issued, setIssued] = useState<Issued | null>(null);   // tên + PIN vừa cấp, hiện 1 lần để gửi chủ sân
  const [form, setForm] = useState<{ name: string; pin: string; expires: string; note: string }>({ name: "", pin: "", expires: "", note: "" });
  const [edit, setEdit] = useState<{ id: string; name: string; pin: string; expires: string; note: string } | null>(null);

  const fail = useCallback((e: unknown) => {
    setError((e as Error).message);
    if (!adminSignedIn() || /Phiên quản lý/.test((e as Error).message)) { adminLogout(); setSignedIn(false); }
  }, []);
  const reload = useCallback(async () => {
    const r = await listHosts();
    setHosts(r.items); setNow(r.now);
  }, []);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await fn(); } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const login = () => run(async () => {
    await adminLogin(email.trim(), password);
    setPassword("");
    await reload();
    setSignedIn(true);
  });
  const logout = () => { adminLogout(); setSignedIn(false); setHosts([]); setIssued(null); setEdit(null); };

  const create = () => run(async () => {
    const h = await createHost({ name: form.name, pin: form.pin, expires: form.expires, note: form.note });
    setIssued({ name: h.name, pin: form.pin });
    setForm({ name: "", pin: "", expires: "", note: "" });
    await reload();
  });
  const toggleLock = (h: HostRow) => {
    if (!h.disabled && !window.confirm(`Khóa tài khoản "${h.name || h.id}"? Mọi máy đang đăng nhập tài khoản này sẽ bị thoát và không tạo phòng được nữa.`)) return;
    run(async () => { await updateHost(h.id, { disabled: !h.disabled }); await reload(); });
  };
  const saveEdit = () => edit && run(async () => {
    const old = hosts.find(h => h.id === edit.id);
    const c: HostChange = {};
    if (edit.name.trim() !== (old?.name || "")) c.name = edit.name;
    if (edit.pin) c.pin = edit.pin;
    if (edit.expires !== expiresToDay(old?.expires || 0)) c.expires = edit.expires;
    if (edit.note.trim() !== (old?.note || "")) c.note = edit.note;
    const h = await updateHost(edit.id, c);
    if (edit.pin) setIssued({ name: h.name, pin: edit.pin });
    setEdit(null);
    await reload();
  });

  return (
    <div className="min-h-dvh bg-[#0b0f1a] text-slate-100 [color-scheme:dark]">
      <div className="mx-auto max-w-2xl px-4 pt-6 pb-16">
        <div className="flex items-center gap-3 mb-6">
          <Link href="/" aria-label="Trang chủ" className="w-10 h-10 rounded-full bg-white/[0.08] hover:bg-white/15 inline-flex items-center justify-center"><i className="fa-solid fa-arrow-left"></i></Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold">Quản lý tài khoản chủ sân</h1>
            <p className="text-xs text-slate-400">Chỉ tài khoản được cấp ở đây mới mở phòng được</p>
          </div>
          {signedIn && <button onClick={logout} className={`${BTN} bg-white/[0.08] hover:bg-white/15`}>Thoát</button>}
        </div>

        {error && <p className="mb-4 text-sm text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2.5"><i className="fa-solid fa-circle-exclamation mr-1.5"></i>{error}</p>}

        {!signedIn ? (
          <form onSubmit={e => { e.preventDefault(); login(); }} className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 space-y-2.5">
            <p className="text-sm text-slate-300 mb-1">Đăng nhập bằng tài khoản quản trị của máy chủ Bad Rally.</p>
            <input className={IN} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Email quản lý" autoComplete="username" />
            <input className={IN} type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Mật khẩu" autoComplete="current-password" />
            <button disabled={busy || !email || !password} className="w-full rounded-full bg-lime-400 hover:bg-lime-300 text-slate-950 font-bold py-3 disabled:opacity-50">{busy ? "Đang đăng nhập…" : "Đăng nhập quản lý"}</button>
            <p className="text-xs text-slate-500">Phiên quản lý không lưu trên máy: tải lại hoặc đóng trang là tự thoát.</p>
          </form>
        ) : (
          <>
            {issued && (
              <div className="mb-4 rounded-2xl bg-lime-400/10 border border-lime-400/30 p-4">
                <p className="text-sm font-semibold text-lime-300 mb-2"><i className="fa-solid fa-circle-check mr-1.5"></i>Gửi cho chủ sân (PIN chỉ hiện lần này):</p>
                <p className="font-mono text-base select-all">Tên: {issued.name}<br />PIN: {issued.pin}</p>
                <button onClick={() => setIssued(null)} className={`${BTN} mt-3 bg-white/[0.08] hover:bg-white/15`}>Đã gửi, ẩn đi</button>
              </div>
            )}

            <form onSubmit={e => { e.preventDefault(); create(); }} className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 mb-6">
              <h2 className="font-bold mb-3"><i className="fa-solid fa-user-plus mr-2 text-lime-400"></i>Tạo tài khoản chủ sân</h2>
              <div className="grid sm:grid-cols-2 gap-2.5">
                <input className={IN} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} maxLength={30} placeholder="Tên chủ sân, VD: Sân Phú Thọ" aria-label="Tên chủ sân" />
                <div className="flex gap-2">
                  <input className={`${IN} font-mono tracking-widest`} value={form.pin} onChange={e => setForm({ ...form, pin: pinOnly(e.target.value) })} inputMode="numeric" placeholder="PIN 6 số" aria-label="PIN 6 số" />
                  <button type="button" onClick={() => setForm({ ...form, pin: randomPin() })} className={`${BTN} shrink-0 bg-white/[0.08] hover:bg-white/15`}>Ngẫu nhiên</button>
                </div>
                <label className="text-xs text-slate-400">Hạn dùng (bỏ trống = không hạn)
                  <input className={`${IN} mt-1`} type="date" value={form.expires} onChange={e => setForm({ ...form, expires: e.target.value })} />
                </label>
                <label className="text-xs text-slate-400">Ghi chú (chỉ quản lý thấy)
                  <input className={`${IN} mt-1`} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} maxLength={200} placeholder="SĐT, gói đã mua…" />
                </label>
              </div>
              <button disabled={busy || form.name.trim().length < 3 || form.pin.length !== 6} className="mt-3 w-full rounded-full bg-lime-400 hover:bg-lime-300 text-slate-950 font-bold py-3 disabled:opacity-50">Tạo tài khoản</button>
            </form>

            <h2 className="font-bold mb-3">Danh sách ({hosts.length})</h2>
            {hosts.length === 0 && <p className="text-sm text-slate-400">Chưa có tài khoản chủ sân nào.</p>}
            <div className="space-y-2.5">
              {hosts.map(h => {
                const st = status(h, now);
                const editing = edit?.id === h.id;
                return (
                  <div key={h.id} className="rounded-2xl bg-white/[0.04] border border-white/10 p-4">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold truncate">{h.name || <span className="font-mono text-slate-300">Mã máy {h.id}</span>}</p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Hạn dùng: {h.expires > 0 ? dayLabel(h.expires) : "không hạn"} · Đăng nhập gần nhất: {when(h.lastLogin)}
                        </p>
                        {h.note && <p className="text-xs text-slate-300 mt-1"><i className="fa-regular fa-note-sticky mr-1"></i>{h.note}</p>}
                      </div>
                      <span className={`shrink-0 rounded-full text-[11px] font-semibold px-2.5 py-1 ${st.cls}`}>{st.text}</span>
                    </div>

                    {editing && edit ? (
                      <div className="mt-3 grid sm:grid-cols-2 gap-2.5">
                        <input className={IN} value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} maxLength={30} placeholder="Tên chủ sân" aria-label="Tên chủ sân" />
                        <div className="flex gap-2">
                          <input className={`${IN} font-mono tracking-widest`} value={edit.pin} onChange={e => setEdit({ ...edit, pin: pinOnly(e.target.value) })} inputMode="numeric" placeholder={h.hasPin ? "PIN mới (bỏ trống = giữ)" : "PIN 6 số"} aria-label="PIN mới" />
                          <button type="button" onClick={() => setEdit({ ...edit, pin: randomPin() })} className={`${BTN} shrink-0 bg-white/[0.08] hover:bg-white/15`}>Ngẫu nhiên</button>
                        </div>
                        <label className="text-xs text-slate-400">Hạn dùng (bỏ trống = không hạn)
                          <input className={`${IN} mt-1`} type="date" value={edit.expires} onChange={e => setEdit({ ...edit, expires: e.target.value })} />
                        </label>
                        <label className="text-xs text-slate-400">Ghi chú
                          <input className={`${IN} mt-1`} value={edit.note} onChange={e => setEdit({ ...edit, note: e.target.value })} maxLength={200} />
                        </label>
                        {edit.pin && <p className="sm:col-span-2 text-xs text-amber-300">Cấp PIN mới sẽ thoát mọi máy đang đăng nhập tài khoản này.</p>}
                        <div className="sm:col-span-2 flex gap-2">
                          <button onClick={saveEdit} disabled={busy || (edit.pin !== "" && edit.pin.length !== 6)} className={`${BTN} bg-lime-400 hover:bg-lime-300 text-slate-950`}>Lưu</button>
                          <button onClick={() => setEdit(null)} className={`${BTN} bg-white/[0.08] hover:bg-white/15`}>Hủy</button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button onClick={() => setEdit({ id: h.id, name: h.name, pin: "", expires: expiresToDay(h.expires), note: h.note })} disabled={busy} className={`${BTN} bg-white/[0.08] hover:bg-white/15`}><i className="fa-solid fa-pen mr-1.5"></i>Sửa / cấp lại PIN</button>
                        <button onClick={() => toggleLock(h)} disabled={busy} className={`${BTN} ${h.disabled ? "bg-lime-400/15 text-lime-300 hover:bg-lime-400/25" : "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"}`}>
                          <i className={`fa-solid ${h.disabled ? "fa-lock-open" : "fa-lock"} mr-1.5`}></i>{h.disabled ? "Mở khóa" : "Khóa"}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
