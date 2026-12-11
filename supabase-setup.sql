create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 30),
  gender text not null check (gender in ('Femme', 'Homme', 'Autre')),
  birth_date date not null,
  visibility text not null default 'everyone'
    check (visibility in ('everyone', 'under_18', 'friends')),
  interests text[] not null default '{}',
  bio text not null default '' check (char_length(bio) <= 150),
  avatar_url text,
  avatar_type text not null default 'avatar' check (avatar_type in ('avatar', 'image')),
  avatar_seed text not null default 'Lina',
  allow_messages boolean not null default true,
  auto_scan boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists avatar_type text not null default 'avatar',
  add column if not exists avatar_seed text not null default 'Lina',
  add column if not exists allow_messages boolean not null default true,
  add column if not exists auto_scan boolean not null default true;

create table if not exists public.user_locations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  updated_at timestamptz not null default now()
);

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  check (requester_id <> addressee_id),
  unique (requester_id, addressee_id)
);

create unique index if not exists friendships_unique_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

alter table public.conversation_members
  add column if not exists last_read_at timestamptz not null default now();

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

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

create index if not exists messages_conversation_created
  on public.messages (conversation_id, created_at);
create index if not exists user_locations_freshness
  on public.user_locations (updated_at);

create or replace function public.is_conversation_member(p_conversation_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id = p_conversation_id
      and cm.user_id = p_user_id
      and p_user_id = (select auth.uid())
      and not exists (
        select 1
        from public.conversation_members participants
        join public.profiles p on p.id = participants.user_id
        where participants.conversation_id = p_conversation_id
          and not p.allow_messages
      )
  );
$$;

create or replace function public.can_view_profile_avatar(p_owner_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles owner_profile
    join public.profiles viewer on viewer.id = (select auth.uid())
    where owner_profile.id::text = p_owner_id
      and (
        owner_profile.id = viewer.id
        or owner_profile.visibility = 'everyone'
        or (owner_profile.visibility = 'under_18' and
          extract(year from age(current_date, viewer.birth_date)) < 18)
        or (
          owner_profile.visibility = 'friends'
          and exists (
            select 1 from public.friendships f
            where f.status = 'accepted'
              and (
                (f.requester_id = owner_profile.id and f.addressee_id = viewer.id)
                or (f.addressee_id = owner_profile.id and f.requester_id = viewer.id)
              )
          )
        )
        or exists (
          select 1 from public.friendships f
          where f.requester_id = owner_profile.id
            and f.addressee_id = viewer.id
            and f.status = 'pending'
        )
      )
      and (
        extract(year from age(current_date, viewer.birth_date)) >= 18
        or extract(year from age(current_date, owner_profile.birth_date)) < 18
      )
  );
$$;

create or replace function public.get_visible_profile(p_user_id uuid)
returns table (
  user_id uuid,
  display_name text,
  age integer,
  bio text,
  interests text[],
  avatar_url text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.display_name,
    extract(year from age(current_date, p.birth_date))::integer,
    p.bio,
    p.interests,
    p.avatar_url
  from public.profiles p
  where p.id = p_user_id
    and p.id <> (select auth.uid())
    and public.can_view_profile_avatar(p.id::text);
$$;

alter table public.profiles enable row level security;
alter table public.user_locations enable row level security;
alter table public.friendships enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.user_notifications enable row level security;

revoke all on public.profiles, public.user_locations, public.friendships,
  public.conversations, public.conversation_members, public.messages,
  public.user_notifications from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.friendships to authenticated;
grant select, insert on public.messages to authenticated;
grant select on public.user_notifications to authenticated;
grant usage on schema public to authenticated;

drop policy if exists "Members can read their own profile" on public.profiles;
create policy "Members can read their own profile"
  on public.profiles for select to authenticated using (id = (select auth.uid()));
drop policy if exists "Members can create their own profile" on public.profiles;
create policy "Members can create their own profile"
  on public.profiles for insert to authenticated with check (id = (select auth.uid()));
drop policy if exists "Members can update their own profile" on public.profiles;
create policy "Members can update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "Members can read their own friendships" on public.friendships;
create policy "Members can read their own friendships"
  on public.friendships for select to authenticated
  using (
    requester_id = (select auth.uid())
    or addressee_id = (select auth.uid())
  );

drop policy if exists "Members can read their own notifications" on public.user_notifications;
create policy "Members can read their own notifications"
  on public.user_notifications for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Members can read messages in their conversations" on public.messages;
create policy "Members can read messages in their conversations"
  on public.messages for select to authenticated
  using (public.is_conversation_member(conversation_id, (select auth.uid())));
drop policy if exists "Members can send messages in their conversations" on public.messages;
create policy "Members can send messages in their conversations"
  on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.is_conversation_member(conversation_id, (select auth.uid()))
  );

