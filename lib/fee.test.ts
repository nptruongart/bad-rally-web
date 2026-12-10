import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMember, calcFee, cleanFee, dayText, dayVN, debtors, defaultFee, feeText, nextFee, removeMember, settle, type FeeData } from './fee.ts';

// Buổi 06/12 trong file Excel "TÍNH PHÍ CẦU LÔNG": sân 320k theo giờ, cầu 80k chỉ định 5 người, nước 30k theo người uống
const excel = (): FeeData => ({
  members: [
    { id: 0, name: 'Liên', attend: true, hours: 2, water: true },
    { id: 1, name: 'Cường', attend: true, hours: 2, water: true },
    { id: 2, name: 'Dean', attend: true, hours: 2, water: false },
    { id: 3, name: 'Tơn', attend: true, hours: 2, water: true },
    { id: 4, name: 'N.Phi', attend: true, hours: 2, water: true },
    { id: 5, name: 'H.Phi', attend: false, hours: 0, water: false },
    { id: 6, name: 'Hưng', attend: false, hours: 0, water: false },
    { id: 7, name: 'Nguyên', attend: true, hours: 2, water: true },
  ],
  expenses: [
    { title: 'Phí sân', payer: 0, amount: 320000, method: 'hours', picked: [] },
    { title: 'Phí cầu', payer: 0, amount: 80000, method: 'pick', picked: [0, 1, 3, 4, 7] },
    { title: 'Nước uống', payer: 0, amount: 30000, method: 'water', picked: [] },
  ],
  collector: 0, paid: [],
});
const abc = (): FeeData => ({
  members: ['A', 'B', 'C'].map((name, id) => ({ id, name, attend: true, hours: 2, water: false })),
  expenses: [{ title: 'Sân', payer: 0, amount: 300000, method: 'equal', picked: [] }], collector: 0, paid: [],
});
const due = (d: FeeData) => Object.fromEntries(calcFee(d).rows.map(r => [r.name, r.due]));

test('khớp kết quả file Excel: làm tròn đến nghìn gần nhất, phần chênh dồn cho người thu tiền', () => {
  const r = calcFee(excel());
  assert.equal(r.total, 430000);
  assert.deepEqual(due(excel()), { 'Liên': 77000, 'Cường': 75000, 'Dean': 53000, 'Tơn': 75000, 'N.Phi': 75000, 'Nguyên': 75000 });
  assert.equal(r.roundingDiff, 2000);
  assert.equal(r.rows.reduce((s, x) => s + x.due, 0), 430000);
});

test('người không tham gia không có dòng và không phải góp', () => {
  assert.equal(calcFee(excel()).rows.some(r => r.name === 'Hưng'), false);
});

test('mỗi người chưa trả chuyển cho người thu tiền đúng số phải góp', () => {
  const r = calcFee(excel());
  assert.deepEqual(r.transfers.find(t => t.from === 2), { from: 2, to: 0, amount: 53000 });
  assert.equal(r.transfers.length, 5);
  assert.equal(r.transfers.every(t => t.to === 0), true);
});

test('phí sân chia theo giờ: người chơi 1 giờ trả nửa người chơi 2 giờ', () => {
  const d: FeeData = {
    members: [
      { id: 0, name: 'A', attend: true, hours: 2, water: false },
      { id: 1, name: 'B', attend: true, hours: 1, water: false },
    ],
    expenses: [{ title: 'Sân', payer: 0, amount: 300000, method: 'hours', picked: [] }], collector: 0, paid: [],
  };
  assert.deepEqual(due(d), { A: 200000, B: 100000 });
});

test('người khác ứng tiền: người thu tiền trả lại phần chênh cho người đó', () => {
  const d = abc();
  d.expenses = [
    { title: 'Sân', payer: 0, amount: 240000, method: 'equal', picked: [] },
    { title: 'Cầu', payer: 1, amount: 150000, method: 'equal', picked: [] },
  ];
  const r = calcFee(d);
  // mỗi người 130k; B đã ứng 150k → nhận lại 20k; C chuyển 130k
  assert.deepEqual(r.transfers, [{ from: 0, to: 1, amount: 20000 }, { from: 2, to: 0, amount: 130000 }]);
  assert.equal(r.rows.find(x => x.id === 1)!.balance, 20000);
});

