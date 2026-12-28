-- Atomic RPCs for burst-safe Jaali seat allocation & multi-slot event sign-ups

CREATE OR REPLACE FUNCTION claim_jaali_seat_atomic(
  p_event_id UUID,
  p_slot_id UUID,
  p_its_number TEXT,
  p_actor_id UUID,
  p_seat_id UUID,
  p_version_ids UUID[],
  p_reserved_per_day INTEGER DEFAULT 1
)
RETURNS TABLE(ok BOOLEAN, code TEXT, message TEXT, signup_id UUID, assigned_seat_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg RECORD;
  v_booked_count INTEGER;
  v_already_on_slot BOOLEAN;
  v_free_jaali_count INTEGER;
  v_chosen_seat_id UUID;
  v_existing_signup_id UUID;
  v_new_signup_id UUID;
BEGIN
  -- Lock member registration row & target slot row to serialize concurrent claims
  SELECT * INTO v_reg
  FROM sherullah_member_registrations
  WHERE event_id = p_event_id AND its_number = p_its_number
  FOR UPDATE;

  IF NOT FOUND OR COALESCE(v_reg.jaali_quota_days, 0) <= 0 THEN
    ok := FALSE; code := 'NO_QUOTA'; message := 'No Jaali allocation quota available for this member.';
    RETURN NEXT; RETURN;
  END IF;

  PERFORM 1 FROM event_days_slots WHERE id = p_slot_id FOR UPDATE;

  SELECT EXISTS (
    SELECT 1
    FROM event_signups es
    WHERE es.event_id = p_event_id
      AND es.slot_id = p_slot_id
      AND es.its_number = p_its_number
      AND es.status = 'confirmed'
      AND es.seat_id IS NOT NULL
  ) INTO v_already_on_slot;

  IF v_already_on_slot THEN
    ok := FALSE; code := 'ALREADY_ALLOCATED'; message := 'Already allocated a Jaali seat for this date.';
    RETURN NEXT; RETURN;
  END IF;

  SELECT COUNT(*) INTO v_booked_count
  FROM event_signups es
  JOIN event_days_slots sl ON sl.id = es.slot_id
  WHERE es.event_id = p_event_id
    AND es.its_number = p_its_number
    AND es.status = 'confirmed'
    AND es.seat_id IS NOT NULL
    AND COALESCE(sl.is_lailat_ul_qadr, FALSE) = FALSE;

  IF v_booked_count >= v_reg.jaali_quota_days THEN
    ok := FALSE; code := 'QUOTA_REACHED';
    message := 'Jaali quota reached (' || v_reg.jaali_quota_days || ' day(s)). Release an earlier date first to change.';
    RETURN NEXT; RETURN;
  END IF;

  SELECT COUNT(*) INTO v_free_jaali_count
  FROM seats s
  JOIN seat_zones sz ON sz.id = s.zone_id
  WHERE sz.version_id = ANY(p_version_ids)
    AND s.seat_type = 'jaali'
    AND NOT EXISTS (
      SELECT 1 FROM event_signups es
      WHERE es.slot_id = p_slot_id
        AND es.status = 'confirmed'
        AND es.seat_id = s.id
    );

  IF v_free_jaali_count <= COALESCE(p_reserved_per_day, 1) THEN
    ok := FALSE; code := 'NO_SEATS'; message := 'No Seats available for this date';
    RETURN NEXT; RETURN;
  END IF;

  IF p_seat_id IS NOT NULL THEN
    SELECT s.id INTO v_chosen_seat_id
    FROM seats s
    JOIN seat_zones sz ON sz.id = s.zone_id
    WHERE s.id = p_seat_id
      AND sz.version_id = ANY(p_version_ids)
      AND s.seat_type = 'jaali'
      AND NOT EXISTS (
        SELECT 1 FROM event_signups es
        WHERE es.slot_id = p_slot_id
          AND es.status = 'confirmed'
          AND es.seat_id = s.id
      )
    LIMIT 1;
  ELSE
    SELECT s.id INTO v_chosen_seat_id
    FROM seats s
    JOIN seat_zones sz ON sz.id = s.zone_id
    WHERE sz.version_id = ANY(p_version_ids)
      AND s.seat_type = 'jaali'
      AND NOT EXISTS (
        SELECT 1 FROM event_signups es
        WHERE es.slot_id = p_slot_id
          AND es.status = 'confirmed'
          AND es.seat_id = s.id
      )
    ORDER BY s.grid_y ASC, s.grid_x ASC
    LIMIT 1;
  END IF;

  IF v_chosen_seat_id IS NULL THEN
    ok := FALSE; code := 'SEAT_TAKEN';
    message := 'This seat was just taken by another member. Please select another seat.';
    RETURN NEXT; RETURN;
  END IF;

  SELECT id INTO v_existing_signup_id
  FROM event_signups
  WHERE event_id = p_event_id
    AND slot_id = p_slot_id
    AND its_number = p_its_number
    AND status = 'confirmed'
  LIMIT 1;

  IF v_existing_signup_id IS NOT NULL THEN
    UPDATE event_signups
    SET seat_id = v_chosen_seat_id, no_show_hadiya = FALSE
    WHERE id = v_existing_signup_id;
    v_new_signup_id := v_existing_signup_id;
  ELSE
    INSERT INTO event_signups (
      event_id, slot_id, its_number, signed_up_by_auth_id,
      seat_id, signup_role, raza_status, status, no_show_hadiya
    ) VALUES (
      p_event_id, p_slot_id, p_its_number, p_actor_id,
      v_chosen_seat_id, 'attendee', 'not_required', 'confirmed', FALSE
    )
    RETURNING id INTO v_new_signup_id;
  END IF;

  ok := TRUE; code := 'OK'; message := 'Seat allocated';
  signup_id := v_new_signup_id;
  assigned_seat_id := v_chosen_seat_id;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION create_event_signups_atomic(
  p_event_id UUID,
  p_slot_ids UUID[],
  p_its_number TEXT,
  p_actor_id UUID,
  p_seat_id UUID,
  p_signup_role TEXT,
  p_custom_location TEXT,
  p_raza_status TEXT,
  p_jotform_id TEXT,
  p_max_co_hosts INTEGER DEFAULT 0
)
RETURNS TABLE(ok BOOLEAN, code TEXT, message TEXT, failed_slot_id UUID, signup_ids UUID[])
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slot_id UUID;
  v_slot RECORD;
  v_exists BOOLEAN;
  v_host_loc TEXT;
  v_has_host BOOLEAN;
  v_cohost_count INTEGER;
  v_total_confirmed INTEGER;
  v_seat_taken BOOLEAN;
  v_eff_loc TEXT;
  v_new_id UUID;
  v_ids UUID[] := ARRAY[]::UUID[];
BEGIN
  FOREACH v_slot_id IN ARRAY p_slot_ids LOOP
    SELECT * INTO v_slot FROM event_days_slots WHERE id = v_slot_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'SLOT_NOT_FOUND:%', v_slot_id;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM event_signups
      WHERE slot_id = v_slot_id AND its_number = p_its_number AND status = 'confirmed'
    ) INTO v_exists;
    IF v_exists THEN
      RAISE EXCEPTION 'DUPLICATE_SIGNUP:%', v_slot_id;
    END IF;

    SELECT custom_location INTO v_host_loc
    FROM event_signups
    WHERE slot_id = v_slot_id AND signup_role = 'host' AND status = 'confirmed'
    LIMIT 1;
    v_has_host := FOUND;

    SELECT COUNT(*) INTO v_cohost_count
    FROM event_signups
    WHERE slot_id = v_slot_id AND signup_role = 'co_host' AND status = 'confirmed';

    IF p_signup_role = 'host' AND v_has_host THEN
      IF v_cohost_count < COALESCE(p_max_co_hosts, 0) THEN
        RAISE EXCEPTION 'HOST_TAKEN_COHOST_AVAILABLE:%', v_slot_id;
      ELSE
        RAISE EXCEPTION 'HOST_TAKEN_FULL:%', v_slot_id;
      END IF;
    END IF;

    IF p_signup_role = 'co_host' THEN
      IF NOT v_has_host THEN
        RAISE EXCEPTION 'NO_HOST_YET:%', v_slot_id;
      END IF;
      IF v_cohost_count >= COALESCE(p_max_co_hosts, 0) THEN
        RAISE EXCEPTION 'COHOST_LIMIT_REACHED:%', v_slot_id;
      END IF;
    END IF;

    IF v_slot.capacity IS NOT NULL THEN
      SELECT COUNT(*) INTO v_total_confirmed
      FROM event_signups
      WHERE slot_id = v_slot_id AND status = 'confirmed';
      IF v_total_confirmed >= v_slot.capacity THEN
        RAISE EXCEPTION 'SLOT_FULL:%', v_slot_id;
      END IF;
    END IF;

    IF p_seat_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM event_signups
        WHERE slot_id = v_slot_id AND seat_id = p_seat_id AND status = 'confirmed'
      ) INTO v_seat_taken;
      IF v_seat_taken THEN
        RAISE EXCEPTION 'SEAT_TAKEN:%', v_slot_id;
      END IF;
    END IF;

    v_eff_loc := CASE
      WHEN p_signup_role = 'co_host' THEN v_host_loc
      ELSE p_custom_location
    END;

    INSERT INTO event_signups (
      event_id, slot_id, its_number, signed_up_by_auth_id,
      seat_id, signup_role, custom_location, raza_status,
      jotform_submission_id, status
    ) VALUES (
      p_event_id, v_slot_id, p_its_number, p_actor_id,
      p_seat_id, p_signup_role, v_eff_loc, p_raza_status,
      p_jotform_id, 'confirmed'
    )
    RETURNING id INTO v_new_id;

    v_ids := array_append(v_ids, v_new_id);
  END LOOP;

  ok := TRUE; code := 'OK'; message := 'Confirmed'; failed_slot_id := NULL; signup_ids := v_ids;
  RETURN NEXT;
