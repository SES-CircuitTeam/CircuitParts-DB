<script>
  import { onMount } from 'svelte';
  import { supabase } from '../lib/supabase.js';
  import { listLocations, searchStock, isLow, stockLabel, deleteLocation } from '../lib/api.js';
  import { role } from '../lib/role.svelte.js';
  import ConfirmDialog from '../lib/ConfirmDialog.svelte';

  let locations = $state([]);
  let loaded = $state(false);
  let selected = $state(null);
  let items = $state([]);
  let itemsLoaded = $state(false);
  let newName = $state('');
  let newParent = $state('');
  let busy = $state(false);
  let error = $state('');
  let notice = $state('');
  let confirm = $state(null);

  const depth = (path) => path.split(' › ').length - 1;
  const leaf = (path) => path.split(' › ').at(-1);
  const children = $derived(selected ? locations.filter((l) => l.parent_id === selected.id) : []);

  async function load() {
    try {
      locations = await listLocations();
    } catch (e) {
      error = e.message;
    }
    loaded = true;
  }

  async function open(loc) {
    selected = loc;
    items = [];
    itemsLoaded = false;
    notice = '';
    try {
      items = await searchStock('', { locationId: loc.id });
    } catch (e) {
      error = e.message;
    }
    itemsLoaded = true;
  }

  async function add(e) {
    e.preventDefault();
    busy = true;
    error = '';
    const { error: err } = await supabase.from('locations').insert({
      name: newName.trim(),
      parent_id: newParent ? Number(newParent) : null,
    });
    busy = false;
    if (err) {
      error = err.code === '23505' ? '同じ場所に同じ名前があります。' : err.message;
      return;
    }
    newName = '';
    load();
  }

  function askDelete() {
    const loc = selected;
    confirm = {
      title: '場所を削除',
      message: `「${loc.path}」を削除します。元に戻せません。`,
      okLabel: '削除する',
      danger: true,
      run: async () => {
        await deleteLocation(loc.id);
        selected = null;
        notice = `「${loc.path}」を削除しました`;
        await load();
      },
    };
  }

  onMount(load);
</script>

{#if selected}
  <button class="link" onclick={() => (selected = null)}>← 戻る</button>
  <h3 style="margin-top: 1rem">{selected.path}</h3>
  <ul class="list">
    {#each items as r (r.stock_id)}
      <li style="cursor: default">
        <div class="title">{r.name}</div>
        <div class="muted" class:danger={isLow(r)}>
          {r.part_number ?? ''} ・ {r.quantity} 個{#if stockLabel(r)}（{stockLabel(r)}）{/if}
        </div>
      </li>
    {:else}
      {#if itemsLoaded}
        <li class="muted" style="cursor: default">この場所には部品が登録されていません。</li>
      {:else}
        <li aria-busy="true" style="cursor: default"></li>
      {/if}
    {/each}
  </ul>

  {#if role.admin && itemsLoaded}
    <div class="danger-zone">
      {#if items.length || children.length}
        <button class="outline danger-button" disabled>場所を削除（管理者）</button>
        <p class="muted" style="width: 100%">
          {items.length ? '部品が残っています。' : ''}{children.length ? '下に別の場所があります。' : ''}先に移動してください。
        </p>
      {:else}
        <button class="outline danger-button" onclick={askDelete}>場所を削除（管理者）</button>
      {/if}
    </div>
  {/if}
{:else}
  {#if notice}<div class="notice" role="status">{notice}</div>{/if}
  <h3>保管場所</h3>
  <ul class="list">
    {#each locations as l (l.id)}
      <li style="padding-left: {depth(l.path) * 1.2}rem">
        <button class="item" onclick={() => open(l)}>{depth(l.path) > 0 ? '└ ' : ''}{leaf(l.path)}</button>
      </li>
    {:else}
      {#if loaded}
        <li class="muted" style="cursor: default">まだ場所がありません。下のフォームから「部室」などを作成してください。</li>
      {:else}
        <li aria-busy="true" style="cursor: default"></li>
      {/if}
    {/each}
  </ul>

  <details style="margin-top: 1.5rem">
    <summary>場所を追加</summary>
    <form onsubmit={add}>
      <label>
        親の場所
        <select bind:value={newParent}>
          <option value="">（いちばん上）</option>
          {#each locations as l}<option value={String(l.id)}>{l.path}</option>{/each}
        </select>
      </label>
      <label><span class="req">名前</span> <input required bind:value={newName} placeholder="例: 引き出し 3" /></label>
      <button type="submit" aria-busy={busy} disabled={busy}>追加</button>
    </form>
  </details>
{/if}

{#if error}<p class="danger">{error}</p>{/if}

<ConfirmDialog bind:confirm />