create or replace function public.validate_profile_age()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.birth_date > current_date - interval '15 years' then
    raise exception 'Munu is only available to people aged 15 or older.';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_validate_age on public.profiles;
create trigger profiles_validate_age
  before insert or update of birth_date on public.profiles
  for each row execute function public.validate_profile_age();

create or replace function public.set_my_location(p_latitude double precision, p_longitude double precision)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  if p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'Invalid coordinates.';
  end if;
  delete from public.user_locations
  where updated_at <= now() - interval '10 minutes';
  insert into public.user_locations (user_id, latitude, longitude, updated_at)
  values (auth.uid(), p_latitude, p_longitude, now())
  on conflict (user_id) do update
    set latitude = excluded.latitude,
        longitude = excluded.longitude,
        updated_at = excluded.updated_at;
end;
$$;

create or replace function public.clear_my_location()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.user_locations where user_id = auth.uid();
end;
$$;

drop function if exists public.find_nearby_profiles(double precision, double precision, integer);
drop function if exists public.find_nearby_profiles(integer);
create or replace function public.find_nearby_profiles(
  p_radius_m integer default 2000
)
returns table (
  id uuid,
  display_name text,
  age integer,
  bio text,
  interests text[],
  avatar_url text,
  distance_m integer,
  bearing_deg double precision,
  friendship_id uuid,
  friendship_status text
)
language sql
stable
security definer
set search_path = ''
as $$
  with viewer as (
    select p.id, extract(year from age(current_date, p.birth_date))::integer as age
    from public.profiles p
    where p.id = (select auth.uid())
  ),
  viewer_location as (
    select l.latitude, l.longitude
    from public.user_locations l
    where l.user_id = (select auth.uid())
      and l.updated_at > now() - interval '10 minutes'
  ),
  nearby as (
    select
      p.id,
      p.display_name,
      extract(year from age(current_date, p.birth_date))::integer as age,
      p.bio,
      p.interests,
      p.avatar_url,
      (6371000 * acos(least(1.0, greatest(-1.0,
        cos(radians(vl.latitude)) * cos(radians(l.latitude))
        * cos(radians(l.longitude) - radians(vl.longitude))
        + sin(radians(vl.latitude)) * sin(radians(l.latitude))
      ))))::integer as distance_m,
      degrees(atan2(
        sin(radians(l.longitude - vl.longitude)) * cos(radians(l.latitude)),
        cos(radians(vl.latitude)) * sin(radians(l.latitude))
          - sin(radians(vl.latitude)) * cos(radians(l.latitude))
            * cos(radians(l.longitude - vl.longitude))
      )) as bearing_deg,
      p.visibility
    from public.profiles p
    join public.user_locations l on l.user_id = p.id
    cross join viewer v
    cross join viewer_location vl
    where p.id <> v.id
      and l.updated_at > now() - interval '10 minutes'
      and (
        p.visibility = 'everyone'
        or (p.visibility = 'under_18' and v.age < 18)
        or (
          p.visibility = 'friends'
          and exists (
            select 1 from public.friendships f
            where f.status = 'accepted'
              and (
                (f.requester_id = p.id and f.addressee_id = v.id)
                or (f.addressee_id = p.id and f.requester_id = v.id)
              )
          )
        )
      )
      and (v.age >= 18 or extract(year from age(current_date, p.birth_date)) < 18)
  )
  select
    n.id, n.display_name, n.age, n.bio, n.interests, n.avatar_url, n.distance_m, n.bearing_deg,
    f.id,
    case
      when f.status = 'accepted' then 'friends'
      when f.status = 'pending' and f.requester_id = (select auth.uid()) then 'outgoing'
      when f.status = 'pending' and f.addressee_id = (select auth.uid()) then 'incoming'
      else 'none'
    end
  from nearby n
  left join public.friendships f
    on (f.requester_id = n.id and f.addressee_id = (select auth.uid()))
    or (f.addressee_id = n.id and f.requester_id = (select auth.uid()))
  where n.distance_m <= least(greatest(p_radius_m, 0), 2000)
  order by n.distance_m;