test('người vắng nhưng đã ứng tiền: không phải góp, được trả lại đủ số đã ứng', () => {
  const d = abc();
  d.members[2].attend = false;
  d.expenses[0].payer = 2; // C đặt sân 300k rồi vắng
  const r = calcFee(d);
  assert.deepEqual(r.rows.map(x => [x.name, x.attend, x.due, x.balance]), [['A', true, 150000, -150000], ['B', true, 150000, -150000], ['C', false, 0, 300000]]);
  assert.deepEqual(r.transfers, [{ from: 1, to: 0, amount: 150000 }, { from: 0, to: 2, amount: 300000 }]);
  assert.match(feeText('X', '01/01/2026', d, r), /C: vắng, đã ứng 300\.000 đ → nhận lại 300\.000 đ/);
});

test('khoản không có ai chịu (nước mà không ai uống) bị bỏ ra và báo lại theo vị trí', () => {
  const d = excel();
  d.members.forEach(m => { m.water = false; });
  const r = calcFee(d);
  assert.deepEqual(r.unassigned, [2]);
  assert.equal(r.total, 400000);
  assert.equal(r.rows.reduce((s, x) => s + x.due, 0), 400000);
});

test('hai khoản trùng tên: khoản tính được vẫn hiện trong bảng gửi Zalo, chỉ khoản không ai chịu bị bỏ', () => {
  const d = abc();
  d.expenses = [
    { title: '', payer: 0, amount: 100000, method: 'equal', picked: [] },
    { title: '', payer: 0, amount: 50000, method: 'pick', picked: [] },
  ];
  const r = calcFee(d);
  assert.deepEqual(r.unassigned, [1]);
  assert.equal(r.total, 100000);
  const txt = feeText('X', '01/01/2026', d, r);
  assert.match(txt, /• Khoản chi: 100\.000 đ/);
  assert.doesNotMatch(txt, /50\.000/);
});

test('khoản chỉ định bỏ qua người không tham gia', () => {
  const d = excel();
  d.expenses = [{ title: 'Cầu', payer: 0, amount: 90000, method: 'pick', picked: [1, 2, 5] }];
  assert.deepEqual(due(d), { 'Liên': 0, 'Cường': 45000, 'Dean': 45000, 'Tơn': 0, 'N.Phi': 0, 'Nguyên': 0 });
});

test('làm tròn lên mà vượt tổng chi thì cả buổi làm tròn xuống, người thu tiền không bao giờ âm', () => {
  const d = abc();
  d.members[0].hours = 0; // người thu tiền không chơi
  d.expenses = [{ title: 'Sân', payer: 0, amount: 1999, method: 'hours', picked: [] }];
  assert.deepEqual(due(d), { A: 1999, B: 0, C: 0 });
});

test('người thu tiền không hợp lệ hoặc vắng → lấy người tham gia đầu tiên', () => {
  const d = excel();
  d.collector = 6;
  assert.equal(calcFee(d).collector, 0);
  d.collector = 99;
  assert.equal(calcFee(d).collector, 0);
});

test('không ai tham gia → không có dòng nào, tổng 0, mọi khoản có tiền đều chưa tính', () => {
  const d = excel();
  d.members.forEach(m => { m.attend = false; });
  const r = calcFee(d);
  assert.equal(r.total, 0);
  assert.deepEqual(r.rows, []);
  assert.deepEqual(r.transfers, []);
  assert.deepEqual(r.unassigned, [0, 1, 2]);
});

