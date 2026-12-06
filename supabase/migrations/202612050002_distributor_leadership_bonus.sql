-- JP Marketing Distributor-to-Distributor Leadership Bonus.
-- New package-code redemptions only; no historical purchases or commissions are backfilled.
-- The purchasing account remains the Distributor account and the existing sponsor chain is used.
begin;

create table if not exists public.jp_distributor_leadership_bonus_ledger (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id),
  buyer_member_id uuid not null references public.member_profiles(id),
  upline_member_id uuid not null references public.member_profiles(id),
  level_number integer not null check (level_number between 1 and 10),
  package_code text not null check (package_code in ('distributor_bundle', 'mobile_stockist_bundle')),
  package_amount numeric(12,2) not null check (package_amount in (1250.00, 7890.00)),
  bonus_rate numeric(6,4) not null default 0.0160 check (bonus_rate = 0.0160),
  bonus_amount numeric(12,2) not null check (bonus_amount >= 0),
  status text not null default 'approved' check (status in ('approved', 'reversed')),
  created_at timestamptz not null default now(),
  constraint jp_distributor_leadership_bonus_once_per_level unique (purchase_id, level_number)
);

create index if not exists jp_distributor_leadership_bonus_upline_idx
  on public.jp_distributor_leadership_bonus_ledger (upline_member_id, status, created_at desc);

alter table public.jp_distributor_leadership_bonus_ledger enable row level security;
revoke all on public.jp_distributor_leadership_bonus_ledger from public, anon, authenticated;

create or replace function public.jp_create_distributor_leadership_bonus()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_package_amount numeric(12,2);
  v_month_start timestamptz :=
    date_trunc('month', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
  v_buyer_role text;
begin
  v_package_amount := case new.product_code
    when 'distributor_bundle' then 1250.00
    when 'mobile_stockist_bundle' then 7890.00
    else null
  end;

  if v_package_amount is null then
    return new;
  end if;

  select mp.role::text into v_buyer_role
  from public.member_profiles mp
  where mp.id = new.purchaser_id
    and mp.account_status = 'active';

  -- Product-code redemption is Distributor-only; retain an explicit guard here too.
  if v_buyer_role is distinct from 'distributor' then
    return new;
  end if;

  with recursive uplines as (
    select mp.id, mp.sponsor_id, mp.role, mp.account_status,
      1 as level_number, array[new.purchaser_id, mp.id]::uuid[] as path
    from public.member_profiles buyer
    join public.member_profiles mp on mp.id = buyer.sponsor_id
    where buyer.id = new.purchaser_id

    union all

    select parent.id, parent.sponsor_id, parent.role, parent.account_status,
      child.level_number + 1, child.path || parent.id
    from uplines child
    join public.member_profiles parent on parent.id = child.sponsor_id
    where child.level_number < 10
      and not parent.id = any(child.path)
  ),
  eligible_uplines as (
    select u.id, u.level_number
    from uplines u
    where u.role = 'distributor'::public.amanah_role
      and u.account_status = 'active'
      and exists (
        select 1
        from public.purchases p
        join public.purchase_items pi on pi.purchase_id = p.id
        where p.member_id = u.id
          and p.purchase_status = 'paid'
          and p.created_at >= v_month_start
          and pi.unilevel_eligible = true
          and not exists (
            select 1
            from public.product_code_redemptions bundle_redemption
            where bundle_redemption.purchase_id = p.id
              and bundle_redemption.product_code in ('distributor_bundle', 'mobile_stockist_bundle')
          )
      )
  )
  insert into public.jp_distributor_leadership_bonus_ledger (
    purchase_id, buyer_member_id, upline_member_id, level_number,
    package_code, package_amount, bonus_rate, bonus_amount
  )
  select
    new.purchase_id, new.purchaser_id, eu.id, eu.level_number,
    new.product_code, v_package_amount, 0.0160,
    round(v_package_amount * 0.0160, 2)
  from eligible_uplines eu
  on conflict (purchase_id, level_number) do nothing;

  return new;
end;
$$;

drop trigger if exists jp_distributor_leadership_bonus_after_redemption
  on public.product_code_redemptions;
create trigger jp_distributor_leadership_bonus_after_redemption
after insert on public.product_code_redemptions
for each row execute function public.jp_create_distributor_leadership_bonus();

-- Monthly activity: one paid, regular eligible product item activates the account.
-- Package bundles remain excluded. Existing permanent exemptions are preserved.
create or replace function public.get_member_monthly_activity()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member public.member_profiles%rowtype;
  v_month_start timestamptz;
  v_count integer := 0;
  v_last_purchase timestamptz;
  v_is_exempt boolean := false;
begin
  select * into v_member
  from public.member_profiles
  where id = auth.uid();

  if not found then
    raise exception 'Member account required' using errcode = '42501';
  end if;

  v_is_exempt :=
    v_member.role::text in ('admin', 'front_desk')
    or v_member.id = '8b8001d0-75d1-4792-b291-25593edd9dda'::uuid;

  v_month_start :=
    date_trunc('month', now() at time zone 'Asia/Manila')
    at time zone 'Asia/Manila';

  select count(distinct p.id)::integer, max(p.created_at)
    into v_count, v_last_purchase
  from public.purchases p
  join public.purchase_items pi on pi.purchase_id = p.id
  where p.member_id = v_member.id
    and p.purchase_status = 'paid'
    and p.created_at >= v_month_start
    and pi.unilevel_eligible = true
    and not exists (
      select 1
      from public.product_code_redemptions bundle_redemption
      where bundle_redemption.purchase_id = p.id
        and bundle_redemption.product_code in ('distributor_bundle', 'mobile_stockist_bundle')
    );

  if v_is_exempt then
    return jsonb_build_object(
      'month_start', v_month_start,
      'qualifying_purchase_count', v_count,
      'last_qualifying_purchase_at', v_last_purchase,
      'is_active', true,
      'status', 'ACTIVE',
      'is_product_activation_exempt', true,
      'qualification_rule', 'Permanently exempt from monthly product activation.'
    );
  end if;

  if v_member.account_status is distinct from 'active' then
    raise exception 'Active member account required' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'month_start', v_month_start,
    'qualifying_purchase_count', v_count,
    'last_qualifying_purchase_at', v_last_purchase,
    'is_active', v_count > 0,
    'status', case when v_count > 0 then 'ACTIVE' else 'INACTIVE' end,
    'is_product_activation_exempt', false,
    'qualification_rule', 'At least one paid regular-product item in the current Asia/Manila calendar month. Distributor and Mobile Stockist bundles do not qualify.'
  );