$$;

create or replace function public.send_friend_request(p_target_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_friendship_id uuid;
  v_status text;
begin
  if auth.uid() is null or p_target_id = auth.uid() then
    raise exception 'Invalid friend request.';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_target_id) then
    raise exception 'Profile not found.';
  end if;
  if not exists (
    select 1
    from public.profiles target
    join public.profiles viewer on viewer.id = auth.uid()
    join public.user_locations target_location on target_location.user_id = target.id
    join public.user_locations viewer_location on viewer_location.user_id = viewer.id
    where target.id = p_target_id
      and target_location.updated_at > now() - interval '10 minutes'
      and viewer_location.updated_at > now() - interval '10 minutes'
      and (
        target.visibility = 'everyone'
        or (
          target.visibility = 'under_18'
          and extract(year from age(current_date, viewer.birth_date)) < 18
        )
      )
      and (
        extract(year from age(current_date, viewer.birth_date)) >= 18
        or extract(year from age(current_date, target.birth_date)) < 18
      )
      and 6371000 * acos(least(1.0, greatest(-1.0,
        cos(radians(viewer_location.latitude)) * cos(radians(target_location.latitude))
        * cos(radians(target_location.longitude) - radians(viewer_location.longitude))
        + sin(radians(viewer_location.latitude)) * sin(radians(target_location.latitude))
      ))) <= 2000
  ) then
    raise exception 'Profile is no longer available nearby.';
  end if;
  select f.id, f.status into v_friendship_id, v_status
  from public.friendships f
  where (f.requester_id = auth.uid() and f.addressee_id = p_target_id)
     or (f.requester_id = p_target_id and f.addressee_id = auth.uid())
  for update;
  if v_friendship_id is not null then
    if v_status = 'rejected' then
      update public.friendships
      set requester_id = auth.uid(), addressee_id = p_target_id, status = 'pending', created_at = now()
      where id = v_friendship_id;
      return v_friendship_id;
    end if;
    raise exception 'A friend request or friendship already exists.';
  end if;
  insert into public.friendships (requester_id, addressee_id)
  values (auth.uid(), p_target_id)
  returning id into v_friendship_id;
  return v_friendship_id;
end;
$$;

