begin;

create table if not exists public.jp_products (
  id uuid primary key default gen_random_uuid(),
  product_code text not null unique,
  name text not null,
  category text not null default '',
  tagline text not null default '',
  short_description text not null default '',
  full_description text not null default '',
  image_url text not null default '',
  badge text not null default '',
  serving_size text not null default '',
  features text[] not null default '{}',
  usage text not null default '',
  walk_in_price numeric(12,2) not null default 0 check (walk_in_price >= 0),
  distributor_price numeric(12,2) not null default 0 check (distributor_price >= 0),
  mobile_stockist_price numeric(12,2) not null default 0 check (mobile_stockist_price >= 0),
  branch_operator_price numeric(12,2) not null default 0 check (branch_operator_price >= 0),
  manager_price numeric(12,2) not null default 0 check (manager_price >= 0),
  pv numeric(10,2) not null default 0 check (pv >= 0),
  unilevel_eligible boolean not null default true,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

alter table public.jp_products enable row level security;
revoke all on public.jp_products from anon, authenticated;
grant select on public.jp_products to anon, authenticated;
grant insert, update on public.jp_products to authenticated;

drop policy if exists jp_products_public_read on public.jp_products;
create policy jp_products_public_read on public.jp_products
for select to anon, authenticated using (is_active = true);

drop policy if exists jp_products_admin_insert on public.jp_products;
create policy jp_products_admin_insert on public.jp_products
for insert to authenticated with check (public.amanah_is_active_admin());

drop policy if exists jp_products_admin_update on public.jp_products;
create policy jp_products_admin_update on public.jp_products
for update to authenticated using (public.amanah_is_active_admin())
with check (public.amanah_is_active_admin());

drop policy if exists jp_products_admin_read_all on public.jp_products;
create policy jp_products_admin_read_all on public.jp_products
for select to authenticated using (public.amanah_is_active_admin());

create or replace function public.jp_sync_product_pv_catalog()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.product_pv_catalog%rowtype;
begin
  select * into v_old
    from public.product_pv_catalog
   where product_code = new.product_code
   for update;

  if not found then
    insert into public.product_pv_catalog
      (product_code, product_name, pv, commissionable, is_active, updated_at, updated_by)
    values
      (new.product_code, new.name, new.pv, new.unilevel_eligible, new.is_active, now(), auth.uid());
  elsif v_old.product_name is distinct from new.name
     or v_old.pv is distinct from new.pv
     or v_old.commissionable is distinct from new.unilevel_eligible
     or v_old.is_active is distinct from new.is_active then
    update public.product_pv_catalog
       set product_name = new.name,
           pv = new.pv,
           commissionable = new.unilevel_eligible,
           is_active = new.is_active,
           updated_at = now(),
           updated_by = auth.uid()
     where product_code = new.product_code;

    insert into public.product_pv_audit (
      product_code, old_pv, new_pv,
      old_commissionable, new_commissionable,
      old_is_active, new_is_active, changed_by
    ) values (
      new.product_code, v_old.pv, new.pv,
      v_old.commissionable, new.unilevel_eligible,
      v_old.is_active, new.is_active, auth.uid()
    );
  end if;
  return new;
end;
$$;

drop trigger if exists jp_products_sync_pv on public.jp_products;
create trigger jp_products_sync_pv
after insert or update of product_code, name, pv, unilevel_eligible, is_active, updated_by
on public.jp_products
for each row execute function public.jp_sync_product_pv_catalog();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('jp-product-images', 'jp-product-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists jp_product_images_public_read on storage.objects;
create policy jp_product_images_public_read on storage.objects
for select using (bucket_id = 'jp-product-images');

drop policy if exists jp_product_images_admin_insert on storage.objects;
create policy jp_product_images_admin_insert on storage.objects
for insert to authenticated with check (bucket_id = 'jp-product-images' and public.amanah_is_active_admin());

drop policy if exists jp_product_images_admin_update on storage.objects;
create policy jp_product_images_admin_update on storage.objects
for update to authenticated using (bucket_id = 'jp-product-images' and public.amanah_is_active_admin())
with check (bucket_id = 'jp-product-images' and public.amanah_is_active_admin());

drop policy if exists jp_product_images_admin_delete on storage.objects;
create policy jp_product_images_admin_delete on storage.objects
for delete to authenticated using (bucket_id = 'jp-product-images' and public.amanah_is_active_admin());

create or replace function public.front_desk_create_pos_order(
  p_customer_type text,
  p_customer_name text,
  p_items jsonb
)
returns table(order_id uuid, order_number text, total_amount numeric)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_order_id uuid;
  v_order_number text;
  v_total numeric(12,2) := 0;
  v_item jsonb;
  v_code text;
  v_qty integer;
  v_name text;
  v_price numeric(12,2);
begin
  if v_user is null or not exists (
    select 1 from public.member_profiles mp
    where mp.id = v_user and mp.role = 'front_desk' and mp.account_status = 'active'
  ) then
    raise exception 'Active Front Desk access required' using errcode = '42501';
  end if;
  if p_customer_type not in ('walk_in','distributor','mobile_stockist','branch_operator','manager') then
    raise exception 'Invalid customer price category' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 100 then
    raise exception 'Order must contain between 1 and 100 item lines' using errcode = '22023';
  end if;

  v_order_id := gen_random_uuid();
  v_order_number := 'FD-' || to_char(now(),'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
  insert into public.front_desk_pos_orders(id,order_number,created_by,customer_type,customer_name,total_amount)
  values(v_order_id,v_order_number,v_user,p_customer_type,nullif(trim(p_customer_name),''),0);

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_code := v_item->>'product_code';
    if (v_item->>'quantity') !~ '^[0-9]+$' then
      raise exception 'Invalid item quantity' using errcode = '22023';
    end if;
    v_qty := (v_item->>'quantity')::integer;
    if v_qty < 1 or v_qty > 10000 then
      raise exception 'Item quantity is outside the allowed range' using errcode = '22023';
    end if;
    select name,
      case p_customer_type
        when 'walk_in' then walk_in_price
        when 'distributor' then distributor_price
        when 'mobile_stockist' then mobile_stockist_price
        when 'branch_operator' then branch_operator_price
        when 'manager' then manager_price
      end
    into v_name,v_price
    from public.jp_products
    where product_code = v_code and is_active = true;
    if not found then raise exception 'Unknown or inactive JP product: %',v_code using errcode = '22023'; end if;
    insert into public.front_desk_pos_order_items(order_id,product_code,product_name,quantity,unit_price,line_total)
    values(v_order_id,v_code,v_name,v_qty,v_price,v_price*v_qty);
    v_total := v_total + (v_price*v_qty);
  end loop;

  update public.front_desk_pos_orders set total_amount=v_total where id=v_order_id;
  return query select v_order_id,v_order_number,v_total;
end;
$$;

revoke all on function public.front_desk_create_pos_order(text,text,jsonb) from public, anon;
grant execute on function public.front_desk_create_pos_order(text,text,jsonb) to authenticated;

commit;