EXCEPTION WHEN OTHERS THEN
  ok := FALSE;
  IF SQLERRM LIKE 'HOST_TAKEN_COHOST_AVAILABLE:%' THEN
    code := 'HOST_TAKEN_COHOST_AVAILABLE';
    failed_slot_id := NULLIF(split_part(SQLERRM, ':', 2), '')::UUID;
    message := 'You are the co-host. Date, time and location will be based on the Host preference, ok to continue?';
  ELSIF SQLERRM LIKE 'SEAT_TAKEN:%' THEN
    code := 'SEAT_TAKEN';
    failed_slot_id := NULLIF(split_part(SQLERRM, ':', 2), '')::UUID;
    message := 'This seat was just taken by another member. Please select another seat.';
  ELSIF SQLERRM LIKE 'DUPLICATE_SIGNUP:%' THEN
    code := 'DUPLICATE_SIGNUP';
    failed_slot_id := NULLIF(split_part(SQLERRM, ':', 2), '')::UUID;
    message := 'Member is already signed up for this event slot. Please cancel the existing sign-up first.';
  ELSIF SQLERRM LIKE 'SLOT_FULL:%' THEN
    code := 'SLOT_FULL';
    failed_slot_id := NULLIF(split_part(SQLERRM, ':', 2), '')::UUID;
    message := 'This event slot has reached its capacity.';
  ELSIF SQLERRM LIKE 'HOST_TAKEN_FULL:%' THEN
    code := 'HOST_TAKEN_FULL';
    failed_slot_id := NULLIF(split_part(SQLERRM, ':', 2), '')::UUID;
    message := 'A Host and maximum Co-hosts have already signed up for this event slot.';
  ELSIF SQLERRM LIKE 'NO_HOST_YET:%' THEN
    code := 'NO_HOST_YET';
    failed_slot_id := NULLIF(split_part(SQLERRM, ':', 2), '')::UUID;
    message := 'A Host must sign up before Co-hosts can join.';
  ELSIF SQLERRM LIKE 'COHOST_LIMIT_REACHED:%' THEN
    code := 'COHOST_LIMIT_REACHED';
    failed_slot_id := NULLIF(split_part(SQLERRM, ':', 2), '')::UUID;
    message := 'Maximum Co-host limit reached for this slot.';
  ELSE
    code := 'SIGNUP_ERROR';
    failed_slot_id := NULL;
    message := SQLERRM;
  END IF;
  signup_ids := ARRAY[]::UUID[];
  RETURN NEXT;
END;
$$;