test('settle: tích đã chuyển rồi mới thêm khoản chi → hiện phần còn thiếu, không còn coi là xong', () => {
  const d = abc();
  let r = calcFee(d);
  const b = () => r.rows.find(x => x.id === 1)!;
  assert.deepEqual(settle(d, b()), { owed: 100000, sent: 0, left: 100000, done: false });
  d.paid = [{ id: 1, amount: 100000 }];
  assert.equal(settle(d, b()).done, true);
  d.expenses.push({ title: 'Nước', payer: 0, amount: 60000, method: 'equal', picked: [] });
  r = calcFee(d);
  assert.deepEqual(settle(d, b()), { owed: 120000, sent: 100000, left: 20000, done: false });
  assert.match(feeText('X', '01/01/2026', d, r), /B: 120\.000 đ \(đã chuyển 100\.000 đ, còn thiếu 20\.000 đ\)/);
  assert.deepEqual(debtors(r).map(x => x.name), ['B', 'C']);
});

test('settle: khoản chi giảm sau khi đã chuyển → vẫn là xong, không tính quá số phải chuyển', () => {
  const d = abc();
  d.paid = [{ id: 1, amount: 100000 }];
  d.expenses[0].amount = 150000;
  assert.deepEqual(settle(d, calcFee(d).rows[1]), { owed: 50000, sent: 50000, left: 0, done: true });
});

test('xóa người đang thu tiền / đang ứng rồi thêm người mới: người mới không thừa hưởng vai trò', () => {
  let d = abc();
  d.collector = 2; d.expenses[0].payer = 2; d.expenses[0].method = 'pick'; d.expenses[0].picked = [0, 2];
  d.paid = [{ id: 2, amount: 5000 }];
  d.members[2].attend = false;
  d = removeMember(d, 2);
  assert.deepEqual(d.members.map(m => m.id), [0, 1]);
  assert.equal(d.collector, 0);
  assert.equal(d.expenses[0].payer, 0);
  assert.deepEqual(d.expenses[0].picked, [0]);
  assert.deepEqual(d.paid, []);
  d = addMember(d, '  D  ');
  const added = d.members[2];
  assert.equal(added.name, 'D');
  const r = calcFee(d);
  assert.equal(r.collector, 0);
  assert.equal(r.rows.find(x => x.id === added.id)!.paidOut, 0);
});

test('addMember: id mới không trùng id còn được nhắc tới; tên trống hoặc quá 60 người thì không thêm', () => {
  const d = abc();
  d.members = d.members.slice(0, 2); // C (id 2) bị bỏ khỏi danh sách nhưng khoản chi còn nhắc tới
  d.expenses[0].payer = 2;
  assert.equal(addMember(d, 'D').members[2].id, 3);
  assert.equal(addMember(d, '   '), d);
  const full = defaultFee(Array.from({ length: 60 }, (_, i) => `P${i}`), 2);
  assert.equal(addMember(full, 'X'), full);
});

test('defaultFee: mọi người chơi đều tham gia, có sẵn 3 khoản sân / cầu / nước', () => {
  const d = defaultFee(['An', 'Bình'], 1.5);
  assert.deepEqual(d.members, [
    { id: 0, name: 'An', attend: true, hours: 1.5, water: false },
    { id: 1, name: 'Bình', attend: true, hours: 1.5, water: false },
  ]);
  assert.deepEqual(d.expenses.map(e => [e.title, e.method, e.amount]), [['Phí sân', 'hours', 0], ['Phí cầu', 'equal', 0], ['Nước uống', 'water', 0]]);
  assert.equal(d.collector, 0);
});