end;
$$;

revoke all on function public.get_member_monthly_activity() from public, anon;
grant execute on function public.get_member_monthly_activity() to authenticated;

-- Include the new leadership ledger in approved commission balances and withdrawals.
drop function if exists public.get_member_commission_summary();

create function public.get_member_commission_summary()
returns table (
  unilevel_approved numeric,
  positional_approved numeric,
  leadership_approved numeric,
  already_claimed numeric,
  available_commission numeric,
  withdrawal_threshold numeric,
  eligible_to_withdraw boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member_id uuid := auth.uid();
  v_role text;
  v_unilevel numeric := 0;
  v_positional numeric := 0;
  v_leadership numeric := 0;
  v_claimed numeric := 0;
  v_available numeric := 0;
begin
  if v_member_id is null then
    raise exception 'Authentication required';
  end if;

  select mp.role::text into v_role
  from public.member_profiles mp
  where mp.id = v_member_id and mp.account_status = 'active';

  if not found or v_role not in ('distributor', 'manager') then
    raise exception 'An active Distributor or Manager account is required';
  end if;

  select coalesce(sum(cl.commission_amount), 0)
    into v_unilevel
  from public.commission_ledger cl
  where cl.earner_id = v_member_id and cl.status = 'approved';

  select coalesce(sum(pcl.commission_amount), 0)
    into v_positional
  from public.positional_commission_ledger pcl
  where pcl.earner_id = v_member_id and pcl.status = 'approved';

  select coalesce(sum(jl.bonus_amount), 0)
    into v_leadership
  from public.jp_distributor_leadership_bonus_ledger jl
  where jl.upline_member_id = v_member_id and jl.status = 'approved';

  select coalesce(sum(wr.requested_amount), 0)
    into v_claimed
  from public.withdrawal_requests wr
  where wr.member_id = v_member_id
    and wr.status in ('pending', 'approved', 'paid');

  v_available := greatest(v_unilevel + v_positional + v_leadership - v_claimed, 0);

  return query select
    v_unilevel, v_positional, v_leadership, v_claimed, v_available,
    300::numeric, v_available >= 300;
end;
$$;

create or replace function public.request_commission_withdrawal(p_amount numeric)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member_id uuid := auth.uid();
  v_role text;
  v_unilevel numeric := 0;
  v_positional numeric := 0;
  v_leadership numeric := 0;
  v_claimed numeric := 0;
  v_available numeric := 0;
  v_request_id uuid;
begin
  if v_member_id is null then
    raise exception 'Authentication required';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Enter a valid withdrawal amount greater than zero with up to two decimal places';
  end if;

  select mp.role::text into v_role
  from public.member_profiles mp
  where mp.id = v_member_id and mp.account_status = 'active'
  for update;

  if not found or v_role not in ('distributor', 'manager') then
    raise exception 'An active Distributor or Manager account is required';
  end if;

  select coalesce(sum(cl.commission_amount), 0)
    into v_unilevel
  from public.commission_ledger cl
  where cl.earner_id = v_member_id and cl.status = 'approved';

  select coalesce(sum(pcl.commission_amount), 0)
    into v_positional
  from public.positional_commission_ledger pcl
  where pcl.earner_id = v_member_id and pcl.status = 'approved';

  select coalesce(sum(jl.bonus_amount), 0)
    into v_leadership
  from public.jp_distributor_leadership_bonus_ledger jl
  where jl.upline_member_id = v_member_id and jl.status = 'approved';

  select coalesce(sum(wr.requested_amount), 0)
    into v_claimed
  from public.withdrawal_requests wr
  where wr.member_id = v_member_id
    and wr.status in ('pending', 'approved', 'paid');

  v_available := greatest(v_unilevel + v_positional + v_leadership - v_claimed, 0);

  if v_available < 300 then
    raise exception 'A minimum combined available commission of PHP 300 is required';
  end if;
  if p_amount > v_available then
    raise exception 'Requested amount exceeds available commission (PHP %)', to_char(v_available, 'FM999999990.00');
  end if;

  insert into public.withdrawal_requests (member_id, requested_amount, status)
  values (v_member_id, p_amount, 'pending')
  returning id into v_request_id;

  return v_request_id;
end;
$$;

revoke all on function public.get_member_commission_summary() from public, anon;
revoke all on function public.request_commission_withdrawal(numeric) from public, anon;
grant execute on function public.get_member_commission_summary() to authenticated;
grant execute on function public.request_commission_withdrawal(numeric) to authenticated;

-- The old 9% Manager-only branch report is discontinued. Manager accounts,
-- assignments, and historical records are retained.
drop function if exists public.get_manager_leadership_bonus();

commit;
