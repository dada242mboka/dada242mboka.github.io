-- Apply after the existing Supabase news migration.
begin;

drop function if exists public.get_my_news_feed(text, integer, integer);
create function public.get_my_news_feed(
  p_language text,
  p_limit integer,
  p_offset integer
)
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
  if p_limit is null or p_limit < 1 or p_limit > 24 then
    raise exception 'News page size must be between 1 and 24.';
  end if;
  if p_offset is null or p_offset < 0 then
    raise exception 'News page offset must be non-negative.';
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
          order by n.published_at desc, n.id desc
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
    where n.source_rank <= 20
    order by n.interest_order, n.published_at desc, n.id desc
    limit p_limit
    offset p_offset;
end;
$$;

revoke all on function public.get_my_news_feed(text, integer, integer) from public, anon, authenticated;
grant execute on function public.get_my_news_feed(text, integer, integer) to authenticated;

notify pgrst, 'reload schema';
commit;