create or replace function public.respond_to_friend_request(p_friendship_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_friendship public.friendships%rowtype;
  v_conversation_id uuid;
begin
  update public.friendships
  set status = case when p_accept then 'accepted' else 'rejected' end
  where id = p_friendship_id
    and addressee_id = auth.uid()
    and status = 'pending'
  returning * into v_friendship;
  if not found then
    raise exception 'Friend request not found or already handled.';
  end if;
  if p_accept then
    insert into public.conversations default values returning id into v_conversation_id;
    insert into public.conversation_members (conversation_id, user_id)
    values
      (v_conversation_id, v_friendship.requester_id),
      (v_conversation_id, v_friendship.addressee_id);
  end if;
end;
$$;

create or replace function public.get_or_create_conversation(p_target_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conversation_id uuid;
begin
  if auth.uid() is null or p_target_id = auth.uid() then
    raise exception 'Invalid conversation.';
  end if;
  if not exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and (
        (f.requester_id = auth.uid() and f.addressee_id = p_target_id)
        or (f.addressee_id = auth.uid() and f.requester_id = p_target_id)
      )
  ) then
    raise exception 'You can message accepted friends only.';
  end if;
  if exists (
    select 1 from public.profiles p
    where p.id in (p_target_id, auth.uid()) and not p.allow_messages
  ) then
    raise exception 'This member is not accepting messages.';
  end if;
  select cm1.conversation_id into v_conversation_id
  from public.conversation_members cm1
  join public.conversation_members cm2
    on cm2.conversation_id = cm1.conversation_id
  where cm1.user_id = auth.uid() and cm2.user_id = p_target_id
  limit 1;
  if v_conversation_id is null then
    insert into public.conversations default values returning id into v_conversation_id;
    insert into public.conversation_members (conversation_id, user_id)
    values (v_conversation_id, auth.uid()), (v_conversation_id, p_target_id);
  end if;
  return v_conversation_id;
end;
$$;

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
   and other_member.user_id <> (select auth.uid())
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
    and not exists (
      select 1
      from public.conversation_members members
      join public.profiles participant on participant.id = members.user_id
      where members.conversation_id = mine.conversation_id
        and not participant.allow_messages
    )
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

create or replace function public.list_my_friend_requests()
returns table (
  friendship_id uuid,
  requester_id uuid,
  display_name text,
  avatar_url text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, p.id, p.display_name, p.avatar_url, f.created_at
  from public.friendships f
  join public.profiles p on p.id = f.requester_id
  where f.addressee_id = (select auth.uid())
    and f.status = 'pending'
  order by f.created_at desc;
$$;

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

create or replace function public.get_my_friend_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.friendships f
  where f.status = 'accepted'
    and (f.requester_id = (select auth.uid()) or f.addressee_id = (select auth.uid()));
$$;

create or replace function public.list_my_friends()
returns table (
  user_id uuid,
  display_name text,
  avatar_url text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    case
      when public.can_view_profile_avatar(p.id::text) then p.display_name
      else 'Membre'
    end,
    case
      when public.can_view_profile_avatar(p.id::text) then p.avatar_url
      else null
    end
  from public.friendships f
  join public.profiles p
    on p.id = case
      when f.requester_id = (select auth.uid()) then f.addressee_id
      else f.requester_id
    end
  where f.status = 'accepted'
    and (f.requester_id = (select auth.uid()) or f.addressee_id = (select auth.uid()))
  order by lower(
    case
      when public.can_view_profile_avatar(p.id::text) then p.display_name
      else 'Membre'
    end
  ), p.id;
$$;

revoke all on function public.is_conversation_member(uuid, uuid) from public, anon;
revoke all on function public.validate_profile_age() from public, anon;
revoke all on function public.set_my_location(double precision, double precision) from public, anon;
revoke all on function public.clear_my_location() from public, anon;
revoke all on function public.find_nearby_profiles(integer) from public, anon;
revoke all on function public.send_friend_request(uuid) from public, anon;
revoke all on function public.respond_to_friend_request(uuid, boolean) from public, anon;
revoke all on function public.get_or_create_conversation(uuid) from public, anon;
revoke all on function public.list_my_conversations() from public, anon;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
revoke all on function public.list_my_friend_requests() from public, anon;
revoke all on function public.capture_friendship_notifications() from public, anon;
revoke all on function public.capture_message_notifications() from public, anon;
revoke all on function public.list_my_notifications(integer, timestamptz, uuid) from public, anon;
revoke all on function public.delete_my_notification(uuid) from public, anon;
revoke all on function public.delete_my_notifications() from public, anon;
revoke all on function public.get_my_friend_count() from public, anon;
revoke all on function public.list_my_friends() from public, anon;
revoke all on function public.can_view_profile_avatar(text) from public, anon;
revoke all on function public.get_visible_profile(uuid) from public, anon;

grant execute on function public.is_conversation_member(uuid, uuid) to authenticated;
grant execute on function public.set_my_location(double precision, double precision) to authenticated;
grant execute on function public.clear_my_location() to authenticated;
grant execute on function public.find_nearby_profiles(integer) to authenticated;
grant execute on function public.send_friend_request(uuid) to authenticated;
grant execute on function public.respond_to_friend_request(uuid, boolean) to authenticated;
grant execute on function public.get_or_create_conversation(uuid) to authenticated;
grant execute on function public.list_my_conversations() to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
grant execute on function public.list_my_friend_requests() to authenticated;
grant execute on function public.list_my_notifications(integer, timestamptz, uuid) to authenticated;
grant execute on function public.delete_my_notification(uuid) to authenticated;
grant execute on function public.delete_my_notifications() to authenticated;
grant execute on function public.get_my_friend_count() to authenticated;
grant execute on function public.list_my_friends() to authenticated;
grant execute on function public.can_view_profile_avatar(text) to authenticated;
grant execute on function public.get_visible_profile(uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'munu-avatars',
  'munu-avatars',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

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
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create schema if not exists vault;
create extension if not exists supabase_vault with schema vault;
select cron.schedule(
  'munu-expire-locations',
  '*/10 * * * *',
  'delete from public.user_locations where updated_at <= now() - interval ''10 minutes'''
);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'messages'
    ) then
    execute 'alter publication supabase_realtime add table public.messages';
  end if;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'friendships'
    ) then
    execute 'alter publication supabase_realtime add table public.friendships';
  end if;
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

drop policy if exists "Munu avatars are publicly readable" on storage.objects;
drop policy if exists "Members can read visible Munu avatars" on storage.objects;
create policy "Members can read visible Munu avatars"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'munu-avatars'
    and public.can_view_profile_avatar((storage.foldername(name))[1])
  );
drop policy if exists "Members upload their own Munu avatar" on storage.objects;
create policy "Members upload their own Munu avatar"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'munu-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Members update their own Munu avatar" on storage.objects;
create policy "Members update their own Munu avatar"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'munu-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'munu-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Members delete their own Munu avatar" on storage.objects;
create policy "Members delete their own Munu avatar"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'munu-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create table if not exists public.reels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  video_path text not null unique,
  caption text not null default '' check (char_length(caption) <= 300),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

alter table public.reels add column if not exists expires_at timestamptz;
update public.reels set expires_at = created_at + interval '24 hours' where expires_at is null;
alter table public.reels alter column expires_at set default (now() + interval '24 hours');
alter table public.reels alter column expires_at set not null;

create table if not exists public.reel_likes (
  reel_id uuid not null references public.reels(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reel_id, user_id)
);

create table if not exists public.reel_comments (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid not null references public.reels(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists reels_created_at on public.reels (created_at desc);
create index if not exists reels_expires_at on public.reels (expires_at);
create index if not exists reel_comments_reel_created on public.reel_comments (reel_id, created_at desc);

alter table public.reels enable row level security;
alter table public.reel_likes enable row level security;
alter table public.reel_comments enable row level security;

revoke all on public.reels, public.reel_likes, public.reel_comments from anon, authenticated;
grant select, insert, delete on public.reels, public.reel_likes, public.reel_comments to authenticated;

create or replace function public.can_view_reel(p_reel_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.reels r
    where r.id = p_reel_id
      and (
        r.user_id = (select auth.uid())
        or (
          public.can_view_profile_avatar(r.user_id::text)
          and exists (
            select 1
            from public.friendships f
            where f.status = 'accepted'
              and (
                (f.requester_id = r.user_id and f.addressee_id = (select auth.uid()))
                or (f.addressee_id = r.user_id and f.requester_id = (select auth.uid()))
              )
            )
          )
      )
  );
$$;

create or replace function public.can_view_reel_storage(p_video_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.reels r
    where r.video_path = p_video_path
      and public.can_view_reel(r.id)
  );
$$;

create or replace function public.list_my_reels(p_limit integer default 30)
returns table (
  reel_id uuid,
  user_id uuid,
  display_name text,
  avatar_url text,
  video_path text,
  caption text,
  created_at timestamptz,
  like_count integer,
  comment_count integer,
  liked_by_me boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id,
    r.user_id,
    p.display_name,
    p.avatar_url,
    r.video_path,
    r.caption,
    r.created_at,
    (select count(*)::integer from public.reel_likes l where l.reel_id = r.id),
    (select count(*)::integer from public.reel_comments c where c.reel_id = r.id),
    exists (
      select 1
      from public.reel_likes l
      where l.reel_id = r.id
        and l.user_id = (select auth.uid())
    )
  from public.reels r
  join public.profiles p on p.id = r.user_id
  where public.can_view_reel(r.id)
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 50);
$$;

create or replace function public.list_friend_reels(p_user_id uuid, p_limit integer default 50)
returns table (
  reel_id uuid,
  user_id uuid,
  display_name text,
  avatar_url text,
  video_path text,
  caption text,
  created_at timestamptz,
  like_count integer,
  comment_count integer,
  liked_by_me boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id,
    r.user_id,
    p.display_name,
    p.avatar_url,
    r.video_path,
    r.caption,
    r.created_at,
    (select count(*)::integer from public.reel_likes l where l.reel_id = r.id),
    (select count(*)::integer from public.reel_comments c where c.reel_id = r.id),
    exists (
      select 1
      from public.reel_likes l
      where l.reel_id = r.id
        and l.user_id = (select auth.uid())
    )
  from public.reels r
  join public.profiles p on p.id = r.user_id
  where r.user_id = p_user_id
    and r.user_id <> (select auth.uid())
    and public.can_view_reel(r.id)
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 50);
$$;

create or replace function public.list_reel_comments(p_reel_id uuid)
returns table (
  comment_id uuid,
  user_id uuid,
  display_name text,
  avatar_url text,
  body text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id,
    c.user_id,
    case
      when public.can_view_profile_avatar(p.id::text) then p.display_name
      else 'Membre'
    end,
    case
      when public.can_view_profile_avatar(p.id::text) then p.avatar_url
      else null
    end,
    c.body,
    c.created_at
  from public.reel_comments c
  join public.profiles p on p.id = c.user_id
  where c.reel_id = p_reel_id
    and public.can_view_reel(c.reel_id)
  order by c.created_at desc
  limit 100;
$$;

revoke all on function public.can_view_reel(uuid) from public, anon;
revoke all on function public.can_view_reel_storage(text) from public, anon;
revoke all on function public.list_my_reels(integer) from public, anon;
revoke all on function public.list_friend_reels(uuid, integer) from public, anon;
revoke all on function public.list_reel_comments(uuid) from public, anon;

grant execute on function public.can_view_reel(uuid) to authenticated;
grant execute on function public.can_view_reel_storage(text) to authenticated;
grant execute on function public.list_my_reels(integer) to authenticated;
grant execute on function public.list_friend_reels(uuid, integer) to authenticated;
grant execute on function public.list_reel_comments(uuid) to authenticated;

drop policy if exists "Members can read their reels and friends reels" on public.reels;
create policy "Members can read their reels and friends reels"
  on public.reels for select to authenticated
  using (public.can_view_reel(id));
drop policy if exists "Members can publish their own reels" on public.reels;
create policy "Members can publish their own reels"
  on public.reels for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and video_path like ((select auth.uid())::text || '/%')
  );
drop policy if exists "Members can delete their own reels" on public.reels;
create policy "Members can delete their own reels"
  on public.reels for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Members can read likes on visible reels" on public.reel_likes;
create policy "Members can read likes on visible reels"
  on public.reel_likes for select to authenticated
  using (public.can_view_reel(reel_id));
drop policy if exists "Members can like visible reels" on public.reel_likes;
create policy "Members can like visible reels"
  on public.reel_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_view_reel(reel_id));
drop policy if exists "Members can remove their own reel likes" on public.reel_likes;
create policy "Members can remove their own reel likes"
  on public.reel_likes for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Members can read comments on visible reels" on public.reel_comments;
create policy "Members can read comments on visible reels"
  on public.reel_comments for select to authenticated
  using (public.can_view_reel(reel_id));
drop policy if exists "Members can comment on visible reels" on public.reel_comments;
create policy "Members can comment on visible reels"
  on public.reel_comments for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_view_reel(reel_id));
drop policy if exists "Members can delete their own reel comments" on public.reel_comments;
create policy "Members can delete their own reel comments"
  on public.reel_comments for delete to authenticated
  using (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'munu-reels',
  'munu-reels',
  false,
  52428800,
  array['video/mp4', 'video/webm']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Members can read visible Munu reels" on storage.objects;
create policy "Members can read visible Munu reels"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'munu-reels'
    and public.can_view_reel_storage(name)
  );
drop policy if exists "Members upload their own Munu reels" on storage.objects;
create policy "Members upload their own Munu reels"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'munu-reels'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Members delete their own Munu reels" on storage.objects;
create policy "Members delete their own Munu reels"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'munu-reels'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );


