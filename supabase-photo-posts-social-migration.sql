create table if not exists public.photo_post_likes (
  post_id uuid not null references public.photo_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.photo_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.photo_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists photo_post_comments_post_created
  on public.photo_post_comments (post_id, created_at desc);

alter table public.photo_post_likes enable row level security;
alter table public.photo_post_comments enable row level security;

revoke all on public.photo_post_likes, public.photo_post_comments from public, anon, authenticated;
grant select, insert, delete on public.photo_post_likes, public.photo_post_comments to authenticated;

drop policy if exists "Members can read likes on visible photo posts" on public.photo_post_likes;
create policy "Members can read likes on visible photo posts"
  on public.photo_post_likes for select to authenticated
  using (exists (
    select 1 from public.photo_posts p
    where p.id = post_id
      and p.expires_at > now()
      and public.can_view_photo_post(p.id)
  ));

drop policy if exists "Members can like visible photo posts" on public.photo_post_likes;
create policy "Members can like visible photo posts"
  on public.photo_post_likes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.photo_posts p
      where p.id = post_id
        and p.expires_at > now()
        and public.can_view_photo_post(p.id)
    )
  );

drop policy if exists "Members can remove their own photo post likes" on public.photo_post_likes;
create policy "Members can remove their own photo post likes"
  on public.photo_post_likes for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Members can read comments on visible photo posts" on public.photo_post_comments;
create policy "Members can read comments on visible photo posts"
  on public.photo_post_comments for select to authenticated
  using (exists (
    select 1 from public.photo_posts p
    where p.id = post_id
      and p.expires_at > now()
      and public.can_view_photo_post(p.id)
  ));

drop policy if exists "Members can comment on visible photo posts" on public.photo_post_comments;
create policy "Members can comment on visible photo posts"
  on public.photo_post_comments for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and char_length(btrim(body)) between 1 and 500
    and exists (
      select 1 from public.photo_posts p
      where p.id = post_id
        and p.expires_at > now()
        and public.can_view_photo_post(p.id)
    )
  );

drop policy if exists "Members can delete their own photo post comments" on public.photo_post_comments;
create policy "Members can delete their own photo post comments"
  on public.photo_post_comments for delete to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.get_photo_post_interactions(p_post_ids uuid[])
returns table (
  post_id uuid,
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
      p.id,
      (select count(*)::integer from public.photo_post_likes l where l.post_id = p.id),
      (select count(*)::integer from public.photo_post_comments c where c.post_id = p.id),
      exists (
        select 1
        from public.photo_post_likes l
        where l.post_id = p.id
          and l.user_id = (select auth.uid())
      )
    from public.photo_posts p
    where p.id = any(coalesce(p_post_ids, array[]::uuid[]))
      and p.expires_at > now()
      and public.can_view_photo_post(p.id);
end;
$$;

create or replace function public.list_photo_post_comments(p_post_id uuid)
returns table (
  comment_id uuid,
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
  if not exists (
    select 1
    from public.photo_posts p
    where p.id = p_post_id
      and p.expires_at > now()
      and public.can_view_photo_post(p.id)
  ) then
    raise exception 'Photo post is unavailable.';
  end if;

  return query
    select
      c.id,
      p.id,
      case when public.can_view_profile_avatar(p.id::text) then p.display_name else 'Membre' end,
      case when public.can_view_profile_avatar(p.id::text) then p.avatar_url else null end,
      c.body,
      c.created_at
    from public.photo_post_comments c
    join public.profiles p on p.id = c.user_id
    where c.post_id = p_post_id
    order by c.created_at desc
    limit 100;
end;
$$;

revoke all on function public.get_photo_post_interactions(uuid[]) from public, anon;
revoke all on function public.list_photo_post_comments(uuid) from public, anon;
grant execute on function public.get_photo_post_interactions(uuid[]) to authenticated;
grant execute on function public.list_photo_post_comments(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'photo_posts'
    ) then
    alter publication supabase_realtime add table public.photo_posts;
  end if;
end;
$$;

notify pgrst, 'reload schema';
