<script>
  import { onMount } from 'svelte';
  import { listLocations, listCategories, ensureCategory, getPart, updatePart, updateStock, groupLocations } from '../lib/api.js';

  // row: stock_view の 1 行。onclose(saved): 保存したら true
  let { row, onclose } = $props();

  let locations = $state([]);
  let categories = $state([]);
  let form = $state(null);
  let errors = $state({});
  let busy = $state(false);
  let error = $state('');

  onMount(async () => {
    try {
      const [locs, cats, part] = await Promise.all([listLocations(), listCategories(), getPart(row.part_id)]);
      locations = locs;
      categories = cats;
      form = {
        name: part.name ?? '',
        part_number: part.part_number ?? '',
        manufacturer: part.manufacturer ?? '',
        category: part.categories?.name ?? '',
        description: part.description ?? '',
        datasheet_url: part.datasheet_url ?? '',
        location_id: String(row.location_id),
        low_threshold: row.low_threshold == null ? '' : row.low_threshold,
      };
    } catch (e) {
      error = e.message;
    }
  });

  function validate() {
    const e = {};
    if (!form.name.trim()) e.name = '名前を入力してください';
    if (!form.location_id) e.location_id = '保管場所を選んでください';
    if (form.low_threshold !== '' && !(Number(form.low_threshold) >= 0)) {
      e.low_threshold = '0 以上の数を入力してください';
    }
    if (form.datasheet_url.trim() && !/^https?:\/\//.test(form.datasheet_url.trim())) {
      e.datasheet_url = 'http:// か https:// で始まる URL を入力してください';
    }
    errors = e;
    return Object.keys(e).length === 0;
  }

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
      await updatePart(row.part_id, {
        name: form.name.trim(),
        part_number: form.part_number.trim() || null,
        manufacturer: form.manufacturer.trim() || null,
        category_id,
        description: form.description.trim() || null,
        datasheet_url: form.datasheet_url.trim() || null,
      });
      const low_threshold = form.low_threshold === '' ? null : Number(form.low_threshold);
      const location_id = Number(form.location_id);
      if (location_id !== row.location_id || low_threshold !== row.low_threshold) {
        await updateStock(row.stock_id, { location_id, low_threshold });
      }
      onclose(true);
    } catch (err) {
      error = err.message;
    }
    busy = false;
  }
</script>

<button class="link" onclick={() => onclose(false)}>← 戻る</button>
<h3 style="margin-top: 1rem">部品を編集</h3>

{#if !form}
  {#if error}<p class="danger">{error}</p>{:else}<p aria-busy="true">読み込み中</p>{/if}
{:else}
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
      <input bind:value={form.category} list="edit-category-options" placeholder="例: 抵抗（一覧から選ぶか新しく入力）" />
      <datalist id="edit-category-options">
        {#each categories as c}<option value={c.name}></option>{/each}
      </datalist>
    </label>
    <div class="grid">
      <label>
        <span class="req">保管場所</span>
        <select bind:value={form.location_id} onchange={() => clear('location_id')} aria-invalid={errors.location_id ? 'true' : undefined}>
          {#each groupLocations(locations) as g}
            <optgroup label={g.label}>
              {#each g.cells as c}<option value={String(c.id)}>{c.label}</option>{/each}
            </optgroup>
          {/each}
        </select>
        {#if errors.location_id}<small>{errors.location_id}</small>{:else}<small>変えると、この在庫をその場所へ移動します</small>{/if}
      </label>
      <label>
        この数以下で警告
        <input type="number" min="0" bind:value={form.low_threshold} oninput={() => clear('low_threshold')} aria-invalid={errors.low_threshold ? 'true' : undefined} placeholder="例: 10（空欄なら 0 個のときだけ）" />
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
    <button type="submit" aria-busy={busy} disabled={busy} style="width: 100%">保存する</button>
  </form>
{/if}
