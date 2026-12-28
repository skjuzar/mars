-- 1. Move Riba = Y (HOF) above Chair rules (Priority 15) so all Riba HOF members stay in Mawaid Mardo
UPDATE phase3_seating_rules
SET priority_no = 15
WHERE condition_type = 'hof_riba';

-- 2. Ensure existing Title S (Shaikh) and Title M (Mulla) rules have their multi-zone cascades & priorities
UPDATE phase3_seating_rules
SET
  priority_no = 30,
  target_zone_name = 'Burhani',
  zone_steps = '[
    {"zone_name": "Burhani", "fill_direction": "col_down_ltr"},
    {"zone_name": "Mohammedi", "fill_direction": "row_ltr"}
  ]'::jsonb,
  sort_order = 'age_desc'
WHERE condition_type = 'title'
  AND UPPER(COALESCE(condition_config->>'title', '')) = 'S';

UPDATE phase3_seating_rules
SET
  priority_no = 40,
  target_zone_name = 'Burhani',
  zone_steps = '[
    {"zone_name": "Burhani", "fill_direction": "col_down_ltr"},
    {"zone_name": "Mohammedi", "fill_direction": "col_down_ltr"},
    {"zone_name": "Saifee", "fill_direction": "col_down_rtl"}
  ]'::jsonb,
  sort_order = 'age_desc'
WHERE condition_type = 'title'
  AND UPPER(COALESCE(condition_config->>'title', '')) = 'M';
