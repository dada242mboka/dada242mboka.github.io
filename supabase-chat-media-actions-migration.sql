-- Apply after the existing Supabase chat setup and media migrations.
begin;

create table if not exists public.message_deletions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create index if not exists message_deletions_user_message_idx
  on public.message_deletions (user_id, message_id);

alter table public.message_deletions enable row level security;
revoke all on public.message_deletions from anon, authenticated;
grant select, insert, delete on public.message_deletions to authenticated;

drop policy if exists "Members can read their own media deletion markers" on public.message_deletions;
create policy "Members can read their own media deletion markers"
  on public.message_deletions for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Members can hide conversation media for themselves" on public.message_deletions;
create policy "Members can hide conversation media for themselves"
  on public.message_deletions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.messages m
      where m.id = message_id
        and (
          m.body like 'media-message:image:%'
          or m.body like 'media-message:video:%'
        )
        and public.is_conversation_member(m.conversation_id, (select auth.uid()))
    )
  );

drop policy if exists "Members can unhide their own media deletion markers" on public.message_deletions;
create policy "Members can unhide their own media deletion markers"
  on public.message_deletions for delete to authenticated
  using (user_id = (select auth.uid()));

grant update (body) on public.messages to authenticated;
drop policy if exists "Members can delete their own conversation media for everyone" on public.messages;
create policy "Members can delete their own conversation media for everyone"
  on public.messages for update to authenticated
  using (
    sender_id = (select auth.uid())
    and public.is_conversation_member(conversation_id, (select auth.uid()))
    and (
      body like 'media-message:image:%'
      or body like 'media-message:video:%'
    )
  )
  with check (
    sender_id = (select auth.uid())
    and public.is_conversation_member(conversation_id, (select auth.uid()))
    and body = 'media-deleted'
  );

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'message_deletions'
    ) then
    execute 'alter publication supabase_realtime add table public.message_deletions';
  end if;
end
$$;

commit;