create table if not exists public.photo_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  image_path text not null unique,
  caption text not null default '' check (char_length(caption) <= 300),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

alter table public.photo_posts add column if not exists expires_at timestamptz;
update public.photo_posts set expires_at = created_at + interval '24 hours' where expires_at is null;
alter table public.photo_posts alter column expires_at set default (now() + interval '24 hours');
alter table public.photo_posts alter column expires_at set not null;

create index if not exists photo_posts_user_created on public.photo_posts (user_id, created_at desc);
create index if not exists photo_posts_expires_at on public.photo_posts (expires_at);

alter table public.photo_posts enable row level security;
revoke all on public.photo_posts from public, anon, authenticated;
grant select, insert, delete on public.photo_posts to authenticated;

create or replace function public.can_view_photo_post(p_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.photo_posts p
    where p.id = p_post_id
      and public.can_view_profile_avatar(p.user_id::text)
  );
$$;

create or replace function public.can_view_photo_post_storage(p_image_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.photo_posts p
    where p.image_path = p_image_path
      and public.can_view_photo_post(p.id)
  );
$$;

revoke all on function public.can_view_photo_post(uuid) from public, anon;
revoke all on function public.can_view_photo_post_storage(text) from public, anon;
grant execute on function public.can_view_photo_post(uuid) to authenticated;
grant execute on function public.can_view_photo_post_storage(text) to authenticated;

