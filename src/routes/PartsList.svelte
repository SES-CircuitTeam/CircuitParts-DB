<script>
  import { onMount } from 'svelte';
  import { searchStock, isLow, stockLabel, locationLabel } from '../lib/api.js';
  import PartDetail from './PartDetail.svelte';
  import AddPart from './AddPart.svelte';

  let q = $state('');
  let rows = $state([]);
  let loading = $state(false);
  let error = $state('');
  let selected = $state(null);
  let adding = $state(false);
  let notice = $state('');
  // 在庫切れを隠すかどうか（この端末に覚えておく）
  let hideEmpty = $state(localStorage.getItem('hideEmpty') === '1');
  let timer;
  let noticeTimer;

  const shown = $derived(hideEmpty ? rows.filter((r) => r.quantity > 0) : rows);
  const hiddenCount = $derived(rows.length - shown.length);

  function toggleHide() {
    localStorage.setItem('hideEmpty', hideEmpty ? '1' : '0');
  }

  function showNotice(message) {
    if (!message) return;
    notice = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice = ''), 4000);
  }

  function closeAdd(savedName) {
    adding = false;
    if (savedName) showNotice(`「${savedName}」を登録しました`);
    load();
  }

  function closeDetail(message) {
    selected = null;
    showNotice(message);
    load();
  }

  async function load() {
    loading = true;
    error = '';
    try {
      rows = await searchStock(q);
    } catch (e) {
      error = e.message;
    }
    loading = false;
  }

  function onInput() {
    clearTimeout(timer);
    timer = setTimeout(load, 250);
  }

  onMount(load);
</script>

{#if selected}
  <PartDetail row={selected} onback={closeDetail} />
{:else if adding}
  <AddPart onclose={closeAdd} />
{:else}
  {#if notice}<div class="notice" role="status">{notice}</div>{/if}
  <div class="row">
    <input type="search" bind:value={q} oninput={onInput} placeholder="品番・名前・カテゴリ・場所（A-12 など）で検索" />
    <button onclick={() => (adding = true)} style="white-space: nowrap">＋ 追加</button>
  </div>

  <label class="toggle">
    <input type="checkbox" role="switch" bind:checked={hideEmpty} onchange={toggleHide} />
    在庫切れを隠す{#if hideEmpty && hiddenCount}<span class="muted">（{hiddenCount} 件）</span>{/if}
  </label>

  {#if error}<p class="danger">{error}</p>{/if}
  {#if loading && rows.length === 0}<p aria-busy="true"></p>{/if}

  <ul class="list" style="margin-top: 1rem">
    {#each shown as r (r.stock_id)}
      <li>
        <button class="item" onclick={() => (selected = r)}>
          <div class="title">{r.name}{#if r.part_number && r.part_number !== r.name}<span class="muted"> {r.part_number}</span>{/if}</div>
          <div class="muted" class:danger={isLow(r)}>
            {locationLabel(r.location_path)} ・ {r.quantity} 個{#if stockLabel(r)}（{stockLabel(r)}）{/if}
          </div>
        </button>
      </li>
    {:else}
      {#if !loading && hiddenCount}
        <li class="muted" style="cursor: default">表示できる部品がありません（在庫切れの {hiddenCount} 件を隠しています）。</li>
      {:else if !loading}
        <li class="muted" style="cursor: default">見つかりませんでした。「＋ 追加」から登録できます。</li>
      {/if}
    {/each}
  </ul>
{/if}
