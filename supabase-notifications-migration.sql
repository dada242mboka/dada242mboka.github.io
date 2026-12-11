-- Apply after the initial Supabase setup to add a persistent, user-managed notification history.

create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (
    event_type in ('friend_request', 'friend_request_accepted', 'friend_request_rejected', 'message')
  ),
  friendship_id uuid references public.friendships(id) on delete set null,
  resolution_status text check (resolution_status in ('accepted', 'rejected')),
  message_id uuid references public.messages(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (
    (event_type = 'message' and friendship_id is null)
    or (event_type <> 'message' and message_id is null)
  )
);

create unique index if not exists user_notifications_friendship_event_unique
  on public.user_notifications (user_id, event_type, friendship_id, created_at)
  where friendship_id is not null;
create unique index if not exists user_notifications_message_unique
  on public.user_notifications (user_id, message_id)
  where message_id is not null;
create index if not exists user_notifications_history_idx
  on public.user_notifications (user_id, created_at desc)
  where deleted_at is null;

alter table public.user_notifications enable row level security;
revoke all on public.user_notifications from public, anon, authenticated;
grant select on public.user_notifications to authenticated;

drop policy if exists "Members can read their own notifications" on public.user_notifications;
create policy "Members can read their own notifications"
  on public.user_notifications for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.capture_friendship_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    insert into public.user_notifications (
      user_id, actor_id, event_type, friendship_id, created_at
    ) values (
      new.addressee_id, new.requester_id, 'friend_request', new.id, new.created_at
    )
    on conflict do nothing;
  elsif tg_op = 'UPDATE' and old.status = 'rejected' and new.status = 'pending' then
    insert into public.user_notifications (
      user_id, actor_id, event_type, friendship_id, created_at
    ) values (
      new.addressee_id, new.requester_id, 'friend_request', new.id, new.created_at
    )
    on conflict do nothing;
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status in ('accepted', 'rejected') then
    update public.user_notifications
    set resolution_status = new.status
    where user_id = new.addressee_id
      and event_type = 'friend_request'
      and friendship_id = new.id
      and resolution_status is null;
    insert into public.user_notifications (
      user_id, actor_id, event_type, friendship_id, created_at
    ) values (
      new.requester_id,
      new.addressee_id,
      case when new.status = 'accepted' then 'friend_request_accepted' else 'friend_request_rejected' end,
      new.id,
      now()
    )
    on conflict do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists capture_friendship_notifications on public.friendships;
create trigger capture_friendship_notifications
  after insert or update of status on public.friendships
  for each row execute function public.capture_friendship_notifications();

create or replace function public.capture_message_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_notifications (
    user_id, actor_id, event_type, message_id, conversation_id, created_at
  )
  select
    cm.user_id, new.sender_id, 'message', new.id, new.conversation_id, new.created_at
  from public.conversation_members cm
  where cm.conversation_id = new.conversation_id
    and cm.user_id <> new.sender_id
  on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists capture_message_notifications on public.messages;
create trigger capture_message_notifications
  after insert on public.messages
  for each row execute function public.capture_message_notifications();

insert into public.user_notifications (
  user_id, actor_id, event_type, friendship_id, resolution_status, created_at
)
select
  f.addressee_id,
  f.requester_id,
  'friend_request',
  f.id,
  case when f.status = 'pending' then null else f.status end,
  f.created_at
from public.friendships f
where not exists (
  select 1
  from public.user_notifications n
  where n.user_id = f.addressee_id
    and n.event_type = 'friend_request'
    and n.friendship_id = f.id
    and n.created_at = f.created_at
)
on conflict do nothing;

insert into public.user_notifications (user_id, actor_id, event_type, friendship_id, created_at)
select
  f.requester_id,
  f.addressee_id,
  case when f.status = 'accepted' then 'friend_request_accepted' else 'friend_request_rejected' end,
  f.id,
  f.created_at
from public.friendships f
where f.status in ('accepted', 'rejected')
  and not exists (
    select 1
    from public.user_notifications n
    where n.user_id = f.requester_id
      and n.event_type = case when f.status = 'accepted' then 'friend_request_accepted' else 'friend_request_rejected' end
      and n.friendship_id = f.id
  )
on conflict do nothing;

insert into public.user_notifications (
  user_id, actor_id, event_type, message_id, conversation_id, created_at
)
select
  cm.user_id, m.sender_id, 'message', m.id, m.conversation_id, m.created_at
from public.messages m
join public.conversation_members cm on cm.conversation_id = m.conversation_id
where cm.user_id <> m.sender_id
on conflict do nothing;

create or replace function public.list_my_notifications(
  p_limit integer default 500,
  p_before_created_at timestamptz default null,
  p_before_id uuid default null
)
returns table (
  notification_id uuid,
  event_type text,
  actor_id uuid,
  display_name text,
  avatar_url text,
  created_at timestamptz,
  friendship_id uuid,
  friendship_status text,
  conversation_id uuid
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
  if (p_before_created_at is null) <> (p_before_id is null) then
    raise exception 'Invalid notification history cursor.';
  end if;
  return query
    select
      n.id,
      n.event_type,
      n.actor_id,
      case when p.id is not null and public.can_view_profile_avatar(p.id::text)
        then p.display_name else 'Membre' end,
      case when p.id is not null and public.can_view_profile_avatar(p.id::text)
        then p.avatar_url else null end,
      n.created_at,
      n.friendship_id,
      case when n.event_type = 'friend_request'
        then coalesce(n.resolution_status, 'pending') else null end,
      n.conversation_id
    from public.user_notifications n
    left join public.profiles p on p.id = n.actor_id
    where n.user_id = (select auth.uid())
      and n.deleted_at is null
      and (
        p_before_created_at is null
        or (n.created_at, n.id) < (p_before_created_at, p_before_id)
      )
    order by n.created_at desc, n.id desc
    limit least(greatest(coalesce(p_limit, 500), 1), 500);
end;
$$;

create or replace function public.delete_my_notification(p_notification_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  update public.user_notifications
  set deleted_at = now()
  where id = p_notification_id
    and user_id = (select auth.uid())
    and deleted_at is null;
  return found;
end;
$$;

create or replace function public.delete_my_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  update public.user_notifications
  set deleted_at = now()
  where user_id = (select auth.uid())
    and deleted_at is null;
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.capture_friendship_notifications() from public, anon;
revoke all on function public.capture_message_notifications() from public, anon;
revoke all on function public.list_my_notifications(integer, timestamptz, uuid) from public, anon;
revoke all on function public.delete_my_notification(uuid) from public, anon;
revoke all on function public.delete_my_notifications() from public, anon;
grant execute on function public.list_my_notifications(integer, timestamptz, uuid) to authenticated;
grant execute on function public.delete_my_notification(uuid) to authenticated;
grant execute on function public.delete_my_notifications() to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'user_notifications'
    ) then
    execute 'alter publication supabase_realtime add table public.user_notifications';
  end if;
end;
$$;
