'use strict';
// 画面に出す文字はすべて textContent / value で設定する（innerHTML は使わない）。

const KEY = 'shopping-list-v1';
const MAX_ITEMS = 200;
const MAX_STORES = 30;
const MAX_MEMO = 100;
const UNSET = '';          // 購入場所が未設定のときの storeId
const UNSET_LABEL = '（場所未設定）';

let state = load();
let editingItem = null;    // 編集中の商品 id
let editingStore = null;   // 編集中の購入場所 id

function load() {
  const fallback = { stores: [{ id: uid(), name: 'スーパー' }, { id: uid(), name: 'ドラッグストア' }], items: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (!raw || !Array.isArray(raw.stores) || !Array.isArray(raw.items)) return fallback;
    const stores = raw.stores.filter(s => s && typeof s.id === 'string' && typeof s.name === 'string');
    const items = raw.items
      .filter(i => i && typeof i.id === 'string' && typeof i.name === 'string' && typeof i.storeId === 'string')
      .map(({ memo, ...i }) => withMemo({ ...i, due: cleanDue(i.due) }, memo));
    return { stores, items };
  } catch (e) {
    return fallback;
  }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 保存できない環境では画面上のみ */ }
}
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e[k] = v;
  }
  for (const c of children) e.append(c);
  return e;
}
function storeName(id) {
  const s = state.stores.find(s => s.id === id);
  return s ? s.name : UNSET_LABEL;
}
function storeSelect(selectedId) {
  const sel = el('select', { 'aria-label': '購入場所' });
  sel.append(el('option', { value: UNSET, textContent: UNSET_LABEL }));
  for (const s of state.stores) sel.append(el('option', { value: s.id, textContent: s.name }));
  sel.value = state.stores.some(s => s.id === selectedId) ? selectedId : UNSET;
  return sel;
}

// ---------- 商品 ----------
// 購入期限は "YYYY-MM-DD" 形式のみ受け付ける。未入力・不正な値は '' （期限なし）。
// （以前保存した "YYYY-MM-DDTHH:mm" は日付部分だけ使う）
function cleanDue(v) {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(v) ? v.slice(0, 10) : '';
}
// 今日の日付（端末のローカル時間）を "YYYY-MM-DD" で返す。これより前の日付は選べない。
function todayStr() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function formatDue(v) {
  return v.replaceAll('-', '/');   // 例: 2026/12/28
}
// メモは任意。空欄なら項目そのものを持たない。
function withMemo(it, memo) {
  const text = typeof memo === 'string' ? memo.trim().slice(0, 100) : '';
  if (text) it.memo = text;
  else delete it.memo;
  return it;
}
// 期限の色分け。overdue=過ぎた / today=当日 / soon=1〜3日後 / later=それより先
function dueStatus(due) {
  const days = (Date.parse(due) - Date.parse(todayStr())) / 86400000;   // どちらも日付のみ（UTC 0時）なので整数になる
  if (days < 0) return 'overdue';
  if (days === 0) return 'today';
  return days <= 3 ? 'soon' : 'later';
}
// 期限が早い順。期限なしは同じ購入場所の中で最後（登録順を維持）。
function byDue(a, b) {
  if (a.due && b.due) return a.due < b.due ? -1 : a.due > b.due ? 1 : 0;
  if (a.due) return -1;
  if (b.due) return 1;
  return 0;
}

function addItem(name, storeId, due = '', memo = '') {
  name = name.trim();
  if (!name || state.items.length >= MAX_ITEMS) return;
  due = cleanDue(due);
  if (due && due < todayStr()) return;   // 過去の日付は登録しない（入力欄でも選べない）
  state.items.push(withMemo({ id: uid(), name: name.slice(0, 50), storeId, due }, memo));
  save(); render();
}
function removeItem(id) {
  state.items = state.items.filter(i => i.id !== id);
  save(); render();
}
function updateItem(id, name, storeId, due, memo) {
  name = name.trim();
  const it = state.items.find(i => i.id === id);
  if (!it || !name) return;
  due = cleanDue(due);
  if (due && due < todayStr() && due !== it.due) return;   // 過去の日付への変更は不可（すでに登録済みの日付はそのまま保存できる）
  it.name = name.slice(0, 50);
  it.storeId = storeId;
  it.due = due;
  if (memo !== undefined) withMemo(it, memo);
  editingItem = null;
  save(); render();
}

