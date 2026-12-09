"use client";
// Tính phí: danh sách các buổi đã tính (mới nhất trước) → bấm vào để sửa bảng phí; "Buổi mới" lấy lại người + khoản chi của buổi gần nhất.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { RecordModel } from "pocketbase";
import { pb, ensureAuth, isHostAccount, hostBlockedReason } from "../../lib/pb";
import { calcFee, cleanFee, dayText, dayVN, debtors, money, nextFee, settle, type FeeData } from "../../lib/fee";
import HostAccountDialog from "../HostAccount";
import FeeCalc from "./FeeCalc";

type Row = { id: string; title: string; day: string; data: FeeData };
type Meta = { title?: string; day?: string };
const toRow = (r: RecordModel): Row => ({ id: r.id, title: r.title || "", day: r.day || "", data: cleanFee(r.data) ?? nextFee(null) });
const byDay = (a: Row, b: Row) => b.day.localeCompare(a.day);
const label = (r: Row) => r.title || "Buổi cầu lông";
const HIST = "badRallyFee"; // đánh dấu mục lịch sử trình duyệt của bảng đang mở, để nút Back của máy quay về danh sách

function summary(fee: FeeData): string {
  const r = calcFee(fee);
  const people = r.rows.filter(x => x.attend).length;
  if (r.total === 0) return `${people} người · chưa nhập khoản chi`;
  const owing = debtors(r);
  return `${money(r.total)} · ${people} người · ${owing.filter(x => settle(fee, x).done).length}/${owing.length} đã chuyển`;
}