drop policy if exists "Members can read visible photo posts" on public.photo_posts;
create policy "Members can read visible photo posts"
  on public.photo_posts for select to authenticated
  using (public.can_view_photo_post(id));
drop policy if exists "Members can publish their own photo posts" on public.photo_posts;
create policy "Members can publish their own photo posts"
  on public.photo_posts for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and image_path like ((select auth.uid())::text || '/%')
  );
drop policy if exists "Members can delete their own photo posts" on public.photo_posts;
create policy "Members can delete their own photo posts"
  on public.photo_posts for delete to authenticated
  using (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'munu-photo-posts',
  'munu-photo-posts',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Members can read visible Munu photo posts" on storage.objects;
create policy "Members can read visible Munu photo posts"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'munu-photo-posts'
    and public.can_view_photo_post_storage(name)
  );
drop policy if exists "Members upload their own Munu photo posts" on storage.objects;
create policy "Members upload their own Munu photo posts"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'munu-photo-posts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Members delete their own Munu photo posts" on storage.objects;
create policy "Members delete their own Munu photo posts"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'munu-photo-posts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create or replace function public.get_expired_media(p_now timestamptz default now())
returns table (bucket_id text, object_path text, media_type text, record_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select 'munu-reels'::text, r.video_path, 'reel'::text, r.id
  from public.reels r
  where r.expires_at <= p_now

  union

  select 'munu-reels'::text, o.name::text, 'reel'::text, null::uuid
  from storage.objects o
  where o.bucket_id = 'munu-reels'
    and coalesce(o.updated_at, o.created_at) <= p_now - interval '24 hours'
    and not exists (
      select 1 from public.reels r where r.video_path = o.name
    )

  union

  select 'munu-photo-posts'::text, p.image_path, 'photo_post'::text, p.id
  from public.photo_posts p
  where p.expires_at <= p_now

  union

  select 'munu-photo-posts'::text, o.name::text, 'photo_post'::text, null::uuid
  from storage.objects o
  where o.bucket_id = 'munu-photo-posts'
    and coalesce(o.updated_at, o.created_at) <= p_now - interval '24 hours'
    and not exists (
      select 1 from public.photo_posts p where p.image_path = o.name
    )

  order by 3, 2
  limit 500;
$$;

revoke all on function public.get_expired_media(timestamptz) from public, anon, authenticated;
grant execute on function public.get_expired_media(timestamptz) to service_role;

-- Add the service-role key to Supabase Vault as munu_service_role_key before enabling this schedule.
do $$
declare
  existing_job record;
  has_service_key boolean;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'munu-expire-media'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;

  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'munu_service_role_key' and decrypted_secret <> ''
  ) into has_service_key;

  if has_service_key then
    perform cron.schedule(
      'munu-expire-media',
      '* * * * *',
      $job$
        select net.http_post(
          url := 'https://betxljlgujauenqujrje.supabase.co/functions/v1/expire-media',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'munu_service_role_key')
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 10000
        );
      $job$
    );
  else
    raise notice 'Media expiration is not scheduled. Add the service role key as munu_service_role_key in Supabase Vault, then rerun this setup script.';
  end if;
