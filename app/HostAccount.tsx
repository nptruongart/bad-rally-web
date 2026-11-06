"use client";
// Tài khoản chủ sân (dùng chung cho 2 giao diện + trang lịch sử):
//  - Máy đã là chủ sân: đặt / đổi tên + PIN để đăng nhập ở máy khác; nếu đang đăng nhập bằng tên + PIN thì có nút thoát.
//  - Máy chưa là chủ sân: đăng nhập bằng tên + PIN → dùng lại đúng tài khoản chủ sân (quyền + lịch sử buổi chơi).
import { useState } from "react";
import { currentHostName, hostLogin, hostLogout, isHostAccount, isHostLoginSession, rememberedHostName, setHostCredentials } from "../lib/pb";

const IN = "w-full rounded-xl bg-[#0e1422] border border-slate-700 px-3 py-3 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-lime-400";
const pinOnly = (v: string) => v.replace(/\D/g, "").slice(0, 6);

export default function HostAccountDialog({ onClose, onChanged }: { onClose: () => void; onChanged: (isHost: boolean) => void }) {
  const host = isHostAccount();
  const viaLogin = host && isHostLoginSession();
  const saved = currentHostName();
  const [name, setName] = useState(saved || rememberedHostName());
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const submit = async () => {
    setError(""); setDone("");
    if (name.trim().length < 3) { setError("Nhập tên chủ sân (ít nhất 3 ký tự)."); return; }
    if (pin.length !== 6) { setError("Mã PIN gồm đúng 6 chữ số."); return; }
    if (host && pin !== pin2) { setError("Hai lần nhập PIN chưa giống nhau."); return; }
    setBusy(true);
    try {
      if (host) {
        const n = await setHostCredentials(name.trim(), pin);
        setDone(`Đã lưu. Ở máy khác, bấm "Đăng nhập chủ sân" và nhập tên "${n}" + PIN này.`);
        setPin(""); setPin2("");
      } else {
        await hostLogin(name.trim(), pin);
        onChanged(true); onClose();
      }
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const logout = async () => {
    if (!window.confirm("Thoát tài khoản chủ sân trên máy này? Máy sẽ quay về tài khoản riêng của nó.")) return;
    setBusy(true);
    try { await hostLogout(); onChanged(isHostAccount()); onClose(); }
    catch { setError("Không thoát được, thử lại."); }
    finally { setBusy(false); }
  };

  return (
    <div className="br-fade fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 [color-scheme:dark]" onClick={onClose}>
      <div className="br-sheet w-full max-w-sm rounded-t-[28px] sm:rounded-3xl bg-[#131a2b] border border-white/10 text-slate-100 px-5 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))] sm:pb-5" onClick={e => e.stopPropagation()}>
        <div className="w-10 h-1 rounded-full bg-slate-600 mx-auto mb-4 sm:hidden"></div>
        <div className="flex items-start gap-3 mb-4">
          <span className={`w-11 h-11 shrink-0 rounded-2xl inline-flex items-center justify-center text-lg ${host ? "bg-blue-500/15 text-blue-300" : "bg-lime-400/15 text-lime-300"}`}><i className={`fa-solid ${host ? "fa-user-shield" : "fa-right-to-bracket"}`}></i></span>
          <div className="flex-1 min-w-0">
            <h2 className="font-bold text-lg leading-tight">{host ? "Tài khoản chủ sân" : "Đăng nhập chủ sân"}</h2>
            <p className="text-sm text-slate-400 mt-0.5">
              {host
                ? (saved ? <>Tên đăng nhập: <span className="text-lime-300 font-semibold">{saved}</span></> : "Chưa đặt tên + PIN đăng nhập")
                : "Dùng tên + PIN chủ sân đã đặt ở máy cũ"}
            </p>
          </div>
          <button onClick={onClose} aria-label="Đóng" className="w-8 h-8 shrink-0 rounded-full bg-white/[0.08] inline-flex items-center justify-center"><i className="fa-solid fa-xmark"></i></button>
        </div>

        {host && (
          <p className="text-xs text-slate-400 bg-white/[0.04] rounded-xl px-3 py-2.5 mb-3 leading-relaxed">
            Đặt tên + PIN để mở app ở <b className="text-slate-200">máy khác, trình duyệt khác hoặc icon ngoài màn hình chính</b> mà vẫn là chủ sân và giữ <b className="text-slate-200">lịch sử buổi chơi</b>. Không chia sẻ PIN cho người khác.
          </p>
        )}

        <div className="space-y-2.5">
          <input className={IN} value={name} onChange={e => setName(e.target.value)} maxLength={30} placeholder="Tên chủ sân, VD: Sân Phú Thọ" autoComplete="username" />
          <input className={`${IN} tracking-[0.4em] text-center text-lg font-bold`} value={pin} onChange={e => setPin(pinOnly(e.target.value))} inputMode="numeric" type="password" placeholder={host ? "PIN mới (6 số)" : "Mã PIN (6 số)"} autoComplete={host ? "new-password" : "current-password"} />
          {host && <input className={`${IN} tracking-[0.4em] text-center text-lg font-bold`} value={pin2} onChange={e => setPin2(pinOnly(e.target.value))} inputMode="numeric" type="password" placeholder="Nhập lại PIN" autoComplete="new-password" />}
        </div>

        {error && <p className="mt-3 text-sm text-rose-300"><i className="fa-solid fa-circle-exclamation mr-1.5"></i>{error}</p>}
        {done && <p className="mt-3 text-sm text-lime-300"><i className="fa-solid fa-circle-check mr-1.5"></i>{done}</p>}

        <button onClick={submit} disabled={busy} className="mt-4 w-full rounded-full bg-lime-400 hover:bg-lime-300 text-slate-950 font-bold py-3.5 disabled:opacity-50">
          {busy ? "Đang xử lý…" : host ? (saved ? "Đổi tên / PIN" : "Lưu tên & PIN") : "Đăng nhập"}
        </button>
        {!host && <p className="text-xs text-slate-500 text-center mt-3">Chưa có tên + PIN? Trên máy chủ sân cũ mở &quot;Tài khoản chủ sân&quot; để tạo, hoặc quét lại mã QR chủ sân (khung đỏ).</p>}
        {viaLogin && <button onClick={logout} disabled={busy} className="mt-3 w-full text-sm font-semibold text-rose-300 hover:text-rose-200 py-1">Thoát tài khoản chủ sân trên máy này</button>}
      </div>
    </div>
  );
}
