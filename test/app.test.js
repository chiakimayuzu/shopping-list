'use strict';
// 今の動きを固定するテスト（npm test または node --test）。
// public/app.js は書き換えず、最小限の画面の代役を用意して Node 上で読み込みます。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const TODAY = '2026-12-29';
const YESTERDAY = '2026-12-28';
const TOMORROW = '2026-12-30';

// 何を呼ばれても受け流すだけの画面要素
function fakeElement() {
  return {
    value: '', hidden: false, classList: { add() {} },
    append() {}, replaceChildren() {}, addEventListener() {}, showModal() {}, close() {}, focus() {},
  };
}

// 「今日」を固定して app.js を読み込む。saved は localStorage に入っている文字列。
function loadApp({ saved = null, now = [2026, 11, 29, 12, 0] } = {}) {
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : now)); }
    static now() { return new FixedDate().getTime(); }
  }
  let stored = saved;
  const byId = new Map();
  const context = vm.createContext({
    Date: FixedDate,
    document: {
      createElement: fakeElement,
      getElementById(id) {
        if (!byId.has(id)) byId.set(id, fakeElement());
        return byId.get(id);
      },
    },
    localStorage: { getItem: () => stored, setItem: (_, v) => { stored = v; } },
    confirm: () => true,
  });
  vm.runInContext(SOURCE, context);
  return {
    fn: context,
    // vm の中の値は、比較できるようにふつうのオブジェクトへ写す
    state: () => JSON.parse(vm.runInContext('JSON.stringify(state)', context)),
  };
}

const item = (name, due, storeId = 's1') => ({ id: name, name, storeId, due });
const appWith = (...items) => loadApp({ saved: JSON.stringify({ stores: [{ id: 's1', name: '店' }], items }) });

// ---------- 今日の日付 ----------
test('todayStr は端末のローカル日付を 0 埋めの YYYY-MM-DD で返す', () => {
  assert.equal(loadApp().fn.todayStr(), TODAY);
  assert.equal(loadApp({ now: [2027, 0, 5, 0, 0] }).fn.todayStr(), '2027-01-05');
  assert.equal(loadApp({ now: [2026, 11, 31, 23, 59] }).fn.todayStr(), '2026-12-31');
});

// ---------- 期限の形式 ----------
test('cleanDue は YYYY-MM-DD を受け付け、時刻つきは日付だけにする', () => {
  const { cleanDue } = loadApp().fn;
  assert.equal(cleanDue(TODAY), TODAY);
  assert.equal(cleanDue('2026-12-29T18:30'), TODAY);
});

test('cleanDue は形式が違う値を期限なしにする', () => {
  const { cleanDue } = loadApp().fn;
  for (const v of ['', '2026/12/29', '2026-1-5', 'abc', ' 2026-12-29', undefined, null, 20261229]) {
    assert.equal(cleanDue(v), '', String(v));
  }
});

test('cleanDue は形式だけを見る（存在しない日付も通る: 現状の動き）', () => {
  assert.equal(loadApp().fn.cleanDue('2026-13-99'), '2026-13-99');
});

test('formatDue はスラッシュ区切りにする', () => {
  assert.equal(loadApp().fn.formatDue('2027-01-05'), '2027/01/05');
});

// ---------- 並び順 ----------
test('byDue は期限が早い順、期限なしは最後、同じ期限と期限なしは登録順', () => {
  const { byDue } = loadApp().fn;
  const list = [
    item('なし1', ''), item('来年', '2027-01-01'), item('明日A', TOMORROW),
    item('なし2', ''), item('今日', TODAY), item('明日B', TOMORROW),
  ];
  assert.deepEqual(list.sort(byDue).map(i => i.name), ['今日', '明日A', '明日B', '来年', 'なし1', 'なし2']);
});

// ---------- 登録時のチェック ----------
test('登録: 昨日は登録しない。今日・明日・期限なしは登録する', () => {
  const app = appWith();
  app.fn.addItem('昨日', 's1', YESTERDAY);
  app.fn.addItem('今日', 's1', TODAY);
  app.fn.addItem('明日', 's1', TOMORROW);
  app.fn.addItem('なし', 's1');
  assert.deepEqual(app.state().items.map(i => [i.name, i.due]), [['今日', TODAY], ['明日', TOMORROW], ['なし', '']]);
});

test('登録: 前後の空白を除き、空なら登録せず、50文字で切る', () => {
  const app = appWith();
  app.fn.addItem('   ', 's1');
  app.fn.addItem('  牛乳  ', 's1');
  app.fn.addItem('あ'.repeat(60), 's1');
  assert.deepEqual(app.state().items.map(i => i.name), ['牛乳', 'あ'.repeat(50)]);
});

