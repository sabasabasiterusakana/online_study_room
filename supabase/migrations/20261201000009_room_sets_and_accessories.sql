begin;

alter table public.study_cosmetic_catalog drop constraint study_cosmetic_catalog_category_check,
  add check (category in ('avatar', 'pet', 'room'));

insert into public.study_cosmetic_catalog (id, category, name, price) values
  ('avatar-ink-beret', 'avatar', 'インク色のベレー', 55),
  ('avatar-straw-hat', 'avatar', '麦わら帽子', 65),
  ('avatar-acorn-cap', 'avatar', 'どんぐり帽', 50),
  ('avatar-cat-ears', 'avatar', 'ねこの耳飾り', 60),
  ('avatar-headphones', 'avatar', '森色ヘッドホン', 70),
  ('avatar-cherry-clip', 'avatar', 'さくらんぼクリップ', 35),
  ('avatar-pencil-clip', 'avatar', 'えんぴつピン', 35),
  ('avatar-blue-bow', 'avatar', '空色リボン', 40),
  ('avatar-daisy', 'avatar', 'ひなぎくの髪留め', 45),
  ('avatar-crystal', 'avatar', '水晶の髪飾り', 50),
  ('pet-bowtie', 'pet', '蝶ネクタイ', 35),
  ('pet-kerchief', 'pet', '山吹の三角巾', 40),
  ('pet-bell', 'pet', 'すずの首輪', 45),
  ('pet-satchel', 'pet', '旅のかばん', 60),
  ('pet-medal', 'pet', '星のメダル', 50),
  ('pet-paper-hat', 'pet', '折り紙かぶと', 55),
  ('pet-berry', 'pet', '木いちご飾り', 35),
  ('pet-sailor', 'pet', '水兵のえり', 45),
  ('pet-crown', 'pet', '小さな王冠', 70),
  ('pet-butterfly', 'pet', 'ちょうちょ飾り', 50),
  ('room-coast', 'room', '海辺の読書室', 80),
  ('room-stars', 'room', '星見の書斎', 100),
  ('room-glasshouse', 'room', '植物標本室', 75),
  ('room-atelier', 'room', '絵描きのアトリエ', 85),
  ('room-tea', 'room', '庭の茶室', 90);

alter table public.pet_progress
  drop constraint pet_progress_owned_cosmetics_check,
  add constraint pet_progress_owned_cosmetics_check check (owned_cosmetics <@ array[
    'avatar-leaf-cap', 'avatar-round-glasses', 'avatar-sun-pin', 'avatar-ink-beret', 'avatar-straw-hat', 'avatar-acorn-cap', 'avatar-cat-ears', 'avatar-headphones', 'avatar-cherry-clip', 'avatar-pencil-clip', 'avatar-blue-bow', 'avatar-daisy', 'avatar-crystal',
    'pet-flower-crown', 'pet-coral-scarf', 'pet-golden-sprout', 'pet-bowtie', 'pet-kerchief', 'pet-bell', 'pet-satchel', 'pet-medal', 'pet-paper-hat', 'pet-berry', 'pet-sailor', 'pet-crown', 'pet-butterfly',
    'room-coast', 'room-stars', 'room-glasshouse', 'room-atelier', 'room-tea'
  ]),
  drop constraint pet_progress_equipped_avatar_cosmetic_check,
  add constraint pet_progress_equipped_avatar_cosmetic_check check (equipped_avatar_cosmetic in ('avatar-leaf-cap', 'avatar-round-glasses', 'avatar-sun-pin', 'avatar-ink-beret', 'avatar-straw-hat', 'avatar-acorn-cap', 'avatar-cat-ears', 'avatar-headphones', 'avatar-cherry-clip', 'avatar-pencil-clip', 'avatar-blue-bow', 'avatar-daisy', 'avatar-crystal')),
  drop constraint pet_progress_equipped_pet_cosmetic_check,
  add constraint pet_progress_equipped_pet_cosmetic_check check (equipped_pet_cosmetic in ('pet-flower-crown', 'pet-coral-scarf', 'pet-golden-sprout', 'pet-bowtie', 'pet-kerchief', 'pet-bell', 'pet-satchel', 'pet-medal', 'pet-paper-hat', 'pet-berry', 'pet-sailor', 'pet-crown', 'pet-butterfly'));

commit;