end;
$$;

notify pgrst, 'reload schema';

create table if not exists public.news_articles (
  id uuid primary key default gen_random_uuid(),
  interest text not null check (interest in ('Musique', 'Voyage', 'Cuisine', 'Sport', 'Cinéma', 'Nature', 'Lecture', 'Art', 'Jeux', 'Mode')),
  language text not null check (language in ('fr', 'en')),
  title text not null check (char_length(title) between 1 and 500),
  description text not null default '' check (char_length(description) <= 2000),
  image_url text check (image_url is null or image_url ~* '^https?://'),
  source_url text check (source_url is null or source_url ~* '^https?://'),
  source_avatar_url text check (source_avatar_url is null or source_avatar_url ~* '^https?://'),
  article_url text not null check (article_url ~* '^https?://'),
  source_name text not null check (char_length(source_name) between 1 and 150),
  published_at timestamptz not null,
  expires_at timestamptz not null,
  media_type text not null default 'article' check (media_type in ('article', 'video')),
  video_provider text check (video_provider is null or video_provider in ('youtube', 'dailymotion')),
  video_id text,
  embed_url text check (embed_url is null or embed_url ~* '^https://'),
  region_code text,
  image_fallback text check (image_fallback is null or image_fallback ~* '^https?://'),
  unique (interest, language, article_url)
);

