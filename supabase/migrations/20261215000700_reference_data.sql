-- Built-in reference data needed from Phase 1: muscle groups (§13) and the
-- three priority supermarkets (§11). Exercises, recipes, foods and price
-- estimates are added in the phases that use them.

insert into public.muscle_groups (slug, name, body_region, diagram_region_ids, sort_order) values
  ('chest', 'Chest', 'upper', array['chest-left', 'chest-right'], 1),
  ('upper_back', 'Upper back', 'upper', array['traps-left', 'traps-right', 'rhomboids'], 2),
  ('lats', 'Lats', 'upper', array['lats-left', 'lats-right'], 3),
  ('lower_back', 'Lower back', 'core', array['erectors'], 4),
  ('front_delts', 'Front delts', 'upper', array['front-delt-left', 'front-delt-right'], 5),
  ('side_delts', 'Side delts', 'upper', array['side-delt-left', 'side-delt-right'], 6),
  ('rear_delts', 'Rear delts', 'upper', array['rear-delt-left', 'rear-delt-right'], 7),
  ('biceps', 'Biceps', 'upper', array['biceps-left', 'biceps-right'], 8),
  ('triceps', 'Triceps', 'upper', array['triceps-left', 'triceps-right'], 9),
  ('forearms', 'Forearms', 'upper', array['forearm-left', 'forearm-right'], 10),
  ('abdominals', 'Abdominals', 'core', array['abs'], 11),
  ('obliques', 'Obliques', 'core', array['obliques-left', 'obliques-right'], 12),
  ('quadriceps', 'Quadriceps', 'lower', array['quads-left', 'quads-right'], 13),
  ('hamstrings', 'Hamstrings', 'lower', array['hamstrings-left', 'hamstrings-right'], 14),
  ('glutes', 'Glutes', 'lower', array['glutes-left', 'glutes-right'], 15),
  ('adductors', 'Adductors', 'lower', array['adductors-left', 'adductors-right'], 16),
  ('abductors', 'Abductors', 'lower', array['abductors-left', 'abductors-right'], 17),
  ('calves', 'Calves', 'lower', array['calves-left', 'calves-right'], 18),
  ('neck', 'Neck', 'upper', array['neck'], 19)
on conflict (slug) do nothing;

-- Links open each supermarket's public search page. No prices are fetched.
insert into public.supermarkets (user_id, name, slug, search_url_template, sort_order) values
  (null, 'Coles', 'coles', 'https://www.coles.com.au/search/products?q={query}', 1),
  (null, 'Woolworths', 'woolworths', 'https://www.woolworths.com.au/shop/search/products?searchTerm={query}', 2),
  (null, 'Aldi', 'aldi', 'https://www.aldi.com.au/results?q={query}', 3);
