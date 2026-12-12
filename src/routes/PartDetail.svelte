<script>
  import { onMount } from 'svelte';
  import { adjustStock, isLow, stockLabel, locationLabel, getStock, listStockOfPart, removeStock, deletePart } from '../lib/api.js';
  import { role } from '../lib/role.svelte.js';
  import ConfirmDialog from '../lib/ConfirmDialog.svelte';
  import PartEdit from './PartEdit.svelte';

  // onback(message): 戻るときに一覧へ出すお知らせ（無ければ undefined）
  let { row: initialRow, onback } = $props();

  // 表示中の行。編集のあとは DB から読み直す
  let row = $state(null);
  let places = $state([]);
  let editing = $state(false);
  let busy = $state(false);
  let error = $state('');
  let confirm = $state(null);

  const others = $derived(row ? places.filter((p) => p.stock_id !== row.stock_id) : []);

  async function reload(stockId) {
    error = '';
    try {
      const fresh = await getStock(stockId);
      if (!fresh) {
        onback('この在庫はほかの人が削除しました');
        return;
      }
      row = fresh;
      places = await listStockOfPart(fresh.part_id);
    } catch (e) {
      error = e.message;
    }
  }

  onMount(() => {
    row = initialRow;
    reload(initialRow.stock_id);
  });

  async function change(delta) {
    busy = true;
    error = '';
    try {
      row.quantity = await adjustStock(row.stock_id, delta);
    } catch (e) {
      error = e.message;
    }
    busy = false;
  }

  function askRemove() {
    confirm = {
      title: 'この場所から外す',
      message: `「${row.name}」を「${locationLabel(row.location_path)}」から外します。ほかの場所の在庫と部品の情報は残ります。`,
      okLabel: '外す',
      danger: true,
      run: async () => {
        await removeStock(row.stock_id);
        onback(`「${row.name}」を「${locationLabel(row.location_path)}」から外しました`);
      },
    };
  }

  function askDelete() {
    const where = places.length > 1 ? `${places.length} か所すべての在庫` : '在庫';
    confirm = {
      title: '部品を削除',
      message: `「${row.name}」を削除します。${where}も一緒に消え、元に戻せません。`,
      okLabel: '削除する',
      danger: true,
      run: async () => {
        await deletePart(row.part_id);
        onback(`「${row.name}」を削除しました`);
      },
    };
  }

  async function closeEdit(saved) {
    editing = false;
    if (saved) await reload(row.stock_id);
  }

  function timeAgo(iso) {
    const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (min < 60) return `${Math.max(min, 0)} 分前`;
    if (min < 60 * 24) return `${Math.round(min / 60)} 時間前`;
    return `${Math.round(min / 60 / 24)} 日前`;
  }
</script>

{#if !row}
  <p aria-busy="true">読み込み中</p>
{:else if editing}
  <PartEdit {row} onclose={closeEdit} />
{:else}
  <div class="row" style="justify-content: space-between">
    <button class="link" onclick={() => onback()}>← 戻る</button>
    <button class="link" onclick={() => (editing = true)}>編集</button>
  </div>

  <hgroup style="margin-top: 1rem">
    <h3>{row.name}</h3>
    <p>{[row.part_number, row.manufacturer, row.category].filter(Boolean).join(' ・ ')}</p>
  </hgroup>

  {#if row.description}<p>{row.description}</p>{/if}

  <article>
    <small class="muted">場所</small>
    <div><strong>{locationLabel(row.location_path)}</strong></div>
    {#if others.length}
      <small class="muted">ほかの場所: {others.map((p) => `${locationLabel(p.location_path)}（${p.quantity} 個）`).join('、')}</small>
    {/if}
  </article>

  <div class="stepper">
    <button class="secondary" disabled={busy || row.quantity === 0} onclick={() => change(-1)} aria-label="1 個減らす">−</button>
    <div class="qty" class:danger={isLow(row)}>
      {row.quantity}
      {#if stockLabel(row)}<small class="qty-label">{stockLabel(row)}</small>{/if}
    </div>
    <button class="secondary" disabled={busy} onclick={() => change(1)} aria-label="1 個増やす">＋</button>
  </div>
  {#if error}<p class="danger">{error}</p>{/if}

  {#if row.datasheet_url}
    <p style="margin-top: 1rem"><a href={row.datasheet_url} target="_blank" rel="noopener">データシート</a></p>
  {/if}

  <p class="muted" style="margin-top: 1rem">最終更新: {row.updated_by ?? '不明'} ・ {timeAgo(row.updated_at)}</p>

  <div class="danger-zone">
    {#if others.length}
      <button class="outline secondary" onclick={askRemove}>この場所から外す</button>
    {:else}
      <p class="muted">使い切ったときは数を 0 にすると「在庫切れ」として残ります。</p>
    {/if}
    {#if role.admin}
      <button class="outline danger-button" onclick={askDelete}>部品を削除（管理者）</button>
    {/if}
  </div>
{/if}

<ConfirmDialog bind:confirm />
