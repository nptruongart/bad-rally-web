"use client";
// Tài khoản chủ sân (dùng chung cho 2 giao diện + trang lịch sử). Tên + PIN do quản lý cấp ở trang /quan-ly.
//  - Máy chưa đăng nhập: nhập tên + PIN được cấp → dùng tài khoản chủ sân đó (quyền + lịch sử buổi chơi).
//  - Máy đang đăng nhập: xem tên, tự đổi PIN (phải biết PIN đang dùng), thoát.
//  - Máy được cấp quyền kiểu cũ (mã QR, chưa có tên): chỉ hiện mã máy để quản lý cấp tên + PIN.
import { useState } from "react";
import { pb, changeHostPin, currentHostName, hostBlockedReason, hostLogin, hostLogout, isHostAccount, isHostLoginSession, kickedHostName, rememberedHostName } from "../lib/pb";

const IN = "w-full rounded-xl bg-[#0e1422] border border-slate-700 px-3 py-3 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-lime-400";
const PIN_IN = `${IN} tracking-[0.4em] text-center text-lg font-bold`;
const pinOnly = (v: string) => v.replace(/\D/g, "").slice(0, 6);

export default function HostAccountDialog({ onClose, onChanged }: { onClose: () => void; onChanged: (isHost: boolean) => void }) {
  const host = isHostAccount();
  const saved = currentHostName();
  const legacy = host && !saved;              // quyền kiểu cũ: chưa có tên + PIN
  const blocked = hostBlockedReason();        // đang đăng nhập tài khoản đã bị khóa / hết hạn
  const canLogout = isHostLoginSession() && (host || !!blocked);
  const kicked = !host && !blocked ? kickedHostName() : ""; // tài khoản vừa bị thoát khỏi máy này
  const [name, setName] = useState(rememberedHostName());
  const [current, setCurrent] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const submit = async () => {
    setError(""); setDone("");
    if (host) {
      if (current.length !== 6 || pin.length !== 6) { setError("Mã PIN gồm đúng 6 chữ số."); return; }
      if (pin !== pin2) { setError("Hai lần nhập PIN mới chưa giống nhau."); return; }
    } else {
      if (name.trim().length < 3) { setError("Nhập tên chủ sân (ít nhất 3 ký tự)."); return; }
      if (pin.length !== 6) { setError("Mã PIN gồm đúng 6 chữ số."); return; }
    }
    setBusy(true);
    try {
      if (host) {
        await changeHostPin(current, pin);
        setDone("Đã đổi PIN. Lần đăng nhập sau dùng PIN mới.");
        setCurrent(""); setPin(""); setPin2("");
      } else {
        await hostLogin(name.trim(), pin);
        onChanged(true); onClose();
      }
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const logout = async () => {
    if (!window.confirm("Thoát tài khoản chủ sân trên máy này?")) return;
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
                ? (saved ? <>Đang dùng: <span className="text-lime-300 font-semibold">{saved}</span></> : "Quyền chủ sân kiểu cũ")
                : "Nhập tên + PIN chủ sân được cấp"}
            </p>
          </div>
          <button onClick={onClose} aria-label="Đóng" className="w-8 h-8 shrink-0 rounded-full bg-white/[0.08] inline-flex items-center justify-center"><i className="fa-solid fa-xmark"></i></button>
        </div>

        {blocked && (
          <p className="text-sm text-amber-200 bg-amber-400/10 border border-amber-400/20 rounded-xl px-3 py-2.5 mb-3 leading-relaxed">
            <i className="fa-solid fa-lock mr-1.5"></i>{blocked} Liên hệ quản lý Bad Rally.
          </p>
        )}

        {kicked && (
          <p className="text-sm text-amber-200 bg-amber-400/10 border border-amber-400/20 rounded-xl px-3 py-2.5 mb-3 leading-relaxed">
            <i className="fa-solid fa-right-from-bracket mr-1.5"></i>Tài khoản <b>{kicked}</b> đã bị thoát khỏi máy này (PIN vừa đổi hoặc tài khoản bị khóa). Đăng nhập lại bằng PIN mới.
          </p>
        )}

        {legacy ? (
          <p className="text-sm text-slate-300 bg-white/[0.04] rounded-xl px-3 py-3 leading-relaxed">
            Máy này được cấp quyền chủ sân bằng mã QR kiểu cũ nên chưa có tên + PIN. Nhờ quản lý Bad Rally cấp tên + PIN để dùng trên máy khác và trên icon ngoài màn hình chính.
            <span className="block mt-2 text-xs text-slate-400">Mã máy để báo quản lý: <b className="text-slate-100 font-mono select-all">{pb.authStore.record?.id}</b></span>
          </p>
        ) : (
          <>
            <div className="space-y-2.5">
              {host
                ? <input className={PIN_IN} value={current} onChange={e => setCurrent(pinOnly(e.target.value))} inputMode="numeric" type="password" placeholder="PIN đang dùng" autoComplete="current-password" />
                : <input className={IN} value={name} onChange={e => setName(e.target.value)} maxLength={30} placeholder="Tên chủ sân" autoComplete="username" />}
              <input className={PIN_IN} value={pin} onChange={e => setPin(pinOnly(e.target.value))} inputMode="numeric" type="password" placeholder={host ? "PIN mới (6 số)" : "Mã PIN (6 số)"} autoComplete={host ? "new-password" : "current-password"} />
              {host && <input className={PIN_IN} value={pin2} onChange={e => setPin2(pinOnly(e.target.value))} inputMode="numeric" type="password" placeholder="Nhập lại PIN mới" autoComplete="new-password" />}
            </div>

            {error && <p className="mt-3 text-sm text-rose-300"><i className="fa-solid fa-circle-exclamation mr-1.5"></i>{error}</p>}
            {done && <p className="mt-3 text-sm text-lime-300"><i className="fa-solid fa-circle-check mr-1.5"></i>{done}</p>}

            <button onClick={submit} disabled={busy} className="mt-4 w-full rounded-full bg-lime-400 hover:bg-lime-300 text-slate-950 font-bold py-3.5 disabled:opacity-50">
              {busy ? "Đang xử lý…" : host ? "Đổi PIN" : "Đăng nhập"}
            </button>
            {!host && <p className="text-xs text-slate-500 text-center mt-3">Chưa có tài khoản hoặc quên PIN? Liên hệ quản lý Bad Rally để được cấp.</p>}
          </>
        )}
        {canLogout && <button onClick={logout} disabled={busy} className="mt-3 w-full text-sm font-semibold text-rose-300 hover:text-rose-200 py-1">Thoát tài khoản chủ sân trên máy này</button>}
      </div>
    </div>
  );
}