export default function FeeApp() {
  const [state, setState] = useState<"loading" | "notHost" | "error" | "ready">("loading");
  const [blocked, setBlocked] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [login, setLogin] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await ensureAuth();
        if (!isHostAccount()) { if (alive) { setBlocked(hostBlockedReason()); setState("notHost"); } return; }
        const list = await pb.collection("fees").getFullList({ sort: "-day,-created" });
        if (!alive) return;
        setRows(list.map(toRow)); setState("ready");
      } catch (e) { console.error(e); if (alive) setState("error"); }
    })();
    return () => { alive = false; };
  }, [reload]);

  // Tên buổi / ngày: sửa tới đâu hiện tới đó; các thay đổi đang chờ được gộp theo từng bảng rồi gửi sau 0,6 giây
  const pending = useRef(new Map<string, Meta>());
  const metaTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushMeta = () => {
    if (metaTimer.current) { clearTimeout(metaTimer.current); metaTimer.current = null; }
    const batch = [...pending.current]; pending.current = new Map();
    for (const [id, patch] of batch) {
      pb.collection("fees").update(id, patch).catch(e => { console.error(e); alert("Chưa lưu được tên / ngày của buổi, kiểm tra mạng rồi sửa lại."); });
    }
  };
  const flushMetaRef = useRef(flushMeta);
  useEffect(() => { flushMetaRef.current = flushMeta; });
  const setMeta = (id: string, patch: Meta) => {
    setRows(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r)));
    pending.current.set(id, { ...pending.current.get(id), ...patch });
    if (metaTimer.current) clearTimeout(metaTimer.current);
    metaTimer.current = setTimeout(() => flushMetaRef.current(), 600);
  };

  useEffect(() => {
    // Nút Back của máy / vuốt quay lại khi đang mở một bảng → về danh sách, không rời trang
    const onPop = () => { flushMetaRef.current(); setOpenId(null); };
    const onHide = () => { if (document.visibilityState === "hidden") flushMetaRef.current(); };
    window.addEventListener("popstate", onPop);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      flushMetaRef.current();
    };
  }, []);

  const openSheet = (id: string) => { window.history.pushState({ [HIST]: id }, ""); setOpenId(id); };
  const closeSheet = () => { if (window.history.state?.[HIST]) window.history.back(); else { flushMeta(); setOpenId(null); } };
  const open = rows.find(r => r.id === openId) || null;

  const create = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const latest = [...rows].sort(byDay)[0];
      const rec = await pb.collection("fees").create({ host: pb.authStore.record?.id, title: latest?.title || "", day: dayVN(Date.now()), data: nextFee(latest?.data ?? null) });
      setRows(rs => [toRow(rec), ...rs]); openSheet(rec.id);
    } catch (e) { console.error(e); alert("Không tạo được buổi mới, kiểm tra mạng rồi thử lại."); }
    finally { setBusy(false); }
  };
  // Cập nhật danh sách trước rồi mới gửi: quay ra rồi mở lại ngay vẫn thấy bản vừa sửa, kể cả khi mạng chậm
  const saveData = async (id: string, data: FeeData) => {
    setRows(rs => rs.map(r => (r.id === id ? { ...r, data } : r)));
    await pb.collection("fees").update(id, { data });
  };
  const remove = async (r: Row) => {
    if (!window.confirm(`Xóa bảng phí ${label(r)} ngày ${dayText(r.day)}? Không khôi phục được.`)) return;
    pending.current.delete(r.id);
    try { await pb.collection("fees").delete(r.id); closeSheet(); setRows(rs => rs.filter(x => x.id !== r.id)); }
    catch (e) { console.error(e); alert("Không xóa được, thử lại sau."); }
  };

  const IN = "mt-1 rounded-xl bg-[#131a2b] border border-slate-700 focus:border-lime-400 outline-none px-3 py-2.5 text-base text-slate-100";
  return (
    <div className="min-h-screen bg-[#0b0f1a] text-slate-100 overflow-x-clip">
      <div className="pointer-events-none fixed w-[480px] h-[480px] rounded-full bg-lime-500/10 blur-[110px] -top-48 -right-40"></div>
      <div className="relative max-w-2xl mx-auto px-4 pt-4 pb-16">
        <div className="flex items-center gap-3 mb-5">
          {open
            ? <button onClick={closeSheet} aria-label="Quay lại" className="w-10 h-10 shrink-0 rounded-full bg-white/[0.08] hover:bg-white/15 inline-flex items-center justify-center"><i className="fa-solid fa-arrow-left"></i></button>
            : <Link href="/" aria-label="Trang chủ" className="w-10 h-10 shrink-0 rounded-full bg-white/[0.08] hover:bg-white/15 inline-flex items-center justify-center"><i className="fa-solid fa-arrow-left"></i></Link>}
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold truncate">{open ? label(open) : "Tính phí"}</h1>
            <p className="text-xs text-slate-400">{open ? `Ngày ${dayText(open.day)}` : "Chia tiền sân, cầu, nước cho từng buổi"}</p>
          </div>
          {open && <button onClick={() => remove(open)} aria-label="Xóa bảng phí này" className="w-10 h-10 shrink-0 rounded-full bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"><i className="fa-solid fa-trash-can text-sm"></i></button>}
        </div>

        {state === "loading" && <div className="space-y-2.5">{[0, 1, 2].map(i => <div key={i} className="h-20 rounded-2xl bg-white/[0.04] animate-pulse"></div>)}</div>}
        {state === "notHost" && (blocked
          ? <Empty icon="fa-lock" title={blocked} text="Các bảng phí cũ vẫn được giữ trên máy chủ. Nhờ người quản lý mở khóa hoặc gia hạn là dùng lại được." />
          : <>
            <Empty icon="fa-lock" title="Chỉ chủ sân mới dùng được Tính phí" text="Máy này chưa là chủ sân. Đăng nhập bằng tên + PIN chủ sân để dùng." />
            <button onClick={() => setLogin(true)} className="mt-3 w-full rounded-full bg-lime-400 hover:bg-lime-300 text-slate-950 font-bold py-3.5"><i className="fa-solid fa-right-to-bracket mr-2"></i>Đăng nhập chủ sân</button>
          </>
        )}
        {login && <HostAccountDialog onClose={() => setLogin(false)} onChanged={h => { if (h) { setState("loading"); setReload(r => r + 1); } }} />}
        {state === "error" && <Empty icon="fa-wifi" title="Không tải được dữ liệu" text="Kiểm tra mạng rồi mở lại trang." />}

        {/* DANH SÁCH BUỔI */}
        {state === "ready" && !open && (
          <div className="space-y-2.5">
            <button onClick={create} disabled={busy} className="w-full rounded-full bg-lime-400 hover:bg-lime-300 disabled:opacity-60 text-slate-950 font-bold py-3.5"><i className="fa-solid fa-plus mr-2"></i>Tính phí buổi mới</button>
            {rows.length === 0 && <Empty icon="fa-sack-dollar" title="Chưa có buổi nào" text="Bấm nút ở trên, nhập tên người chơi và các khoản chi. Buổi sau app tự nhớ danh sách người." />}
            {rows.length > 0 && <p className="text-[11px] text-slate-500 px-1">Buổi mới lấy lại danh sách người và các khoản chi của buổi gần nhất.</p>}
            {[...rows].sort(byDay).map((r, i) => (
              <button key={r.id} onClick={() => openSheet(r.id)} style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }} className="br-rise w-full text-left rounded-2xl bg-[#131a2b] border border-slate-800 hover:border-slate-600 p-4 flex items-center gap-3 transition">
                <div className="w-12 shrink-0 text-center">
                  <div className="text-xl font-bold leading-none tabular-nums">{r.day.slice(8, 10)}</div>
                  <div className="text-[11px] text-slate-500 mt-1">th {r.day.slice(5, 7)}</div>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold truncate">{label(r)}</div>
                  <div className="text-xs text-slate-400 mt-0.5 truncate">{summary(r.data)}</div>
                </div>
                <i className="fa-solid fa-chevron-right text-xs text-slate-600"></i>
              </button>
            ))}
          </div>
        )}

        {/* MỘT BUỔI */}
        {open && (
          <div className="br-fade space-y-4">
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <label className="text-[11px] text-slate-500">Tên buổi / tên nhóm
                <input value={open.title} onChange={e => setMeta(open.id, { title: e.target.value.slice(0, 60) })} placeholder="Buổi cầu lông" className={`${IN} w-full`} />
              </label>
              <label className="text-[11px] text-slate-500">Ngày chơi
                <input type="date" value={open.day} onChange={e => { if (e.target.value) setMeta(open.id, { day: e.target.value }); }} className={`${IN} block [color-scheme:dark]`} />
              </label>
            </div>
            <FeeCalc key={open.id} title={label(open)} date={dayText(open.day)} initial={open.data} onSave={data => saveData(open.id, data)} />
          </div>
        )}
      </div>
    </div>
  );
}

function Empty({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="rounded-3xl bg-[#131a2b] border border-slate-800 py-12 px-6 text-center">
      <div className="w-14 h-14 rounded-full bg-white/[0.06] text-slate-400 inline-flex items-center justify-center text-xl mb-3"><i className={`fa-solid ${icon}`}></i></div>
      <div className="font-semibold">{title}</div>
      <p className="text-sm text-slate-400 mt-1">{text}</p>
    </div>
  );
}
