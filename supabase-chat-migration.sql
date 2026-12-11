begin;

alter table public.conversation_members
  add column if not exists last_read_at timestamptz not null default now();

drop function if exists public.list_my_conversations();
create function public.list_my_conversations()
returns table (
  conversation_id uuid,
  other_user_id uuid,
  display_name text,
  avatar_url text,
  last_message text,
  last_message_at timestamptz,
  unread_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    mine.conversation_id,
    other_member.user_id,
    p.display_name,
    p.avatar_url,
    latest.body,
    latest.created_at,
    unread.unread_count
  from public.conversation_members mine
  join public.conversation_members other_member
    on other_member.conversation_id = mine.conversation_id
   and other_member.user_id <> mine.user_id
  join public.profiles p on p.id = other_member.user_id
  left join lateral (
    select m.body, m.created_at
    from public.messages m
    where m.conversation_id = mine.conversation_id
    order by m.created_at desc
    limit 1
  ) latest on true
  left join lateral (
    select count(*)::integer as unread_count
    from public.messages unread
    where unread.conversation_id = mine.conversation_id
      and unread.sender_id <> (select auth.uid())
      and unread.created_at > mine.last_read_at
  ) unread on true
  where mine.user_id = (select auth.uid())
    and public.is_conversation_member(mine.conversation_id, (select auth.uid()))
  order by coalesce(latest.created_at, now()) desc;
$$;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;

  update public.conversation_members
  set last_read_at = clock_timestamp()
  where conversation_id = p_conversation_id
    and user_id = (select auth.uid());

  if not found then
    raise exception 'Conversation not found or access denied.';
  end if;
end;
$$;

revoke all on function public.list_my_conversations() from public, anon;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.list_my_conversations() to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'munu-voice-notes',
  'munu-voice-notes',
  false,
  10485760,
  array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Conversation members can read voice notes" on storage.objects;
create policy "Conversation members can read voice notes"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'munu-voice-notes'
    and case
      when cardinality(storage.foldername(name)) = 2
        and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.is_conversation_member((storage.foldername(name))[1]::uuid, (select auth.uid()))
      else false
    end
  );

drop policy if exists "Members can upload their conversation voice notes" on storage.objects;
create policy "Members can upload their conversation voice notes"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'munu-voice-notes'
    and case
      when cardinality(storage.foldername(name)) = 2
        and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and (storage.foldername(name))[2] = (select auth.uid())::text
      then public.is_conversation_member((storage.foldername(name))[1]::uuid, (select auth.uid()))
      else false
    end
  );

drop policy if exists "Members can delete unused conversation voice notes" on storage.objects;
create policy "Members can delete unused conversation voice notes"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'munu-voice-notes'
    and case
      when cardinality(storage.foldername(name)) = 2
        and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and (storage.foldername(name))[2] = (select auth.uid())::text
      then public.is_conversation_member((storage.foldername(name))[1]::uuid, (select auth.uid()))
        and not exists (
          select 1
          from public.messages
          where conversation_id = (storage.foldername(name))[1]::uuid
            and body = 'voice-note:' || name
        )
      else false
    end
  );

commit;