// ---------- 購入場所 ----------
// 追加した（または既に同名で存在する）購入場所の id を返す。失敗時は null。
function addStore(name) {
  name = name.trim().slice(0, 30);
  if (!name) return null;
  const exist = state.stores.find(s => s.name === name);
  if (exist) return exist.id;
  if (state.stores.length >= MAX_STORES) return null;
  const id = uid();
  state.stores.push({ id, name });
  save(); render();
  return id;
}
function renameStore(id, name) {
  name = name.trim().slice(0, 30);
  const s = state.stores.find(s => s.id === id);
  if (!s || !name) return;
  s.name = name;
  editingStore = null;
  save(); render();
}
function deleteStore(id) {
  if (!confirm('この購入場所を削除します。登録済みの商品は「場所未設定」になります。よろしいですか？')) return;
  state.stores = state.stores.filter(s => s.id !== id);
  for (const i of state.items) if (i.storeId === id) i.storeId = UNSET;
  save(); render();
}

// ---------- 描画 ----------
function renderItemRow(it) {
  const li = el('li', { class: 'item' });
  if (editingItem === it.id) {
    const nameIn = el('input', { type: 'text', maxLength: 50, value: it.name, ariaLabel: '商品名' });
    const sel = storeSelect(it.storeId);
    const dueIn = el('input', { type: 'date', value: it.due || '', ariaLabel: '購入期限' });
    dueIn.min = it.due && it.due < todayStr() ? it.due : todayStr();
    const memoIn = el('input', { type: 'text', maxLength: MAX_MEMO, value: it.memo || '', placeholder: 'メモ', ariaLabel: 'メモ' });
    li.append(
      el('div', { class: 'edit-fields' }, nameIn, sel, dueIn, memoIn),
      el('button', { class: 'small primary', textContent: '保存', onclick: () => updateItem(it.id, nameIn.value, sel.value, dueIn.value, memoIn.value) }),
      el('button', { class: 'small', textContent: '取消', onclick: () => { editingItem = null; render(); } })
    );
    return li;
  }
  const cb = el('input', { type: 'checkbox', ariaLabel: it.name + ' を購入済みにする' });
  cb.addEventListener('change', () => {
    li.classList.add('done');
    setTimeout(() => removeItem(it.id), 300);
  });
  li.append(
    cb,
    el('span', { class: 'name', textContent: it.name },
      ...(it.memo ? [el('span', { class: 'memo', textContent: it.memo })] : [])),   // メモは商品名の下
    ...(it.due ? [el('span', { class: 'due ' + dueStatus(it.due), textContent: (dueStatus(it.due) === 'overdue' ? '⚠️' : '') + formatDue(it.due) })] : []),   // 期限なしは空白
    el('button', { class: 'small', textContent: '編集', onclick: () => { editingItem = it.id; render(); } }),
    el('button', { class: 'small danger', textContent: '削除', onclick: () => removeItem(it.id) })
  );
  return li;
}

function renderList() {
  const list = document.getElementById('list');
  list.replaceChildren();
  document.getElementById('empty').hidden = state.items.length > 0;
  const groups = [...state.stores.map(s => s.id), UNSET];
  for (const gid of groups) {
    const items = state.items
      .filter(i => (gid === UNSET ? !state.stores.some(s => s.id === i.storeId) : i.storeId === gid))
      .sort(byDue);   // 同じ購入場所の中で期限が早い順（Array.sort は安定ソート）
    if (!items.length) continue;
    // 購入場所の見出しの、日付の列の上に「購入期限」の項目名を表示（その場所に期限つきの商品があるときだけ）
    list.append(el('h3', {},
      el('span', { textContent: gid === UNSET ? UNSET_LABEL : storeName(gid) }),
      ...(items.some(i => i.due) ? [el('span', { class: 'due-head', textContent: '購入期限' })] : [])));
    const ul = el('ul');
    for (const it of items) ul.append(renderItemRow(it));
    list.append(ul);
  }
}

