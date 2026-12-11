-- Apply after the initial Supabase setup. This news-only migration is safe to rerun.

create table if not exists public.news_articles (
  id uuid primary key default gen_random_uuid(),
  interest text not null check (interest in ('Musique', 'Voyage', 'Cuisine', 'Sport', 'Cinéma', 'Nature', 'Lecture', 'Art', 'Jeux', 'Mode')),
  language text not null check (language in ('fr', 'en')),
  title text not null check (char_length(title) between 1 and 500),
  description text not null default '' check (char_length(description) <= 2000),
  image_url text check (image_url is null or image_url ~* '^https?://'),
  article_url text not null check (article_url ~* '^https?://'),
  source_url text check (source_url is null or source_url ~* '^https?://'),
  source_avatar_url text check (source_avatar_url is null or source_avatar_url ~* '^https?://'),
  source_name text not null check (char_length(source_name) between 1 and 150),
  media_type text not null default 'article' check (media_type in ('article', 'video')),
  video_provider text check (video_provider is null or video_provider in ('youtube', 'dailymotion')),
  video_id text,
  embed_url text check (embed_url is null or embed_url ~* '^https://'),
  published_at timestamptz not null,
  expires_at timestamptz not null,
  image_fallback text check (image_fallback is null or image_fallback ~* '^https?://'),
  unique (interest, language, article_url)
);

alter table public.news_articles add column if not exists source_url text;
alter table public.news_articles add column if not exists source_avatar_url text;
alter table public.news_articles add column if not exists media_type text not null default 'article';
alter table public.news_articles add column if not exists video_provider text;
alter table public.news_articles add column if not exists video_id text;
alter table public.news_articles add column if not exists embed_url text;
alter table public.news_articles add column if not exists image_fallback text;

do $$
begin
  alter table public.news_articles
    add constraint news_articles_source_avatar_url_check
    check (source_avatar_url is null or source_avatar_url ~* '^https?://');
exception when duplicate_object then
  null;
end;
$$;

do $$
begin
  alter table public.news_articles
    add constraint news_articles_source_url_check
    check (source_url is null or source_url ~* '^https?://');
exception when duplicate_object then
  null;
end;
$$;

do $$
begin
  alter table public.news_articles
    add constraint news_articles_media_type_check check (media_type in ('article', 'video'));
exception when duplicate_object then
  null;
end;
$$;

do $$
begin
  alter table public.news_articles
    add constraint news_articles_video_provider_check
    check (video_provider is null or video_provider in ('youtube', 'dailymotion'));
exception when duplicate_object then
  null;
end;
$$;

do $$
begin
  alter table public.news_articles
    add constraint news_articles_video_id_check
    check (video_id is null or video_id ~ '^[A-Za-z0-9_-]+$');
exception when duplicate_object then
  null;
end;
$$;

do $$
begin
  alter table public.news_articles
    add constraint news_articles_embed_url_check
    check (embed_url is null or embed_url ~* '^https://');
exception when duplicate_object then
  null;
end;
$$;

create index if not exists news_articles_feed_idx
  on public.news_articles (language, interest, expires_at, published_at desc);

create table if not exists public.news_likes (
  article_id uuid not null references public.news_articles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (article_id, user_id)
);