test('cleanFee: dữ liệu hỏng / thiếu trường không làm vỡ phép tính', () => {
  assert.equal(cleanFee(null), null);
  assert.equal(cleanFee({ members: 'x' }), null);
  const c = cleanFee({
    members: [{ id: 0, name: 'A', attend: true, hours: -3, water: 1 }, { name: 'thiếu id' }],
    expenses: [{ title: 'X', payer: 9, amount: -5, method: 'lạ', picked: 'x' }, null], collector: 'a',
    paid: [0, 'x', { id: 7, amount: 5 }, { id: 0, amount: 1500.4 }, { id: 0, amount: 9 }],
  })!;
  assert.deepEqual(c.members, [{ id: 0, name: 'A', attend: true, hours: 0, water: true }]);
  assert.deepEqual(c.expenses, [{ title: 'X', payer: 0, amount: 0, method: 'equal', picked: [] }]);
  assert.equal(c.collector, 0);
  assert.deepEqual(c.paid, [{ id: 0, amount: 1500 }]);
  assert.equal(calcFee(c).total, 0);
});

test('feeText: danh sách gửi Zalo có tổng, từng người và dấu đã trả', () => {
  const d = excel();
  d.paid = [{ id: 1, amount: 75000 }];
  const txt = feeText('Sân A', '06/12/2026', d, calcFee(d));
  assert.match(txt, /Sân A – 06\/12\/2026/);
  assert.match(txt, /Tổng chi: 430\.000 đ · 6 người/);
  assert.match(txt, /Cường: 75\.000 đ ✅/);
  assert.match(txt, /Dean: 53\.000 đ$/m);
  assert.match(txt, /Chuyển cho: Liên/);
  assert.doesNotMatch(txt, /Hưng/);
});

test('nextFee: buổi mới giữ người + khoản chi của buổi trước, số tiền về 0, chưa ai trả', () => {
  const prev = excel();
  prev.members = prev.members.filter(m => m.id !== 0 && m.id !== 2); // id không liền nhau: 1,3,4,5,6,7
  prev.collector = 3; prev.paid = [{ id: 4, amount: 1000 }];
  prev.expenses[0].payer = 4;
  const n = nextFee(prev);
  assert.deepEqual(n.members.map(m => [m.id, m.name, m.attend, m.water]), [[0, 'Cường', true, false], [1, 'Tơn', true, false], [2, 'N.Phi', true, false], [3, 'H.Phi', true, false], [4, 'Hưng', true, false], [5, 'Nguyên', true, false]]);
  assert.equal(n.members[3].hours, 2); // buổi trước vắng (0 giờ) → về mặc định
  assert.deepEqual(n.expenses.map(e => [e.title, e.amount, e.method, e.payer, e.picked.length]), [['Phí sân', 0, 'hours', 2, 0], ['Phí cầu', 0, 'pick', 0, 0], ['Nước uống', 0, 'water', 0, 0]]);
  assert.equal(n.collector, 1);
  assert.deepEqual(n.paid, []);
});

test('nextFee: chưa có buổi nào → bảng trống với 3 khoản mặc định', () => {
  const n = nextFee(null);
  assert.deepEqual(n.members, []);
  assert.equal(n.expenses.length, 3);
});

test('dayVN / dayText: ngày theo giờ Việt Nam', () => {
  assert.equal(dayVN(Date.UTC(2026, 11, 8, 18, 30)), '2026-12-09'); // 01:30 ngày 09/12 giờ VN
  assert.equal(dayText('2026-12-09'), '09/12/2026');
});

test('66.667 đ làm tròn LÊN 67.000 đ; người thu tiền nhận phần còn lại', () => {
  const d = abc();
  d.expenses[0].amount = 200000;
  assert.deepEqual(due(d), { A: 66000, B: 67000, C: 67000 });
  assert.equal(calcFee(d).roundingDiff, -1000);
});

test('đúng 500 đ lẻ thì làm tròn lên, dưới 500 đ thì làm tròn xuống', () => {
  const d = abc();
  d.members.push({ id: 3, name: 'D', attend: true, hours: 2, water: false });
  d.expenses[0].amount = 302000; // 75.500 đ mỗi người
  assert.deepEqual(due(d), { A: 74000, B: 76000, C: 76000, D: 76000 });
  d.expenses[0].amount = 301000; // 75.250 đ mỗi người
  assert.deepEqual(due(d), { A: 76000, B: 75000, C: 75000, D: 75000 });
});