function renderStores() {
  const ul = document.getElementById('stores');
  ul.replaceChildren();
  for (const s of state.stores) {
    const li = el('li');
    if (editingStore === s.id) {
      const input = el('input', { type: 'text', maxLength: 30, value: s.name, ariaLabel: '購入場所名' });
      li.append(input, el('div', { class: 'actions' },
        el('button', { class: 'small primary', textContent: '保存', onclick: () => renameStore(s.id, input.value) }),
        el('button', { class: 'small', textContent: '取消', onclick: () => { editingStore = null; render(); } })));
    } else {
      li.append(el('span', { textContent: s.name }), el('div', { class: 'actions' },
        el('button', { class: 'small', textContent: '編集', onclick: () => { editingStore = s.id; render(); } }),
        el('button', { class: 'small danger', textContent: '削除', onclick: () => deleteStore(s.id) })));
    }
    ul.append(li);
  }
}

function renderFormSelect() {
  const sel = document.getElementById('item-store');
  const prev = sel.value;
  sel.replaceChildren(el('option', { value: UNSET, textContent: UNSET_LABEL }));
  for (const s of state.stores) sel.append(el('option', { value: s.id, textContent: s.name }));
  sel.value = state.stores.some(s => s.id === prev) ? prev : UNSET;
}

function render() {
  document.getElementById('item-due').min = todayStr();   // 過去の日付は選べない
  renderFormSelect();
  renderList();
  renderStores();
}

const modal = document.getElementById('store-modal');
const modalInput = document.getElementById('modal-store-name');
const modalMsg = document.getElementById('modal-msg');
let pendingItemName = null;   // 場所未登録で追加しようとした商品名
let pendingItemDue = '';      // その商品の購入期限
let pendingItemMemo = '';     // その商品のメモ

function openModal(withMessage) {
  modalMsg.hidden = !withMessage;
  modalInput.value = '';
  modal.showModal();
  modalInput.focus();
}

document.getElementById('item-form').addEventListener('submit', e => {
  e.preventDefault();
  const name = document.getElementById('item-name');
  const due = document.getElementById('item-due');
  const memo = document.getElementById('item-memo');
  if (!name.value.trim()) return;
  if (state.stores.length === 0) {       // 購入場所が未登録 → モーダルで登録
    pendingItemName = name.value;
    pendingItemDue = due.value;
    pendingItemMemo = memo.value;
    openModal(true);
    return;
  }
  addItem(name.value, document.getElementById('item-store').value, due.value, memo.value);
  name.value = '';
  due.value = '';
  memo.value = '';
  name.focus();
});
document.getElementById('open-modal').addEventListener('click', () => {
  pendingItemName = null;   // 場所だけ登録（商品は追加しない）
  openModal(false);
});
document.getElementById('modal-cancel').addEventListener('click', () => modal.close());
modal.addEventListener('close', () => { pendingItemName = null; });
document.getElementById('modal-form').addEventListener('submit', e => {
  e.preventDefault();
  const id = addStore(modalInput.value);
  if (!id) return;
  document.getElementById('item-store').value = id;
  if (pendingItemName !== null) {        // 待たせていた商品をそのまま登録
    addItem(pendingItemName, id, pendingItemDue, pendingItemMemo);
    document.getElementById('item-name').value = '';
    document.getElementById('item-due').value = '';
    document.getElementById('item-memo').value = '';
    pendingItemName = null;
  }
  modal.close();
});
document.getElementById('store-form').addEventListener('submit', e => {
  e.preventDefault();
  const name = document.getElementById('store-name');
  addStore(name.value);
  name.value = '';
});

render();
