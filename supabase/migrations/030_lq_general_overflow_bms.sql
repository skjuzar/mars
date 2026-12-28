-- Update General (< 65) to fill open Burhani / Mohammedi / Saifee floor seats before Mawaid Behno -> Mawaid Mardo

UPDATE phase3_seating_rules
SET
  target_zone_name = 'Burhani',
  zone_steps = '[
    {"zone_name": "Burhani", "fill_direction": "row_ltr"},
    {"zone_name": "Mohammedi", "fill_direction": "row_ltr"},
    {"zone_name": "Saifee", "fill_direction": "row_ltr"},
    {"zone_name": "Mawaid Behno", "fill_direction": "row_ltr"},
    {"zone_name": "Mawaid Mardo", "fill_direction": "row_ltr"}
  ]'::jsonb
WHERE condition_type = 'general';