alter table public.news_articles
  add column if not exists source_url text,
  add column if not exists source_avatar_url text check (source_avatar_url is null or source_avatar_url ~* '^https?://'),
  add column if not exists media_type text not null default 'article' check (media_type in ('article', 'video')),
  add column if not exists video_provider text,
  add column if not exists video_id text,
  add column if not exists embed_url text,
  add column if not exists region_code text,
  add column if not exists image_fallback text check (image_fallback is null or image_fallback ~* '^https?://');

create table if not exists public.news_refresh_state (
  interest text not null check (interest in ('Musique', 'Voyage', 'Cuisine', 'Sport', 'Cinéma', 'Nature', 'Lecture', 'Art', 'Jeux', 'Mode')),
  language text not null check (language in ('fr', 'en')),
  refresh_token uuid,
  refreshing_until timestamptz,
  last_refreshed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (interest, language)
);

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
alter table public.news_refresh_state enable row level security;
alter table public.news_likes enable row level security;
alter table public.news_comments enable row level security;

revoke all on public.news_articles, public.news_refresh_state from public, anon, authenticated;
grant select, insert, update, delete on public.news_articles to service_role;
revoke all on public.news_likes, public.news_comments from public, anon, authenticated;
grant select, insert, delete on public.news_likes, public.news_comments to authenticated;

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
  language text,
  title text,
  description text,
  image_url text,
  image_fallback text,
  article_url text,
  source_url text,
  source_avatar_url text,
  source_name text,
  published_at timestamptz,
  expires_at timestamptz,
  media_type text,
  video_provider text,
  video_id text,
  embed_url text,
  region_code text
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
    select
      n.id,
      n.interest,
      n.language,
      n.title,
      n.description,
      n.image_url,
      n.image_fallback,
      n.article_url,
      n.source_url,
      n.source_avatar_url,
      n.source_name,
      n.published_at,
      n.expires_at,
      n.media_type,
      n.video_provider,
      n.video_id,
      n.embed_url,
      n.region_code
    from public.profiles p
    cross join lateral unnest(p.interests) with ordinality as i(interest, interest_order)
    join public.news_articles n
      on n.interest = i.interest
      and n.language = p_language
    where p.id = (select auth.uid())
      and n.expires_at > now()
    order by i.interest_order, n.published_at desc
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

revoke all on function public.get_my_news_feed(text, integer) from public, anon;
revoke all on function public.claim_news_refresh(text, text) from public, anon;
revoke all on function public.finish_news_refresh(text, text, uuid, boolean) from public, anon;
grant execute on function public.get_my_news_feed(text, integer) to authenticated;
grant execute on function public.claim_news_refresh(text, text) to authenticated;
grant execute on function public.finish_news_refresh(text, text, uuid, boolean) to authenticated;

select cron.schedule(
  'munu-expire-news',
  '0 * * * *',
  'delete from public.news_articles where expires_at <= now()'
);

notify pgrst, 'reload schema';
