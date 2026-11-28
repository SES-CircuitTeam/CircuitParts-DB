<script>
  // 削除などの前に出す確認ダイアログ
  // confirm: { title, message, okLabel, danger, run } または null
  // run() が投げたエラーはダイアログの中に表示する
  let { confirm = $bindable(null) } = $props();

  let busy = $state(false);
  let error = $state('');

  function close() {
    if (busy) return;
    error = '';
    confirm = null;
  }

  async function ok() {
    busy = true;
    error = '';
    try {
      await confirm.run();
      busy = false;
      confirm = null;
    } catch (e) {
      busy = false;
      error = e.message;
    }
  }
</script>

{#if confirm}
  <dialog open onclose={close}>
    <article>
      <h3>{confirm.title}</h3>
      <p>{confirm.message}</p>
      {#if error}<p class="danger">{error}</p>{/if}
      <footer>
        <button class="secondary" disabled={busy} onclick={close}>やめる</button>
        <button class:danger-button={confirm.danger} aria-busy={busy} disabled={busy} onclick={ok}>{confirm.okLabel}</button>
      </footer>
    </article>
  </dialog>
{/if}
