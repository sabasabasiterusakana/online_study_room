begin;

create table if not exists public.study_cosmetic_catalog (
  id text primary key,
  category text not null check (category in ('avatar', 'pet')),
  name text not null,
  price integer not null check (price > 0),
  active boolean not null default true
);

insert into public.study_cosmetic_catalog (id, category, name, price) values
  ('avatar-leaf-cap', 'avatar', 'わかばのぼうし', 30),
  ('avatar-round-glasses', 'avatar', 'まるめがね', 45),
  ('avatar-sun-pin', 'avatar', 'おひさまピン', 55),
  ('pet-flower-crown', 'pet', '花かんむり', 30),
  ('pet-coral-scarf', 'pet', 'さんご色のスカーフ', 45),
  ('pet-golden-sprout', 'pet', '金色の新芽', 55)
on conflict (id) do update set category = excluded.category, name = excluded.name, price = excluded.price;

create table if not exists public.study_point_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  transaction_type text not null check (transaction_type in ('study', 'purchase', 'opening')),
  reference_id uuid,
  amount integer not null check ((transaction_type = 'opening' and amount >= 0) or (transaction_type <> 'opening' and amount <> 0)),
  description text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists study_point_transactions_study_once_idx
  on public.study_point_transactions (user_id, reference_id) where transaction_type = 'study';
create unique index if not exists study_point_transactions_opening_once_idx
  on public.study_point_transactions (user_id) where transaction_type = 'opening';
create index if not exists study_point_transactions_user_date_idx
  on public.study_point_transactions (user_id, created_at desc);

insert into public.study_point_transactions (user_id, transaction_type, amount, description)
select user_id, 'opening', points, 'これまでのポイント残高'
from public.pet_progress
on conflict (user_id) where transaction_type = 'opening' do nothing;

alter table public.study_logs
  add column if not exists reward_points_awarded boolean not null default true,
  add column if not exists study_seconds integer not null default 0 check (study_seconds between 0 and 86400);

alter table public.study_cosmetic_catalog enable row level security;
alter table public.study_point_transactions enable row level security;
revoke all on public.study_cosmetic_catalog, public.study_point_transactions from anon, authenticated;
grant select on public.study_cosmetic_catalog to authenticated;
grant select on public.study_point_transactions to authenticated;
drop policy if exists study_cosmetic_catalog_authenticated_read on public.study_cosmetic_catalog;
create policy study_cosmetic_catalog_authenticated_read on public.study_cosmetic_catalog
  for select to authenticated using (active);
drop policy if exists study_point_transactions_owner_read on public.study_point_transactions;
create policy study_point_transactions_owner_read on public.study_point_transactions
  for select to authenticated using ((select auth.uid()) = user_id);

revoke insert, update on public.pet_progress from authenticated;
grant insert (user_id, level, experience, updated_at), update (user_id, level, experience, updated_at)
  on public.pet_progress to authenticated;

create or replace function public.award_study_points(study_log_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  study_points integer;
  recorded_id uuid;
  current_points integer;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  select floor(study_seconds / 60.0)::integer into study_points
  from public.study_logs
  where id = study_log_id and user_id = (select auth.uid());
  if not found then raise exception 'Study log not found'; end if;
  if study_points < 1 then raise exception 'Study time is too short'; end if;

  insert into public.study_point_transactions (user_id, transaction_type, reference_id, amount, description)
  values ((select auth.uid()), 'study', study_log_id, study_points, '学習記録のポイント')
  on conflict (user_id, reference_id) where transaction_type = 'study' do nothing
  returning id into recorded_id;

  if recorded_id is not null then
    insert into public.pet_progress (user_id, points)
    values ((select auth.uid()), study_points)
    on conflict (user_id) do update
      set points = public.pet_progress.points + excluded.points,
          updated_at = now();
  end if;

  update public.study_logs set reward_points_awarded = true
  where id = study_log_id and user_id = (select auth.uid());

  select points into current_points from public.pet_progress where user_id = (select auth.uid());
  return jsonb_build_object(
    'balance', coalesce(current_points, 0),
    'awarded', recorded_id is not null,
    'amount', case when recorded_id is not null then study_points else 0 end
  );
end;
$$;
revoke all on function public.award_study_points(uuid) from public, anon;
grant execute on function public.award_study_points(uuid) to authenticated;

create or replace function public.purchase_study_cosmetic(cosmetic_id text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  item public.study_cosmetic_catalog%rowtype;
  current_progress public.pet_progress%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  select * into item from public.study_cosmetic_catalog where id = cosmetic_id and active;
  if not found then raise exception 'Cosmetic unavailable'; end if;

  insert into public.pet_progress (user_id) values ((select auth.uid())) on conflict (user_id) do nothing;
  select * into current_progress from public.pet_progress where user_id = (select auth.uid()) for update;
  if cosmetic_id = any(current_progress.owned_cosmetics) then raise exception 'Cosmetic already owned'; end if;
  if current_progress.points < item.price then raise exception 'Insufficient points'; end if;

  update public.pet_progress set
    points = points - item.price,
    owned_cosmetics = array_append(owned_cosmetics, cosmetic_id),
    equipped_avatar_cosmetic = case when item.category = 'avatar' then cosmetic_id else equipped_avatar_cosmetic end,
    equipped_pet_cosmetic = case when item.category = 'pet' then cosmetic_id else equipped_pet_cosmetic end,
    updated_at = now()
  where user_id = (select auth.uid())
  returning * into current_progress;

  insert into public.study_point_transactions (user_id, transaction_type, reference_id, amount, description)
  values ((select auth.uid()), 'purchase', null, -item.price, item.name || 'を購入');
  return current_progress.points;
end;
$$;
revoke all on function public.purchase_study_cosmetic(text) from public, anon;
grant execute on function public.purchase_study_cosmetic(text) to authenticated;

create or replace function public.equip_study_cosmetic(cosmetic_category text, cosmetic_id text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  item public.study_cosmetic_catalog%rowtype;
  current_owned text[];
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if cosmetic_category not in ('avatar', 'pet') then raise exception 'Invalid cosmetic category'; end if;
  if cosmetic_id is not null then
    select * into item from public.study_cosmetic_catalog
    where id = cosmetic_id and category = cosmetic_category and active;
    if not found then raise exception 'Cosmetic unavailable'; end if;
    select owned_cosmetics into current_owned from public.pet_progress
    where user_id = (select auth.uid());
    if not (cosmetic_id = any(coalesce(current_owned, '{}'::text[]))) then raise exception 'Cosmetic not owned'; end if;
  end if;

  insert into public.pet_progress (user_id) values ((select auth.uid())) on conflict (user_id) do nothing;
  if cosmetic_category = 'avatar' then
    update public.pet_progress set equipped_avatar_cosmetic = cosmetic_id, updated_at = now()
    where user_id = (select auth.uid());
  else
    update public.pet_progress set equipped_pet_cosmetic = cosmetic_id, updated_at = now()
    where user_id = (select auth.uid());
  end if;
end;
$$;
revoke all on function public.equip_study_cosmetic(text, text) from public, anon;
grant execute on function public.equip_study_cosmetic(text, text) to authenticated;

commit;
