-- Allow 'jaali' in seat_zones.zone_type
ALTER TABLE seat_zones
  DROP CONSTRAINT IF EXISTS seat_zones_zone_type_check;

ALTER TABLE seat_zones
  ADD CONSTRAINT seat_zones_zone_type_check
  CHECK (zone_type IN ('vip', 'chair', 'children', 'jaali', 'general'));