create table if not exists public.news_comments (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.news_articles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists news_comments_article_created
  on public.news_comments (article_id, created_at desc);

alter table public.news_articles enable row level security;
alter table public.news_likes enable row level security;
alter table public.news_comments enable row level security;

revoke all on public.news_articles from public, anon, authenticated;
grant select, insert, update, delete on public.news_articles to service_role;
revoke all on public.news_likes, public.news_comments from public, anon, authenticated;
grant select, insert, delete on public.news_likes, public.news_comments to authenticated;

create table if not exists public.news_refresh_state (
  interest text not null check (interest in ('Musique', 'Voyage', 'Cuisine', 'Sport', 'Cinéma', 'Nature', 'Lecture', 'Art', 'Jeux', 'Mode')),
  language text not null check (language in ('fr', 'en')),
  refresh_token uuid,
  refreshing_until timestamptz,
  last_refreshed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (interest, language)
);

alter table public.news_refresh_state enable row level security;
revoke all on public.news_refresh_state from public, anon, authenticated;

create or replace function public.can_view_news_article(p_article_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.news_articles n
    join public.profiles p on p.id = (select auth.uid())
    where n.id = p_article_id
      and n.expires_at > now()
      and n.interest = any(coalesce(p.interests, array[]::text[]))
  );
$$;

revoke all on function public.can_view_news_article(uuid) from public, anon;
grant execute on function public.can_view_news_article(uuid) to authenticated;

drop policy if exists "Members can read likes on visible news articles" on public.news_likes;
create policy "Members can read likes on visible news articles"
  on public.news_likes for select to authenticated
  using (public.can_view_news_article(article_id));
drop policy if exists "Members can like visible news articles" on public.news_likes;
create policy "Members can like visible news articles"
  on public.news_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_view_news_article(article_id));
drop policy if exists "Members can remove their own news likes" on public.news_likes;
create policy "Members can remove their own news likes"
  on public.news_likes for delete to authenticated
  using (user_id = (select auth.uid()) and public.can_view_news_article(article_id));

drop policy if exists "Members can read comments on visible news articles" on public.news_comments;
create policy "Members can read comments on visible news articles"
  on public.news_comments for select to authenticated
  using (public.can_view_news_article(article_id));
drop policy if exists "Members can comment on visible news articles" on public.news_comments;
create policy "Members can comment on visible news articles"
  on public.news_comments for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and char_length(btrim(body)) between 1 and 500
    and public.can_view_news_article(article_id)
  );
drop policy if exists "Members can delete their own news comments" on public.news_comments;
create policy "Members can delete their own news comments"
  on public.news_comments for delete to authenticated
  using (user_id = (select auth.uid()));

drop function if exists public.get_my_news_feed(text, integer);
create function public.get_my_news_feed(p_language text, p_limit integer default 100)
returns table (
  id uuid,
  interest text,
  title text,
  description text,
  image_url text,
  image_fallback text,
  article_url text,
  source_url text,
  source_avatar_url text,
  source_name text,
  media_type text,
  video_provider text,
  video_id text,
  embed_url text,
  published_at timestamptz,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  if p_language is null or p_language not in ('fr', 'en') then
    raise exception 'Unsupported news language.';
  end if;

  return query
    with ranked_news as (
      select
        n.id,
        n.interest,
        n.title,
        n.description,
        n.image_url,
        n.image_fallback,
        n.article_url,
        n.source_url,
        n.source_avatar_url,
        n.source_name,
        n.media_type,
        n.video_provider,
        n.video_id,
        n.embed_url,
        n.published_at,
        n.expires_at,
        i.interest_order,
        row_number() over (
          partition by n.interest, coalesce(n.video_provider, 'rss')
          order by n.published_at desc
        ) as source_rank
      from public.profiles p
      cross join lateral unnest(p.interests) with ordinality as i(interest, interest_order)
      join public.news_articles n
        on n.interest = i.interest
        and n.language = p_language
      where p.id = (select auth.uid())
        and n.expires_at > now()
    )
    select
      n.id,
      n.interest,
      n.title,
      n.description,
      n.image_url,
      n.image_fallback,
      n.article_url,
      n.source_url,
      n.source_avatar_url,
      n.source_name,
      n.media_type,
      n.video_provider,
      n.video_id,
      n.embed_url,
      n.published_at,
      n.expires_at
    from ranked_news n
    where n.source_rank <= 3
    order by n.interest_order, n.published_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 100);
end;
$$;

