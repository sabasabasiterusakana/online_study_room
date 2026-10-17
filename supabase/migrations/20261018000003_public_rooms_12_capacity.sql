begin;

insert into public.rooms (id, name, visibility, capacity, active)
values
  ('00000000-0000-0000-0000-000000000041', 'リビングの学習コーナー・12人', 'public', 12, true),
  ('00000000-0000-0000-0000-000000000042', '図書館の閲覧スペース・12人', 'public', 12, true),
  ('00000000-0000-0000-0000-000000000043', '街角カフェ・12人', 'public', 12, true)
on conflict (id) do update set
  name = excluded.name,
  visibility = excluded.visibility,
  capacity = excluded.capacity,
  active = true;

commit;
