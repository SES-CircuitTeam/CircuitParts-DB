-- 無料プランの一時停止（1 週間アクセスが無いと止まる）を防ぐための関数
-- GitHub Actions（.github/workflows/keepalive.yml）が 8 時間ごとに呼ぶ
-- Supabase ダッシュボードの SQL Editor に貼り付けて実行する

create or replace function public.keepalive()
returns timestamptz
language sql
stable
as $$
  select now()
$$;

-- ログインしていない状態（公開キーだけ）でも呼べるようにする。データには一切触れない
grant execute on function public.keepalive() to anon, authenticated;
