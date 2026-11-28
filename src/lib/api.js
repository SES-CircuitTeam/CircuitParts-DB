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
      `name.ilike.%${s}%,part_number.ilike.%${s}%,manufacturer.ilike.%${s}%,category.ilike.%${s}%`,
    );
  }
  if (locationId) query = query.eq('location_id', locationId);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function listLocations() {
  const { data, error } = await supabase.from('location_paths').select('*').order('path');
  if (error) throw error;
  return data;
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
