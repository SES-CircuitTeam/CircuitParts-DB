<script>
  import { onMount } from 'svelte';
  import { supabase } from './lib/supabase.js';
  import { role } from './lib/role.svelte.js';
  import Login from './routes/Login.svelte';
  import PartsList from './routes/PartsList.svelte';
  import Locations from './routes/Locations.svelte';
  import Scan from './routes/Scan.svelte';

  let loaded = $state(false);
  let session = $state(null);
  // null: 確認中 / true: 部員 / false: 権限なし
  let member = $state(null);
  let tab = $state('list');

  // アイコンは SVG の path（24x24、線のみ）
  const tabs = [
    { id: 'list', label: '一覧', icon: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01' },
    { id: 'scan', label: 'スキャン', icon: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10' },
    { id: 'locations', label: '場所', icon: 'M12 21s-6-5.3-6-10.5a6 6 0 0 1 12 0C18 15.7 12 21 12 21zM12 12.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z' },
  ];

  async function checkMember() {
    if (!session) {
      member = null;
      role.admin = false;
      return;
    }
    const [m, a] = await Promise.all([supabase.rpc('is_member'), supabase.rpc('is_admin')]);
    role.admin = !a.error && a.data === true;
    member = !m.error && m.data === true;
  }

  onMount(() => {
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      const changedUser = s?.user?.id !== session?.user?.id;
      session = s;
      loaded = true;
      // コールバック内で直接 Supabase を呼ぶとロックが絡むので次のタスクに回す
      if (changedUser) setTimeout(checkMember, 0);
    });
    return () => data.subscription.unsubscribe();
  });

  function signOut() {
    supabase.auth.signOut();
  }
</script>

{#if !loaded}
  <main class="container"><p aria-busy="true">読み込み中</p></main>
{:else if !session}
  <Login />
{:else if member === null}
  <main class="container"><p aria-busy="true">権限を確認中</p></main>
{:else if member === false}
  <main class="container">
    <article>
      <h3>このアカウントには権限がありません</h3>
      <p>{session.user.email} は部員として登録されていません。部のアカウントでログインし直すか、管理者に追加を依頼してください。</p>
      <button class="secondary" onclick={signOut}>ログアウト</button>
    </article>
  </main>
{:else}
  <main class="container">
    {#if tab === 'list'}
      <PartsList />
    {:else if tab === 'scan'}
      <Scan />
    {:else}
      <Locations />
    {/if}
    <p class="muted" style="margin-top:2rem">
      {session.user.email} ・ <button class="link" onclick={signOut}>ログアウト</button>
    </p>
  </main>
  <nav class="tabs">
    {#each tabs as t}
      <button class:active={tab === t.id} onclick={() => (tab = t.id)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={t.icon} /></svg>{t.label}
      </button>
    {/each}
  </nav>
{/if}
