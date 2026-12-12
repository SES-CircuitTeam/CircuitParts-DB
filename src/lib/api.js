import { supabase } from './supabase.js';

// PostgREST の or() 構文を壊す文字を取り除く
function sanitize(q) {
  return q.replace(/[,()%*\\]/g, ' ').trim();
}

export async function searchStock(q, { locationId } = {}) {
  let query = supabase.from('stock_view').select('*').order('name').limit(200);
  const s = sanitize(q ?? '');
  if (s) {
    query = query.or(
      `name.ilike.%${s}%,part_number.ilike.%${s}%,manufacturer.ilike.%${s}%,category.ilike.%${s}%,location_path.ilike.%${s}%`,
    );
  }
  if (locationId) query = query.eq('location_id', locationId);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

// =========================================================
// 保管場所：棚（いちばん上の場所、例 "A"）の下にセル（例 "A-12"）を並べる
// =========================================================

// 数字を数として比べる（A-2 が A-10 より前に来る）
const collator = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
export const naturalCompare = (a, b) => collator.compare(a, b);

// 画面に出す場所の名前。パスの最後だけ（"A › A-12" → "A-12"）
export function locationLabel(path) {
  return path ? path.split(' › ').at(-1) : '場所未設定';
}

export async function listLocations() {
  const { data, error } = await supabase.from('location_paths').select('*');
  if (error) throw error;
  return data.sort((a, b) => naturalCompare(a.path, b.path));
}

// 場所を棚ごとにまとめる。セルを持たない一番上の場所（旧データなど）は「その他」に入れる
// 返り値: [{ shelf: 棚の行 | null, label, cells: [{ id, label, ... }] }]
export function groupLocations(locations) {
  const tops = locations.filter((l) => l.parent_id == null);
  const groups = [];
  const others = [];
  for (const top of tops) {
    const cells = locations
      .filter((l) => l.parent_id === top.id)
      .map((l) => ({ ...l, label: locationLabel(l.path) }))
      .sort((a, b) => naturalCompare(a.label, b.label));
    if (cells.length) groups.push({ shelf: top, label: `棚 ${top.path}`, cells });
    else others.push({ ...top, label: top.path });
  }
  groups.sort((a, b) => naturalCompare(a.shelf.path, b.shelf.path));
  if (others.length) groups.push({ shelf: null, label: 'その他', cells: others });
  return groups;
}

// 場所ごとの部品の件数（location_id → 件数）
export async function countStockByLocation() {
  const { data, error } = await supabase.from('stock').select('location_id');
  if (error) throw error;
  const counts = {};
  for (const r of data) counts[r.location_id] = (counts[r.location_id] ?? 0) + 1;
  return counts;
}

// 棚と、そのセル <記号>-1 〜 <記号>-<count> を作る。管理者のみ
// 同じ記号の棚がすでにあれば、足りないセルだけを足す（21 → 30 に増やすときなど）
export async function createShelf(code, count) {
  let { data: shelf, error } = await supabase
    .from('locations')
    .select('id')
    .is('parent_id', null)
    .eq('name', code)
    .maybeSingle();
  if (error) throw error;
  if (!shelf) {
    ({ data: shelf, error } = await supabase.from('locations').insert({ name: code }).select('id').single());
    if (error) throw error;
  }
  const { data: existing, error: e2 } = await supabase.from('locations').select('name').eq('parent_id', shelf.id);
  if (e2) throw e2;
  const have = new Set(existing.map((l) => l.name));
  const rows = [];
  for (let i = 1; i <= count; i++) {
    const name = `${code}-${i}`;
    if (!have.has(name)) rows.push({ name, parent_id: shelf.id });
  }
  if (rows.length) {
    const { error: e3 } = await supabase.from('locations').insert(rows);
    if (e3) throw e3;
  }
  return rows.length;
}

export async function listCategories() {
  const { data, error } = await supabase.from('categories').select('*').order('name');
  if (error) throw error;
  return data;
}

// 名前でカテゴリを探し、なければ作る
export async function ensureCategory(name) {
  const n = name.trim();
  if (!n) return null;
  const { data: found } = await supabase.from('categories').select('id').eq('name', n).maybeSingle();
  if (found) return found.id;
  const { data, error } = await supabase.from('categories').insert({ name: n }).select('id').single();
  if (error) throw error;
  return data.id;
}

export async function adjustStock(stockId, delta) {
  const { data, error } = await supabase.rpc('adjust_stock', { p_stock_id: stockId, p_delta: delta });
  if (error) throw error;
  return data;
}

export function isLow(row) {
  return row.quantity === 0 || (row.low_threshold != null && row.quantity <= row.low_threshold);
}

// 一覧などに出す在庫の状態（0 個は「在庫切れ」、しきい値以下は「残りわずか」）
export function stockLabel(row) {
  if (row.quantity === 0) return '在庫切れ';
  if (isLow(row)) return '残りわずか';
  return '';
}

export async function getStock(stockId) {
  const { data, error } = await supabase.from('stock_view').select('*').eq('stock_id', stockId).maybeSingle();
  if (error) throw error;
  return data;
}

// この部品が置いてある場所の一覧
export async function listStockOfPart(partId) {
  const { data, error } = await supabase
    .from('stock_view')
    .select('stock_id, location_id, location_path, quantity')
    .eq('part_id', partId)
    .order('location_path');
  if (error) throw error;
  return data;
}

export async function getPart(partId) {
  const { data, error } = await supabase.from('parts').select('*, categories(name)').eq('id', partId).single();
  if (error) throw error;
  return data;
}

// RLS で弾かれた更新・削除はエラーにならず 0 行になるので、その場合は権限エラーにする
function expectRows(data, message = 'この操作をする権限がありません。') {
  if (!data || data.length === 0) throw new Error(message);
}

export async function updatePart(partId, fields) {
  const { data, error } = await supabase.from('parts').update(fields).eq('id', partId).select('id');
  if (error) throw error;
  expectRows(data);
}

export async function updateStock(stockId, fields) {
  const { data, error } = await supabase.from('stock').update(fields).eq('id', stockId).select('id');
  if (error) {
    if (error.code === '23505') throw new Error('移動先の場所には、すでに同じ部品が登録されています。');
    throw error;
  }
  expectRows(data);
}

// 在庫（この場所にある分）だけを消す。部品の情報は残る
export async function removeStock(stockId) {
  const { data, error } = await supabase.from('stock').delete().eq('id', stockId).select('id');
  if (error) throw error;
  expectRows(data);
}

// 部品を削除する（すべての場所の在庫も一緒に消える）。管理者のみ
export async function deletePart(partId) {
  const { data, error } = await supabase.from('parts').delete().eq('id', partId).select('id');
  if (error) throw error;
  expectRows(data, '部品の削除は管理者だけができます。');
}

// 場所を削除する。部品や下の場所が残っているときは DB が拒否する。管理者のみ
export async function deleteLocation(locationId) {
  const { data, error } = await supabase.from('locations').delete().eq('id', locationId).select('id');
  if (error) {
    if (error.code === '23503') throw new Error('この場所には部品か下の場所が残っています。先に移動してください。');
    throw error;
  }
  expectRows(data, '場所の削除は管理者だけができます。');
}

// 棚をセルごと削除する。どれかのセルに部品が残っていれば DB が拒否する。管理者のみ
export async function deleteShelf(shelfId, cellIds) {
  if (cellIds.length) {
    const { data, error } = await supabase.from('locations').delete().in('id', cellIds).select('id');
    if (error) {
      if (error.code === '23503') throw new Error('部品が残っているセルがあります。先に移動してください。');
      throw error;
    }
    expectRows(data, '場所の削除は管理者だけができます。');
  }
  await deleteLocation(shelfId);
}
