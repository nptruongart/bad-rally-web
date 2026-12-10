"use client";
// Bảng tính phí một buổi: chọn người tham gia, nhập các khoản chi, app chia tiền, hiện QR chuyển khoản và đánh dấu ai đã trả.
// Tự lưu sau mỗi thay đổi. Tài khoản nhận tiền chỉ lưu trên máy này.
import { useEffect, useRef, useState } from "react";
import QrCode from "../QrCode";
import { addMember, calcFee, debtors, feeText, money, removeMember, settle, METHOD_LABEL, MAX_AMOUNT, MAX_EXPENSES, MAX_MEMBERS, type FeeData, type FeeExpense, type FeeMember, type FeeMethod } from "../../lib/fee";
import { BANKS, plainNote, validAccount, vietQrPayload } from "../../lib/vietqr";

type Bank = { bin: string; account: string; holder: string };
const BANK_KEY = "badRallyBank";
const loadBank = (): Bank | null => {
  try {
    const b = JSON.parse(localStorage.getItem(BANK_KEY) || "null");
    return b && BANKS.some(x => x.bin === b.bin) && validAccount(String(b.account)) ? { bin: b.bin, account: String(b.account), holder: String(b.holder || "").slice(0, 40) } : null;
  } catch { return null; }
};

// Ô nhập dùng cỡ chữ 16px: nhỏ hơn thì Safari trên iPhone tự phóng to trang mỗi lần chạm vào ô
const IN = "w-full rounded-xl bg-[#0b0f1a] border border-slate-700 focus:border-lime-400 outline-none px-3 py-2.5 text-base";
const CARD = "rounded-2xl bg-[#131a2b] border border-slate-800";
const H2 = "text-sm font-semibold uppercase tracking-wider text-slate-500 mb-2";

