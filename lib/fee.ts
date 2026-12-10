// Tính phí một buổi chơi: chia các khoản chi (sân, cầu, nước...) cho người tham gia, làm tròn đến nghìn đồng gần nhất,
// phần chênh dồn cho người thu tiền. Mỗi buổi là một bản ghi fees (trang /tinh-phi).

export type FeeMethod = 'hours' | 'equal' | 'water' | 'pick'; // theo giờ chơi | chia đều | người uống nước | chỉ định
export interface FeeMember { id: number; name: string; attend: boolean; hours: number; water: boolean }
export interface FeeExpense { title: string; payer: number; amount: number; method: FeeMethod; picked: number[] } // payer: id người đã ứng tiền
export interface FeePaid { id: number; amount: number } // người này đã chuyển cho người thu tiền bao nhiêu
export interface FeeData { members: FeeMember[]; expenses: FeeExpense[]; collector: number; paid: FeePaid[] }

// attend = false: người vắng nhưng đã ứng tiền một khoản (không phải góp, chỉ nhận lại)
export interface FeeRow { id: number; name: string; attend: boolean; due: number; paidOut: number; balance: number } // balance = đã ứng − phải góp
export interface FeeTransfer { from: number; to: number; amount: number }
export interface FeeResult {
  total: number; collector: number; roundingDiff: number;
  rows: FeeRow[]; transfers: FeeTransfer[]; unassigned: number[]; // unassigned: vị trí các khoản không có ai chịu, bị bỏ ra
}

export const METHOD_LABEL: Record<FeeMethod, string> = { hours: 'Theo giờ chơi', equal: 'Chia đều', water: 'Người uống nước', pick: 'Chỉ định' };
export const MAX_AMOUNT = 1_000_000_000;
export const MAX_MEMBERS = 60;
export const MAX_EXPENSES = 20;
const DEFAULT_HOURS = 2;

export const money = (n: number) => `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} đ`;

export function defaultFee(names: string[], hours: number): FeeData {
  return {
    members: names.slice(0, MAX_MEMBERS).map((name, id) => ({ id, name, attend: true, hours, water: false })),
    expenses: [
      { title: 'Phí sân', payer: 0, amount: 0, method: 'hours', picked: [] },
      { title: 'Phí cầu', payer: 0, amount: 0, method: 'equal', picked: [] },
      { title: 'Nước uống', payer: 0, amount: 0, method: 'water', picked: [] },
    ],
    collector: 0, paid: [],
  };
}

// Trọng số chia của một khoản cho từng người tham gia (0 = không chịu khoản này)
function weights(e: FeeExpense, attending: FeeMember[]): number[] {
  switch (e.method) {
    case 'hours': return attending.map(m => Math.max(0, m.hours));
    case 'water': return attending.map(m => (m.water ? 1 : 0));
    case 'pick': return attending.map(m => (e.picked.includes(m.id) ? 1 : 0));
    default: return attending.map(() => 1);
  }
}

const floorK = (x: number) => Math.floor((x + 1e-6) / 1000) * 1000; // làm tròn xuống nghìn (1e-6: bù sai số phép chia)
const roundK = (x: number) => floorK(x + 500); // nghìn gần nhất, đúng 500 đ thì lên

