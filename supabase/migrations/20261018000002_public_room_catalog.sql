begin;

-- Three public room designs are seeded for each requested capacity.
-- The existing public room id is kept as the four-seat home-study room.
insert into public.rooms (id, name, visibility, capacity, active)
values
  ('00000000-0000-0000-0000-000000000001', '自宅の学習コーナー・4人', 'public', 4, true),
  ('00000000-0000-0000-0000-000000000002', '図書館の閲覧テーブル・4人', 'public', 4, true),
  ('00000000-0000-0000-0000-000000000003', '近所のカフェ・4人', 'public', 4, true),
  ('00000000-0000-0000-0000-000000000011', '自宅の学習コーナー・8人', 'public', 8, true),
  ('00000000-0000-0000-0000-000000000012', '学校の教室・8人', 'public', 8, true),
  ('00000000-0000-0000-0000-000000000013', '近所のカフェ・8人', 'public', 8, true),
  ('00000000-0000-0000-0000-000000000021', '図書館の閲覧テーブル・16人', 'public', 16, true),
  ('00000000-0000-0000-0000-000000000022', '学校の教室・16人', 'public', 16, true),
  ('00000000-0000-0000-0000-000000000023', '近所のカフェ・16人', 'public', 16, true),
  ('00000000-0000-0000-0000-000000000031', '自宅の学習コーナー・24人', 'public', 24, true),
  ('00000000-0000-0000-0000-000000000032', '図書館の閲覧テーブル・24人', 'public', 24, true),
  ('00000000-0000-0000-0000-000000000033', '学校の教室・24人', 'public', 24, true)
on conflict (id) do update set
  name = excluded.name,
  visibility = excluded.visibility,
  capacity = excluded.capacity,
  active = true;

commit;