export default function FeeCalc({ title, date, initial, onSave }: {
  title: string; date: string; initial: FeeData; onSave: (fee: FeeData) => Promise<void>;
}) {
  const [data, setData] = useState<FeeData>(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [bank, setBank] = useState<Bank | null>(loadBank);
  const [bankForm, setBankForm] = useState<Bank | null>(null);
  const [qr, setQr] = useState<{ title: string; amount: number; note: string } | null>(null);
  const [newName, setNewName] = useState("");
  const [copied, setCopied] = useState(false);

  // Tự lưu: gom các thay đổi trong 0,7 giây, lưu lần lượt để bản mới nhất luôn là bản cuối.
  // dirty: còn thay đổi chưa lên máy chủ (đang chờ, đang gửi, hoặc gửi lỗi) → rời bảng / ẩn app thì gửi nốt.
  const latest = useRef(data);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const saveRef = useRef(onSave);
  const alive = useRef(true);
  useEffect(() => { saveRef.current = onSave; }, [onSave]);
  const flush = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const snapshot = latest.current;
    chain.current = chain.current.then(async () => {
      if (latest.current !== snapshot) return; // đã có bản mới hơn xếp hàng phía sau
      try {
        await saveRef.current(snapshot);
        if (latest.current === snapshot) { dirty.current = false; if (alive.current) setStatus("saved"); }
      } catch (e) {
        console.error(e);
        if (alive.current) setStatus("error");
        else alert("Thay đổi cuối cùng của bảng phí chưa lưu được (mất mạng?). Mở lại bảng đó và sửa lại giúp nhé.");
      }
    });
  };
  const flushRef = useRef(flush);
  useEffect(() => { flushRef.current = flush; });
  useEffect(() => {
    alive.current = true;
    // Ẩn app / đóng tab trong lúc còn thay đổi đang chờ → gửi ngay, không đợi hết 0,7 giây
    const onHide = () => { if (document.visibilityState === "hidden" && timer.current) flushRef.current(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      alive.current = false;
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      if (dirty.current) flushRef.current(); // rời bảng khi còn thay đổi chưa lưu → lưu nốt
    };
  }, []);

  const change = (next: FeeData) => {
    if (next === data) return;
    latest.current = next; dirty.current = true; setData(next); setStatus("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; flush(); }, 700);
  };
  const setMember = (id: number, patch: Partial<FeeMember>) => change({ ...data, members: data.members.map(m => (m.id === id ? { ...m, ...patch } : m)) });
  const setExpense = (i: number, patch: Partial<FeeExpense>) => change({ ...data, expenses: data.expenses.map((e, j) => (j === i ? { ...e, ...patch } : e)) });

  const attending = data.members.filter(m => m.attend);
  const res = calcFee(data);
  const nameOf = (id: number) => data.members.find(m => m.id === id)?.name ?? "?";
  const owing = debtors(res);
  const doneCount = owing.filter(r => settle(data, r).done).length;
  const leftTotal = owing.reduce((s, r) => s + settle(data, r).left, 0);

  const add = () => { const next = addMember(data, newName); if (next !== data) { change(next); setNewName(""); } };
  // Bấm tích: chưa đủ → ghi nhận đã chuyển đủ số đang nợ; đã đủ → bỏ tích
  const togglePaid = (id: number, owed: number, done: boolean) => change({ ...data, paid: [...data.paid.filter(p => p.id !== id), ...(done ? [] : [{ id, amount: owed }])] });
  const copy = async () => {
    const txt = feeText(title, date, data, res);
    try { await navigator.clipboard.writeText(txt); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch { window.prompt("Sao chép đoạn này:", txt); }
  };
  const saveBank = () => {
    if (!bankForm) return;
    const b = { bin: bankForm.bin, account: bankForm.account.trim(), holder: bankForm.holder.trim().slice(0, 40) };
    if (!validAccount(b.account)) { alert("Số tài khoản chỉ gồm 4–19 chữ và số, không có khoảng trắng."); return; }
    try { localStorage.setItem(BANK_KEY, JSON.stringify(b)); } catch { /* bộ nhớ bị chặn: vẫn dùng trong lần mở này */ }
    setBank(b); setBankForm(null);
  };
  const removeBank = () => { try { localStorage.removeItem(BANK_KEY); } catch { /* bỏ qua */ } setBank(null); setBankForm(null); };

  return (
    <div className="space-y-4">
      <div className="flex justify-end h-4 -mb-2">
        <span role="status" className={`text-[11px] ${status === "error" ? "text-rose-300" : "text-slate-500"}`}>
          {status === "saving" && "Đang lưu…"}{status === "saved" && <><i className="fa-solid fa-check mr-1"></i>Đã lưu</>}
          {status === "error" && <button onClick={flush} className="underline">Chưa lưu được, bấm để thử lại</button>}
        </span>
      </div>

      {/* NGƯỜI THAM GIA */}
      <section>
        <h3 className={H2}>Người tham gia ({attending.length})</h3>
        <div className={`${CARD} divide-y divide-white/[0.05]`}>
          {data.members.length === 0 && <p className="px-4 py-4 text-sm text-slate-500">Chưa có ai. Thêm tên ở ô bên dưới, buổi sau app tự nhớ danh sách.</p>}
          {data.members.map(m => (
            <div key={m.id} className="flex items-center gap-2 px-3 py-2">
              <button role="checkbox" aria-checked={m.attend} aria-label={`${m.name} tham gia`} onClick={() => setMember(m.id, { attend: !m.attend })}
                className={`w-7 h-7 shrink-0 rounded-lg inline-flex items-center justify-center text-xs ${m.attend ? "bg-lime-400 text-slate-950" : "bg-white/[0.06] text-transparent"}`}><i className="fa-solid fa-check"></i></button>
              <span className={`flex-1 min-w-0 truncate text-sm ${m.attend ? "font-semibold" : "text-slate-500 line-through"}`}>{m.name}</span>
              {m.attend && <>
                <div className="flex items-center rounded-full bg-white/[0.06]">
                  <button aria-label={`Giảm giờ chơi của ${m.name}`} onClick={() => setMember(m.id, { hours: Math.max(0, m.hours - 0.5) })} className="w-8 h-8 rounded-full hover:bg-white/10 font-bold">−</button>
                  <span className="w-11 text-center text-xs tabular-nums">{m.hours} giờ</span>
                  <button aria-label={`Tăng giờ chơi của ${m.name}`} onClick={() => setMember(m.id, { hours: Math.min(24, m.hours + 0.5) })} className="w-8 h-8 rounded-full hover:bg-white/10 font-bold">+</button>
                </div>
                <button role="switch" aria-checked={m.water} aria-label={`${m.name} uống nước`} title="Uống nước" onClick={() => setMember(m.id, { water: !m.water })}
                  className={`w-8 h-8 shrink-0 rounded-full inline-flex items-center justify-center text-xs ${m.water ? "bg-sky-400 text-slate-950" : "bg-white/[0.06] text-slate-500"}`}><i className="fa-solid fa-bottle-water"></i></button>
              </>}
              {!m.attend && <button aria-label={`Xóa ${m.name} khỏi danh sách`} onClick={() => change(removeMember(data, m.id))} className="w-8 h-8 shrink-0 rounded-full bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 text-xs"><i className="fa-solid fa-trash-can"></i></button>}
            </div>
          ))}
          {data.members.length < MAX_MEMBERS && (
            <div className="flex gap-2 p-3">
              <input value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === "Enter") add(); }} maxLength={40} placeholder="Tên người chơi" aria-label="Tên người thêm" className={IN} />
              <button onClick={add} disabled={!newName.trim()} className="shrink-0 rounded-xl bg-white/[0.08] hover:bg-white/15 disabled:opacity-40 px-4 text-sm font-semibold">Thêm</button>
            </div>
          )}
        </div>
        <p className="text-[11px] text-slate-500 mt-1.5">Bỏ dấu tích nếu người đó vắng buổi này (bỏ tích rồi mới xóa hẳn được). Nút chai nước: người có uống nước.</p>
      </section>

      {/* KHOẢN CHI */}
      <section>
        <h3 className={H2}>Khoản chi</h3>
        <div className="space-y-2">
          {data.expenses.map((e, i) => (
            <div key={i} className={`${CARD} p-3 space-y-2`}>
              <div className="flex gap-2">
                <input value={e.title} onChange={ev => setExpense(i, { title: ev.target.value.slice(0, 40) })} placeholder="Tên khoản chi" aria-label="Tên khoản chi" className={IN} />
                <button onClick={() => change({ ...data, expenses: data.expenses.filter((_, j) => j !== i) })} aria-label={`Xóa khoản ${e.title}`} className="w-10 shrink-0 rounded-xl bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"><i className="fa-solid fa-trash-can text-xs"></i></button>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input type="number" inputMode="decimal" min={0} step="any" value={e.amount ? e.amount / 1000 : ""} placeholder="0" aria-label={`Số tiền ${e.title} (nghìn đồng)`}
                    onChange={ev => { const v = parseFloat(ev.target.value); setExpense(i, { amount: Number.isFinite(v) && v > 0 ? Math.min(MAX_AMOUNT, Math.round(v * 1000)) : 0 }); }} className={`${IN} pr-16 tabular-nums`} />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500 pointer-events-none">nghìn đ</span>
                </div>
                <span className="w-24 shrink-0 text-right text-sm font-semibold tabular-nums text-lime-300">{money(e.amount)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] text-slate-500">Cách chia
                  <select value={e.method} onChange={ev => setExpense(i, { method: ev.target.value as FeeMethod })} className={`${IN} mt-1 cursor-pointer`}>
                    {(Object.keys(METHOD_LABEL) as FeeMethod[]).map(k => <option key={k} value={k}>{METHOD_LABEL[k]}</option>)}
                  </select>
                </label>
                <label className="text-[11px] text-slate-500">Người đã trả khoản này
                  <select value={data.members.some(m => m.id === e.payer) ? e.payer : res.collector} onChange={ev => setExpense(i, { payer: Number(ev.target.value) })} className={`${IN} mt-1 cursor-pointer`}>
                    {data.members.map(m => <option key={m.id} value={m.id}>{m.name}{m.attend ? "" : " (vắng)"}</option>)}
                  </select>
                </label>
              </div>
              {e.method === "pick" && (
                <div className="flex flex-wrap gap-1.5">
                  {attending.map(m => {
                    const on = e.picked.includes(m.id);
                    return <button key={m.id} role="checkbox" aria-checked={on} onClick={() => setExpense(i, { picked: on ? e.picked.filter(x => x !== m.id) : [...e.picked, m.id] })}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold ${on ? "bg-lime-400 text-slate-950" : "bg-white/[0.06] text-slate-400"}`}>{m.name}</button>;
                  })}
                </div>
              )}
              {res.unassigned.includes(i) && <p className="text-xs text-amber-300"><i className="fa-solid fa-triangle-exclamation mr-1"></i>Chưa có ai chịu khoản này nên chưa tính vào tổng.</p>}
            </div>
          ))}
          {data.expenses.length < MAX_EXPENSES && (
            <button onClick={() => change({ ...data, expenses: [...data.expenses, { title: "", payer: res.collector >= 0 ? res.collector : (data.members[0]?.id ?? 0), amount: 0, method: "equal", picked: [] }] })}
              className="w-full rounded-2xl border border-dashed border-slate-700 hover:border-slate-500 text-slate-400 py-3 text-sm"><i className="fa-solid fa-plus mr-2"></i>Thêm khoản chi</button>
          )}
        </div>
        <p className="text-[11px] text-slate-500 mt-1.5">Nhập theo nghìn đồng: 320 = 320.000 đ.</p>
      </section>

      {/* KẾT QUẢ */}
      <section>
        <h3 className={H2}>Mỗi người góp</h3>
        {res.rows.length === 0 ? <p className={`${CARD} px-4 py-5 text-sm text-slate-500`}>Chọn ít nhất một người tham gia.</p> : <>
          <div className="grid grid-cols-2 gap-2 mb-2">
            <div className={`${CARD} px-3 py-2.5`}><div className="text-lg font-bold leading-tight tabular-nums">{money(res.total)}</div><div className="text-[11px] text-slate-500">tổng chi · {attending.length} người</div></div>
            <label className={`${CARD} px-3 py-2 text-[11px] text-slate-500`}>Người thu tiền
              <select value={res.collector} onChange={e => change({ ...data, collector: Number(e.target.value) })} className="block w-full bg-transparent text-base font-bold text-slate-100 outline-none cursor-pointer mt-0.5">
                {attending.map(m => <option key={m.id} value={m.id} className="bg-[#131a2b]">{m.name}</option>)}
              </select>
            </label>
          </div>
          <div className={`${CARD} divide-y divide-white/[0.05]`}>
            {res.rows.map(r => {
              const isCollector = r.id === res.collector, s = settle(data, r), owes = !isCollector && r.balance < 0;
              return (
                <div key={r.id} className="flex items-center gap-2 px-3 py-2.5">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold truncate text-sm">{r.name}{isCollector && <span className="ml-2 text-[10px] font-semibold rounded-full bg-lime-400/15 text-lime-300 px-2 py-0.5">thu tiền</span>}</div>
                    <div className={`text-[11px] ${owes && s.sent > 0 && !s.done ? "text-amber-300" : "text-slate-500"}`}>
                      {isCollector ? (res.roundingDiff > 0 ? `gồm ${money(res.roundingDiff)} phần lẻ làm tròn` : res.roundingDiff < 0 ? `đã trừ ${money(-res.roundingDiff)} do làm tròn` : "phần của người thu tiền")
                        : !r.attend ? `vắng · đã ứng ${money(r.paidOut)} · nhận lại ${money(r.balance)}`
                        : !owes ? (r.paidOut > 0 ? `đã ứng ${money(r.paidOut)} · ${r.balance > 0 ? `nhận lại ${money(r.balance)}` : "đã đủ"}` : "không phải góp")
                        : `${r.paidOut > 0 ? `đã ứng ${money(r.paidOut)} · chuyển thêm ${money(s.owed)} · ` : ""}${s.done ? "đã chuyển" : s.sent > 0 ? `đã chuyển ${money(s.sent)}, còn thiếu ${money(s.left)}` : "chưa chuyển"}`}
                    </div>
                  </div>
                  <span className={`font-bold tabular-nums ${s.done ? "text-slate-500 line-through" : "text-lime-300"}`}>{money(r.due)}</span>
                  {owes ? <>
                    <button onClick={() => (bank ? setQr({ title: r.name, amount: s.left || s.owed, note: `${title} ${date} ${r.name}` }) : setBankForm({ bin: BANKS[0].bin, account: "", holder: "" }))} aria-label={`QR chuyển khoản cho ${r.name}`} className="w-9 h-9 shrink-0 rounded-full bg-white/[0.06] hover:bg-white/15 text-slate-300"><i className="fa-solid fa-qrcode text-xs"></i></button>
                    <button role="checkbox" aria-checked={s.done} aria-label={`${r.name} đã chuyển tiền`} onClick={() => togglePaid(r.id, s.owed, s.done)} className={`w-9 h-9 shrink-0 rounded-full inline-flex items-center justify-center text-xs ${s.done ? "bg-lime-400 text-slate-950" : "bg-white/[0.06] text-slate-500 hover:bg-white/15"}`}><i className="fa-solid fa-check"></i></button>
                  </> : <span className="w-[80px] shrink-0"></span>}
                </div>
              );
            })}
          </div>
          {owing.length > 0 && <p className="text-xs text-slate-400 mt-2">Đã chuyển đủ: <b className="text-slate-200">{doneCount}/{owing.length}</b> người · còn thiếu <b className="text-slate-200">{money(leftTotal)}</b></p>}
          {res.transfers.filter(t => t.from === res.collector).map(t => <p key={t.to} className="text-xs text-sky-300 mt-1"><i className="fa-solid fa-rotate-left mr-1"></i>{nameOf(res.collector)} trả lại {nameOf(t.to)} {money(t.amount)} (đã ứng nhiều hơn phần phải góp).</p>)}
          {res.unassigned.length > 0 && <p className="text-xs text-amber-300 mt-1"><i className="fa-solid fa-triangle-exclamation mr-1"></i>Chưa tính: {res.unassigned.map(i => data.expenses[i]?.title || "khoản chưa đặt tên").join(", ")} (chưa có ai chịu).</p>}
          <p className="text-[11px] text-slate-500 mt-1.5">Mỗi người làm tròn đến nghìn đồng gần nhất (từ 500 đ thì lên), phần chênh dồn cho người thu tiền.</p>
        </>}
      </section>

      <div className="flex gap-2">
        <button onClick={copy} disabled={res.rows.length === 0} className="flex-1 rounded-full bg-lime-400 hover:bg-lime-300 disabled:opacity-40 text-slate-950 font-semibold py-3"><i className={`fa-solid ${copied ? "fa-check" : "fa-copy"} mr-2`}></i>{copied ? "Đã sao chép" : "Sao chép bảng phí gửi Zalo"}</button>
        {bank && <button onClick={() => setQr({ title: "Mã chung (tự nhập số tiền)", amount: 0, note: "" })} aria-label="QR chung không có số tiền" className="w-12 rounded-full bg-white/[0.08] hover:bg-white/15"><i className="fa-solid fa-qrcode"></i></button>}
      </div>
      <button onClick={() => setBankForm(bank ?? { bin: BANKS[0].bin, account: "", holder: "" })} className="w-full text-left rounded-2xl bg-white/[0.04] hover:bg-white/[0.07] px-4 py-3 text-sm">
        <i className="fa-solid fa-building-columns text-slate-400 mr-2"></i>
        {bank ? <>Nhận tiền: <b>{BANKS.find(b => b.bin === bank.bin)?.name}</b> · {bank.account}{bank.holder && ` · ${bank.holder}`}<span className="text-slate-500"> (bấm để sửa)</span></> : "Nhập tài khoản nhận tiền để có mã QR chuyển khoản"}
      </button>

      {/* TÀI KHOẢN NHẬN TIỀN */}
      {bankForm && (
        <Sheet title="Tài khoản nhận tiền" onClose={() => setBankForm(null)}>
          <label className="block text-xs text-slate-400">Ngân hàng
            <select value={bankForm.bin} onChange={e => setBankForm({ ...bankForm, bin: e.target.value })} className={`${IN} mt-1 cursor-pointer`}>
              {BANKS.map(b => <option key={b.bin} value={b.bin}>{b.name}</option>)}
            </select>
          </label>
          <label className="block text-xs text-slate-400">Số tài khoản
            <input value={bankForm.account} onChange={e => setBankForm({ ...bankForm, account: e.target.value.replace(/\s/g, "") })} inputMode="text" autoCapitalize="characters" autoComplete="off" maxLength={19} className={`${IN} mt-1 tabular-nums`} />
          </label>
          <label className="block text-xs text-slate-400">Tên chủ tài khoản (để người chuyển đối chiếu)
            <input value={bankForm.holder} onChange={e => setBankForm({ ...bankForm, holder: e.target.value })} maxLength={40} autoComplete="off" className={`${IN} mt-1`} />
          </label>
          <p className="text-[11px] text-slate-500">Chỉ lưu trên máy này, không gửi lên máy chủ. Mã QR tạo ngay trên máy.</p>
          <div className="flex gap-2">
            <button onClick={saveBank} className="flex-1 rounded-full bg-lime-400 hover:bg-lime-300 text-slate-950 font-bold py-3">Lưu</button>
            {bank && <button onClick={removeBank} className="rounded-full bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 px-5">Xóa</button>}
          </div>
        </Sheet>
      )}

      {/* MÃ QR */}
      {qr && bank && (
        <Sheet title={qr.title} onClose={() => setQr(null)}>
          <div className="flex justify-center"><div className="rounded-2xl bg-white p-3"><QrCode value={vietQrPayload({ bin: bank.bin, account: bank.account, amount: qr.amount, note: qr.note })} size={232} /></div></div>
          <div className="text-center space-y-0.5">
            {qr.amount > 0 && <div className="text-2xl font-bold tabular-nums text-lime-300">{money(qr.amount)}</div>}
            <div className="text-sm font-semibold">{BANKS.find(b => b.bin === bank.bin)?.name} · {bank.account}</div>
            {bank.holder && <div className="text-sm text-slate-300">{bank.holder}</div>}
            {qr.amount > 0 && <div className="text-xs text-slate-500">Nội dung: {plainNote(qr.note)}</div>}
          </div>
          <p className="text-[11px] text-slate-500 text-center">Quét bằng app ngân hàng. Kiểm tra đúng tên người nhận trước khi chuyển.</p>
        </Sheet>
      )}
    </div>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-3" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()} className="br-rise w-full max-w-sm rounded-3xl bg-[#131a2b] border border-slate-700 p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-bold truncate">{title}</h3>
          <button onClick={onClose} aria-label="Đóng" className="w-9 h-9 shrink-0 rounded-full bg-white/[0.08] hover:bg-white/15"><i className="fa-solid fa-xmark"></i></button>
        </div>
        {children}
      </div>
    </div>
  );
}