export function calcFee(data: FeeData): FeeResult {
  const attending = data.members.filter(m => m.attend);
  const positive = data.expenses.map((e, i) => (e.amount > 0 ? i : -1)).filter(i => i >= 0);
  if (attending.length === 0) return { total: 0, collector: -1, roundingDiff: 0, rows: [], transfers: [], unassigned: positive };
  const collector = attending.some(m => m.id === data.collector) ? data.collector : attending[0].id;
  const known = new Set(data.members.map(m => m.id));

  const exact = attending.map(() => 0);
  const paidOut = new Map<number, number>();
  const unassigned: number[] = [];
  let total = 0;
  for (const i of positive) {
    const e = data.expenses[i];
    const w = weights(e, attending);
    const sum = w.reduce((s, x) => s + x, 0);
    if (sum <= 0) { unassigned.push(i); continue; }
    w.forEach((x, k) => { exact[k] += (e.amount * x) / sum; });
    const payer = known.has(e.payer) ? e.payer : collector; // người ứng đã bị xóa khỏi danh sách → coi như người thu tiền ứng
    paidOut.set(payer, (paidOut.get(payer) || 0) + e.amount);
    total += e.amount;
  }

  // Mỗi người làm tròn đến nghìn gần nhất; người thu tiền nhận phần còn lại để tổng luôn khớp.
  // Số tiền quá nhỏ làm tròn lên vượt tổng chi (người thu tiền thành âm) thì cả buổi làm tròn xuống.
  const ci = attending.findIndex(m => m.id === collector);
  const split = (rk: (x: number) => number) => {
    const d = attending.map((m, i) => (m.id === collector ? 0 : rk(exact[i])));
    d[ci] = total - d.reduce((s, x) => s + x, 0);
    return d;
  };
  let rk = roundK;
  let due = split(rk);
  if (due[ci] < 0) { rk = floorK; due = split(rk); }

  const rows: FeeRow[] = attending.map((m, i) => {
    const out = paidOut.get(m.id) || 0;
    return { id: m.id, name: m.name, attend: true, due: due[i], paidOut: out, balance: out - due[i] };
  });
  // Người vắng nhưng đã ứng tiền: không phải góp, được người thu tiền trả lại đủ
  for (const m of data.members) {
    const out = paidOut.get(m.id) || 0;
    if (!m.attend && out > 0) rows.push({ id: m.id, name: m.name, attend: false, due: 0, paidOut: out, balance: out });
  }
  const transfers: FeeTransfer[] = [];
  for (const r of rows) {
    if (r.id === collector || r.balance === 0) continue;
    transfers.push(r.balance < 0 ? { from: r.id, to: collector, amount: -r.balance } : { from: collector, to: r.id, amount: r.balance });
  }
  return { total, collector, roundingDiff: due[ci] - rk(exact[ci]), rows, transfers, unassigned };
}

// Tình trạng chuyển tiền của một người đang nợ: đã chuyển bao nhiêu, còn thiếu bao nhiêu (so với số phải chuyển HIỆN TẠI,
// nên sửa khoản chi sau khi đã tích thì phần thiếu hiện ra chứ không bị che)
export function settle(data: FeeData, row: FeeRow): { owed: number; sent: number; left: number; done: boolean } {
  const owed = Math.max(0, -row.balance);
  const sent = Math.min(owed, data.paid.find(p => p.id === row.id)?.amount ?? 0);
  return { owed, sent, left: owed - sent, done: owed > 0 && sent >= owed };
}
// Những người phải chuyển tiền cho người thu tiền
export const debtors = (res: FeeResult) => res.rows.filter(r => r.id !== res.collector && r.balance < 0);

// Thêm người: id không bao giờ trùng id cũ còn được nhắc tới (người đã xóa) để người mới không thừa hưởng vai trò của người cũ
export function addMember(data: FeeData, name: string): FeeData {
  const n = name.trim().slice(0, 40);
  if (!n || data.members.length >= MAX_MEMBERS) return data;
  const used = [...data.members.map(m => m.id), data.collector, ...data.paid.map(p => p.id), ...data.expenses.flatMap(e => [e.payer, ...e.picked])];
  const id = Math.max(-1, ...used) + 1;
  const hours = data.members.find(m => m.attend && m.hours > 0)?.hours ?? DEFAULT_HOURS;
  return { ...data, members: [...data.members, { id, name: n, attend: true, hours, water: false }] };
}

// Xóa người: mọi chỗ còn nhắc tới người đó (người thu tiền, người ứng, chỉ định, đã chuyển) được dọn theo
export function removeMember(data: FeeData, id: number): FeeData {
  const members = data.members.filter(m => m.id !== id);
  const collector = data.collector !== id ? data.collector : (members.find(m => m.attend) ?? members[0])?.id ?? 0;
  return {
    members, collector, paid: data.paid.filter(p => p.id !== id),
    expenses: data.expenses.map(e => ({ ...e, payer: e.payer === id ? collector : e.payer, picked: e.picked.filter(x => x !== id) })),
  };
}

