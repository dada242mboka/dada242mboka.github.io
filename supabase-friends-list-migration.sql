-- Apply after the initial Supabase setup to enable the friends list.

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

revoke all on function public.list_my_friends() from public, anon;
grant execute on function public.list_my_friends() to authenticated;
