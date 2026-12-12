<script>
  import { onMount } from 'svelte';
  import {
    listLocations,
    groupLocations,
    countStockByLocation,
    searchStock,
    isLow,
    stockLabel,
    createShelf,
    deleteShelf,
    deleteLocation,
  } from '../lib/api.js';
  import { role } from '../lib/role.svelte.js';
  import ConfirmDialog from '../lib/ConfirmDialog.svelte';

  let locations = $state([]);
  let counts = $state({});
  let loaded = $state(false);
  let selected = $state(null); // 開いているセル（groupLocations の cells の 1 つ）
  let items = $state([]);
  let itemsLoaded = $state(false);
  let error = $state('');
  let notice = $state('');
  let confirm = $state(null);

  // 棚の作成（管理者）
  let code = $state('');
  let cellCount = $state(21);
  let creating = $state(false);
  let createError = $state('');

  const groups = $derived(groupLocations(locations));

  async function load() {
    error = '';
    try {
      [locations, counts] = await Promise.all([listLocations(), countStockByLocation()]);
    } catch (e) {
      error = e.message;
    }
    loaded = true;
  }

  async function open(cell) {
    selected = cell;
    items = [];
    itemsLoaded = false;
    notice = '';
    try {
      items = await searchStock('', { locationId: cell.id });
    } catch (e) {
      error = e.message;
    }
    itemsLoaded = true;
  }

  function showNotice(message) {
    notice = message;
    setTimeout(() => {
      if (notice === message) notice = '';
    }, 4000);
  }

  async function create(e) {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    const n = Number(cellCount);
    createError = '';
    if (!/^[A-Z0-9]{1,3}$/.test(c)) {
      createError = '棚の記号は英数字 1〜3 文字にしてください（例: A）';
      return;
    }
    if (!Number.isInteger(n) || n < 1 || n > 200) {
      createError = 'セルの数は 1〜200 にしてください';
      return;
    }
    creating = true;
    try {
      const added = await createShelf(c, n);
      showNotice(added ? `棚 ${c} に ${c}-1〜${c}-${n} のうち ${added} 個のセルを作りました` : `棚 ${c} のセルはすでにそろっています`);
      code = '';
      await load();
    } catch (err) {
      createError = err.message;
    }
    creating = false;
  }

  function askDeleteShelf(group) {
    confirm = {
      title: '棚を削除',
      message: `棚 ${group.shelf.path} と、そのセル ${group.cells.length} 個を削除します。元に戻せません。`,
      okLabel: '削除する',
      danger: true,
      run: async () => {
        await deleteShelf(group.shelf.id, group.cells.map((c) => c.id));
        showNotice(`棚 ${group.shelf.path} を削除しました`);
        await load();
      },
    };
  }

  function askDeleteCell(cell) {
    confirm = {
      title: '場所を削除',
      message: `「${cell.label}」を削除します。元に戻せません。`,
      okLabel: '削除する',
      danger: true,
      run: async () => {
        await deleteLocation(cell.id);
        selected = null;
        showNotice(`「${cell.label}」を削除しました`);
        await load();
      },
    };
  }

  const shelfInUse = (group) => group.cells.some((c) => counts[c.id]);

  onMount(load);
</script>

{#if selected}
  <button class="link" onclick={() => (selected = null)}>← 戻る</button>
  <h3 style="margin-top: 1rem">{selected.label}</h3>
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

  <!-- 「その他」の場所（棚の外の古い場所）だけは 1 つずつ消せるようにする -->
  {#if role.admin && itemsLoaded && selected.parent_id == null}
    <div class="danger-zone">
      {#if items.length}
        <button class="outline danger-button" disabled>場所を削除（管理者）</button>
        <p class="muted" style="width: 100%">部品が残っています。先に移動してください。</p>
      {:else}
        <button class="outline danger-button" onclick={() => askDeleteCell(selected)}>場所を削除（管理者）</button>
      {/if}
    </div>
  {/if}
{:else}
  {#if notice}<div class="notice" role="status">{notice}</div>{/if}
  <h3>保管場所</h3>

  {#if !loaded}
    <p aria-busy="true"></p>
  {:else if groups.length === 0}
    <p class="muted">まだ棚がありません。{role.admin ? '下の「棚を作成」から作ってください。' : '管理者に作成を依頼してください。'}</p>
  {/if}

  {#each groups as g (g.shelf?.id ?? 'others')}
    <section class="shelf">
      <div class="row" style="justify-content: space-between">
        <h4>{g.label}</h4>
        {#if role.admin && g.shelf}
          {#if shelfInUse(g)}
            <small class="muted">部品が入っているので削除できません</small>
          {:else}
            <button class="link danger" onclick={() => askDeleteShelf(g)}>棚を削除</button>
          {/if}
        {/if}
      </div>
      <div class="cells">
        {#each g.cells as c (c.id)}
          <button class="cell" class:empty={!counts[c.id]} onclick={() => open(c)}>
            {c.label}
            {#if counts[c.id]}<small>{counts[c.id]}</small>{/if}
          </button>
        {/each}
      </div>
    </section>
  {/each}

  {#if role.admin}
    <details style="margin-top: 1.5rem">
      <summary>棚を作成（管理者）</summary>
      <form onsubmit={create} novalidate>
        <div class="grid">
          <label>
            <span class="req">棚の記号</span>
            <input bind:value={code} placeholder="例: A" maxlength="3" autocapitalize="characters" />
          </label>
          <label>
            <span class="req">セルの数</span>
            <input type="number" min="1" max="200" bind:value={cellCount} />
          </label>
        </div>
        <small class="muted">「A」と「21」なら A-1〜A-21 を作ります。同じ記号の棚がすでにあれば、足りないセルだけを足します。</small>
        {#if createError}<p class="danger">{createError}</p>{/if}
        <button type="submit" aria-busy={creating} disabled={creating} style="margin-top: 0.8rem">作成</button>
      </form>
    </details>
  {/if}
{/if}

{#if error}<p class="danger">{error}</p>{/if}

<ConfirmDialog bind:confirm />