// Đọc dữ liệu đã lưu: bỏ phần hỏng, ép kiểu, để phép tính không vỡ vì bản ghi sai định dạng
export function cleanFee(raw: unknown): FeeData | null {
  const r = raw as Partial<Record<keyof FeeData, unknown>> | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.members)) return null;
  const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);
  const members: FeeMember[] = [];
  for (const m of r.members.slice(0, MAX_MEMBERS) as Partial<FeeMember>[]) {
    if (!m || typeof m.id !== 'number' || !Number.isInteger(m.id) || members.some(x => x.id === m.id)) continue;
    members.push({ id: m.id, name: String(m.name ?? '').slice(0, 40), attend: !!m.attend, hours: num(m.hours, 24), water: !!m.water });
  }
  const ids = new Set(members.map(m => m.id));
  const collector = typeof r.collector === 'number' && ids.has(r.collector) ? r.collector : (members[0]?.id ?? 0);
  const methods: FeeMethod[] = ['hours', 'equal', 'water', 'pick'];
  const expenses: FeeExpense[] = [];
  for (const e of (Array.isArray(r.expenses) ? r.expenses.slice(0, MAX_EXPENSES) : []) as Partial<FeeExpense>[]) {
    if (!e || typeof e !== 'object') continue;
    expenses.push({
      title: String(e.title ?? '').slice(0, 40), payer: typeof e.payer === 'number' && ids.has(e.payer) ? e.payer : collector,
      amount: Math.round(num(e.amount, MAX_AMOUNT)), method: methods.includes(e.method as FeeMethod) ? (e.method as FeeMethod) : 'equal',
      picked: Array.isArray(e.picked) ? e.picked.filter((x): x is number => typeof x === 'number' && ids.has(x)) : [],
    });
  }
  const paid: FeePaid[] = [];
  for (const p of (Array.isArray(r.paid) ? r.paid : []) as Partial<FeePaid>[]) {
    if (!p || typeof p !== 'object' || typeof p.id !== 'number' || !ids.has(p.id) || paid.some(x => x.id === p.id)) continue;
    const amount = Math.round(num(p.amount, MAX_AMOUNT));
    if (amount > 0) paid.push({ id: p.id, amount });
  }
  return { members, expenses, collector, paid };
}

// Văn bản dán vào nhóm Zalo
export function feeText(title: string, date: string, data: FeeData, res: FeeResult): string {
  const nameOf = (id: number) => data.members.find(m => m.id === id)?.name ?? '?';
  const lines = [`💰 ${title || 'Buổi cầu lông'} – ${date}`, `Tổng chi: ${money(res.total)} · ${res.rows.filter(r => r.attend).length} người`];
  data.expenses.forEach((e, i) => { if (e.amount > 0 && !res.unassigned.includes(i)) lines.push(`• ${e.title || 'Khoản chi'}: ${money(e.amount)} (${METHOD_LABEL[e.method].toLowerCase()})`); });
  lines.push('', 'Mỗi người góp:');
  for (const r of res.rows) {
    if (r.id === res.collector) { lines.push(`${r.name}: ${money(r.due)} (người thu tiền)`); continue; }
    if (!r.attend) { lines.push(`${r.name}: vắng, đã ứng ${money(r.paidOut)} → nhận lại ${money(r.balance)}`); continue; }
    const s = settle(data, r);
    const advance = r.paidOut > 0 ? ` (đã ứng ${money(r.paidOut)} → ${r.balance > 0 ? `nhận lại ${money(r.balance)}` : r.balance < 0 ? `chuyển thêm ${money(-r.balance)}` : 'đủ'})` : '';
    const mark = s.done ? ' ✅' : s.sent > 0 ? ` (đã chuyển ${money(s.sent)}, còn thiếu ${money(s.left)})` : '';
    lines.push(`${r.name}: ${money(r.due)}${advance}${mark}`);
  }
  if (res.collector >= 0) lines.push('', `Chuyển cho: ${nameOf(res.collector)}`);
  return lines.join('\n');
}

// Bảng mới cho buổi kế tiếp: giữ danh sách người và các khoản chi của buổi gần nhất, số tiền về 0, chưa ai trả
export function nextFee(prev: FeeData | null): FeeData {
  if (!prev || prev.members.length === 0) return defaultFee([], DEFAULT_HOURS);
  const idOf = new Map(prev.members.map((m, i) => [m.id, i]));
  const map = (id: number) => idOf.get(id) ?? 0;
  return {
    members: prev.members.map((m, i) => ({ id: i, name: m.name, attend: true, hours: m.hours > 0 ? m.hours : DEFAULT_HOURS, water: false })),
    expenses: prev.expenses.length
      ? prev.expenses.map(e => ({ title: e.title, payer: map(e.payer), amount: 0, method: e.method, picked: [] }))
      : defaultFee([], DEFAULT_HOURS).expenses,
    collector: map(prev.collector), paid: [],
  };
}

// Ngày theo giờ Việt Nam dạng YYYY-MM-DD, và dạng hiển thị DD/MM/YYYY
export const dayVN = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);
export const dayText = (day: string) => (/^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day.slice(8)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : day);
