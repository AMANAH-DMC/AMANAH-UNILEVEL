-- JP MARKETING member identity rebrand.
-- Changes member-number prefixes from AM to JP and renames the specified
-- Distributor login from amanah-dmc to jp001. UUIDs and all relational history
-- remain unchanged. Future member numbers are normalized before insert.
begin;

do $$
declare
  v_target_id uuid;
  v_conflict_id uuid;
  v_target_role text;
begin
  select user_id into v_target_id
  from public.member_login_usernames
  where username = 'amanah-dmc';

  if v_target_id is null then
    raise exception 'Distributor username amanah-dmc was not found; no changes were applied';
  end if;

  select role::text into v_target_role
  from public.member_profiles
  where id = v_target_id;

  if v_target_role is distinct from 'distributor' then
    raise exception 'The account amanah-dmc is not a Distributor; no changes were applied';
  end if;

  select user_id into v_conflict_id
  from public.member_login_usernames
  where username = 'jp001';

  if v_conflict_id is not null and v_conflict_id <> v_target_id then
    raise exception 'Username jp001 is already assigned to another account; no changes were applied';
  end if;
end;
$$;

-- Convert generated member-number login names before changing the profile
-- values. Custom usernames are left intact.
update public.member_login_usernames lu
set username = lower('JP' || substr(mp.member_number::text, 3)),
    updated_at = now()
from public.member_profiles mp
where mp.id = lu.user_id
  and mp.member_number::text like 'AM%'
  and lu.username = lower(mp.member_number::text);

-- Preserve member UUIDs, sponsor relationships, and all foreign-key history.
update public.member_profiles
set member_number = regexp_replace(member_number::text, '^AM', 'JP')
where member_number::text like 'AM%';

-- Rename only the specifically requested Distributor login.
update public.member_login_usernames
set username = 'jp001',
    updated_at = now()
where user_id = (
  select user_id
  from public.member_login_usernames
  where username = 'amanah-dmc'
);

-- Ensure newly registered accounts also receive JP-prefixed member numbers.
create or replace function public.jp_normalize_member_number_prefix()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.member_number is not null then
    new.member_number := regexp_replace(new.member_number::text, '^AM', 'JP');
  end if;
  return new;
end;
$$;

drop trigger if exists jp_normalize_member_number_prefix on public.member_profiles;
create trigger jp_normalize_member_number_prefix
before insert or update of member_number on public.member_profiles
for each row
execute function public.jp_normalize_member_number_prefix();

revoke all on function public.jp_normalize_member_number_prefix() from public, anon, authenticated;

commit;