create or replace function public.get_news_article_interactions(p_article_ids uuid[])
returns table (
  article_id uuid,
  like_count integer,
  comment_count integer,
  liked_by_me boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;

  return query
    select
      n.id,
      (select count(*)::integer from public.news_likes l where l.article_id = n.id),
      (select count(*)::integer from public.news_comments c where c.article_id = n.id),
      exists (
        select 1
        from public.news_likes l
        where l.article_id = n.id
          and l.user_id = (select auth.uid())
      )
    from public.news_articles n
    where n.id = any(coalesce(p_article_ids, array[]::uuid[]))
      and public.can_view_news_article(n.id);
end;
$$;

create or replace function public.list_news_article_comments(p_article_id uuid)
returns table (
  user_id uuid,
  display_name text,
  avatar_url text,
  body text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  if not public.can_view_news_article(p_article_id) then
    raise exception 'News article is unavailable.';
  end if;

  return query
    select p.id, p.display_name, p.avatar_url, c.body, c.created_at
    from public.news_comments c
    join public.profiles p on p.id = c.user_id
    where c.article_id = p_article_id
    order by c.created_at desc
    limit 100;
end;
$$;

revoke all on function public.get_news_article_interactions(uuid[]) from public, anon;
revoke all on function public.list_news_article_comments(uuid) from public, anon;
grant execute on function public.get_news_article_interactions(uuid[]) to authenticated;
grant execute on function public.list_news_article_comments(uuid) to authenticated;

create or replace function public.claim_news_refresh(p_interest text, p_language text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new_token uuid := gen_random_uuid();
  v_claimed_token uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  if p_interest is null or p_language is null or p_language not in ('fr', 'en') then
    raise exception 'Invalid news refresh request.';
  end if;
  if not exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p_interest = any(p.interests)
  ) then
    raise exception 'News interest is not in your profile.';
  end if;

  insert into public.news_refresh_state (interest, language, refresh_token, refreshing_until)
  values (p_interest, p_language, v_new_token, now() + interval '3 minutes')
  on conflict (interest, language) do nothing;
  if found then
    return v_new_token;
  end if;

  update public.news_refresh_state
  set refresh_token = v_new_token,
      refreshing_until = now() + interval '3 minutes',
      updated_at = now()
  where interest = p_interest
    and language = p_language
    and (refreshing_until is null or refreshing_until <= now())
    and (last_refreshed_at is null or last_refreshed_at <= now() - interval '23 hours')
  returning refresh_token into v_claimed_token;

  return v_claimed_token;
end;
$$;

create or replace function public.finish_news_refresh(
  p_interest text,
  p_language text,
  p_refresh_token uuid,
  p_success boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  update public.news_refresh_state
  set refresh_token = null,
      refreshing_until = null,
      last_refreshed_at = case when p_success then now() else last_refreshed_at end,
      updated_at = now()
  where interest = p_interest
    and language = p_language
    and refresh_token = p_refresh_token;

  if not found then
    raise exception 'News refresh lock has expired.';
  end if;
end;
$$;

revoke all on function public.claim_news_refresh(text, text) from public, anon;
revoke all on function public.finish_news_refresh(text, text, uuid, boolean) from public, anon;
grant execute on function public.claim_news_refresh(text, text) to authenticated;
grant execute on function public.finish_news_refresh(text, text, uuid, boolean) to authenticated;
revoke all on function public.get_my_news_feed(text, integer) from public, anon;
grant execute on function public.get_my_news_feed(text, integer) to authenticated;

-- NEWS_REFRESH_SECRET must also exist in Vault as munu_news_refresh_secret.
-- The service-role key must already be in Vault as munu_service_role_key.
do $$
declare
  existing_job record;
  has_service_key boolean;
  has_refresh_secret boolean;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'munu-refresh-news'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;

  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'munu_service_role_key' and decrypted_secret <> ''
  ) into has_service_key;
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'munu_news_refresh_secret' and decrypted_secret <> ''
  ) into has_refresh_secret;

  if has_service_key and has_refresh_secret then
    perform cron.schedule(
      'munu-refresh-news',
      '*/15 * * * *',
      $job$
        select net.http_post(
          url := 'https://betxljlgujauenqujrje.supabase.co/functions/v1/news-refresh',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'munu_service_role_key'),
            'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'munu_service_role_key'),
            'x-news-refresh-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'munu_news_refresh_secret')
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 120000
        );
      $job$
    );
  else
    raise notice 'News refresh is not scheduled. Add both required secrets to Supabase Vault, then rerun this migration.';
  end if;
end;
$$;

notify pgrst, 'reload schema';
