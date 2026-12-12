<script>
  import { onMount } from 'svelte';
  import { supabase } from '../lib/supabase.js';
  import { listLocations, listCategories, ensureCategory, groupLocations } from '../lib/api.js';

  // onclose(savedName): 登録したときは部品名、戻るだけのときは引数なし
  let { onclose } = $props();

  let locations = $state([]);
  let categories = $state([]);
  let form = $state({
    name: '',
    part_number: '',
    manufacturer: '',
    category: '',
    description: '',
    datasheet_url: '',
    location_id: '',
    quantity: 0,
    low_threshold: '',
  });
  let errors = $state({});
  let busy = $state(false);
  let error = $state('');

  onMount(async () => {
    try {
      [locations, categories] = await Promise.all([listLocations(), listCategories()]);
    } catch (e) {
      error = e.message;
    }
  });

  function validate() {
    const e = {};
    if (!form.name.trim()) e.name = '名前を入力してください';
    if (!form.location_id) {
      e.location_id = locations.length
        ? '保管場所を選んでください'
        : '棚がまだありません。管理者に「場所」タブで棚を作成してもらってください';
    }
    if (!(Number(form.quantity) >= 0)) e.quantity = '0 以上の数を入力してください';
    if (form.low_threshold !== '' && !(Number(form.low_threshold) >= 0)) {
      e.low_threshold = '0 以上の数を入力してください';
    }
    if (form.datasheet_url.trim() && !/^https?:\/\//.test(form.datasheet_url.trim())) {
      e.datasheet_url = 'http:// か https:// で始まる URL を入力してください';
    }
    errors = e;
    return Object.keys(e).length === 0;
  }

  // 入力し直したらその欄のエラーを消す
  function clear(field) {
    if (errors[field]) errors = { ...errors, [field]: undefined };
  }

  async function save(e) {
    e.preventDefault();
    if (!validate()) return;
    busy = true;
    error = '';
    try {
      const category_id = await ensureCategory(form.category);
      const { data: part, error: e1 } = await supabase
        .from('parts')
        .insert({
          name: form.name.trim(),
          part_number: form.part_number.trim() || null,
          manufacturer: form.manufacturer.trim() || null,
          category_id,
          description: form.description.trim() || null,
          datasheet_url: form.datasheet_url.trim() || null,
        })
        .select('id')
        .single();
      if (e1) throw e1;
      const { error: e2 } = await supabase.from('stock').insert({
        part_id: part.id,
        location_id: Number(form.location_id),
        quantity: Number(form.quantity) || 0,
        low_threshold: form.low_threshold === '' ? null : Number(form.low_threshold),
      });
      if (e2) throw e2;
      onclose(form.name.trim());
    } catch (err) {
      error = err.message;
    }
    busy = false;
  }
</script>

<button class="link" onclick={() => onclose()}>← 戻る</button>
<h3 style="margin-top: 1rem">部品を追加</h3>

<form onsubmit={save} novalidate>
  <label>
    <span class="req">名前</span>
    <input bind:value={form.name} oninput={() => clear('name')} aria-invalid={errors.name ? 'true' : undefined} placeholder="例: 10kΩ 抵抗 0603" />
    {#if errors.name}<small>{errors.name}</small>{/if}
  </label>
  <div class="grid">
    <label>品番 <input bind:value={form.part_number} placeholder="例: RC0603FR-0710KL" /></label>
    <label>メーカー <input bind:value={form.manufacturer} placeholder="例: YAGEO" /></label>
  </div>
  <label>
    カテゴリ
    <input bind:value={form.category} list="category-options" placeholder="例: 抵抗（一覧から選ぶか新しく入力）" />
    <datalist id="category-options">
      {#each categories as c}<option value={c.name}></option>{/each}
    </datalist>
  </label>
  <label>
    <span class="req">保管場所</span>
    <select bind:value={form.location_id} onchange={() => clear('location_id')} aria-invalid={errors.location_id ? 'true' : undefined}>
      <option value="" disabled>選択してください</option>
      {#each groupLocations(locations) as g}
        <optgroup label={g.label}>
          {#each g.cells as c}<option value={String(c.id)}>{c.label}</option>{/each}
        </optgroup>
      {/each}
    </select>
    {#if errors.location_id}<small>{errors.location_id}</small>{/if}
  </label>
  <div class="grid">
    <label>
      個数
      <input type="number" min="0" bind:value={form.quantity} oninput={() => clear('quantity')} aria-invalid={errors.quantity ? 'true' : undefined} />
      {#if errors.quantity}<small>{errors.quantity}</small>{/if}
    </label>
    <label>
      この数以下で警告
      <input type="number" min="0" bind:value={form.low_threshold} oninput={() => clear('low_threshold')} aria-invalid={errors.low_threshold ? 'true' : undefined} placeholder="例: 10（空欄なら 0 個のときだけ警告）" />
      {#if errors.low_threshold}<small>{errors.low_threshold}</small>{/if}
    </label>
  </div>
  <label>
    データシート URL
    <input type="url" bind:value={form.datasheet_url} oninput={() => clear('datasheet_url')} aria-invalid={errors.datasheet_url ? 'true' : undefined} placeholder="例: https://www.yageo.com/..." />
    {#if errors.datasheet_url}<small>{errors.datasheet_url}</small>{/if}
  </label>
  <label>メモ <textarea bind:value={form.description} rows="2" placeholder="例: 予備は棚Bにもある"></textarea></label>

  {#if error}<p class="danger">{error}</p>{/if}
  <button type="submit" aria-busy={busy} disabled={busy} style="width: 100%">登録する</button>
</form>