test('登録: 200件を超えて増えない', () => {
  const app = appWith(...Array.from({ length: 199 }, (_, n) => item('i' + n, '')));
  app.fn.addItem('200件目', 's1');
  app.fn.addItem('201件目', 's1');
  assert.equal(app.state().items.length, 200);
});

// ---------- 編集時のチェック ----------
test('編集: 過去の日付への変更は保存しない（名前も変わらない）', () => {
  const app = appWith(item('牛乳', TOMORROW));
  app.fn.updateItem('牛乳', '豆乳', 's1', YESTERDAY);
  assert.deepEqual(app.state().items, [item('牛乳', TOMORROW)]);
});

test('編集: すでに過去になった期限は、そのままなら他の項目を保存できる', () => {
  const app = appWith(item('牛乳', YESTERDAY));
  app.fn.updateItem('牛乳', '豆乳', 's1', YESTERDAY);
  assert.deepEqual([app.state().items[0].name, app.state().items[0].due], ['豆乳', YESTERDAY]);
});

test('編集: 過去の期限から別の過去の日付へは変更できない', () => {
  const app = appWith(item('牛乳', YESTERDAY));
  app.fn.updateItem('牛乳', '牛乳', 's1', '2026-12-27');
  assert.equal(app.state().items[0].due, YESTERDAY);
});

test('編集: 今日への変更と、期限を消すことはできる', () => {
  const app = appWith(item('牛乳', TOMORROW));
  app.fn.updateItem('牛乳', '牛乳', 's1', TODAY);
  assert.equal(app.state().items[0].due, TODAY);
  app.fn.updateItem('牛乳', '牛乳', 's1', '');
  assert.equal(app.state().items[0].due, '');
});

// ---------- 保存データの読み込み ----------
test('読み込み: 壊れたデータは初期状態にする', () => {
  for (const saved of ['{', 'null', '{"stores":1,"items":[]}']) {
    const state = loadApp({ saved }).state();
    assert.deepEqual(state.stores.map(s => s.name), ['スーパー', 'ドラッグストア'], saved);
    assert.deepEqual(state.items, [], saved);
  }
});

test('読み込み: 型が違う行は捨て、期限は形式をそろえる（過去の期限は残す）', () => {
  const app = appWith(
    item('昔', '2020-01-01'), item('時刻つき', '2027-01-01T09:00'), item('不正', 'x'),
    { id: 'bad', name: 1, storeId: 's1' }, null,
  );
  assert.deepEqual(app.state().items.map(i => [i.name, i.due]),
    [['昔', '2020-01-01'], ['時刻つき', '2027-01-01'], ['不正', '']]);
});

// ---------- メモ（任意） ----------
test('メモ: 任意。前後の空白を除いて100文字まで。空なら持たない', () => {
  const app = appWith();
  app.fn.addItem('なし', 's1');
  app.fn.addItem('空白', 's1', '', '   ');
  app.fn.addItem('あり', 's1', '', '  低脂肪  ');
  app.fn.addItem('長い', 's1', '', 'あ'.repeat(120));
  assert.deepEqual(app.state().items.map(i => i.memo), [undefined, undefined, '低脂肪', 'あ'.repeat(100)]);
});

test('メモ: 編集で変更・削除できる', () => {
  const app = appWith(item('牛乳', ''));
  app.fn.updateItem('牛乳', '牛乳', 's1', '', '2本');
  assert.equal(app.state().items[0].memo, '2本');
  app.fn.updateItem('牛乳', '牛乳', 's1', '', '');
  assert.equal('memo' in app.state().items[0], false);
});

test('メモ: 保存データから読み込み、文字列でない値は捨てる', () => {
  const app = appWith({ ...item('a', ''), memo: 'メモ' }, { ...item('b', ''), memo: 5 });
  assert.deepEqual(app.state().items.map(i => i.memo), ['メモ', undefined]);
});

// ---------- 期限の色分け ----------
test('dueStatus: 過ぎた日・当日・1〜3日後・それより先を分ける（年またぎも含む）', () => {
  const { dueStatus } = loadApp().fn;
  const cases = {
    '2026-12-01': 'overdue', [YESTERDAY]: 'overdue', [TODAY]: 'today',
    [TOMORROW]: 'soon', '2027-01-01': 'soon', '2027-01-02': 'later',
  };
  for (const [due, expected] of Object.entries(cases)) assert.equal(dueStatus(due), expected, due);
});
