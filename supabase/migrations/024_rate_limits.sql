-- Distributed rate limiting table & atomic RPC for serverless deployments

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 1,
  reset_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION check_rate_limit(
  p_key TEXT,
  p_max INTEGER,
  p_window_ms INTEGER
)
RETURNS TABLE(allowed BOOLEAN, retry_after_seconds INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_window INTERVAL := (p_window_ms::TEXT || ' milliseconds')::INTERVAL;
  v_count INTEGER;
  v_reset_at TIMESTAMPTZ;
BEGIN
  -- Opportunistic cleanup of expired keys (~2% of calls)
  IF random() < 0.02 THEN
    DELETE FROM rate_limits WHERE reset_at < v_now;
  END IF;

  INSERT INTO rate_limits (key, count, reset_at)
  VALUES (p_key, 1, v_now + v_window)
  ON CONFLICT (key) DO UPDATE
  SET
    count = CASE
      WHEN rate_limits.reset_at <= v_now THEN 1
      ELSE rate_limits.count + 1
    END,
    reset_at = CASE
      WHEN rate_limits.reset_at <= v_now THEN v_now + v_window
      ELSE rate_limits.reset_at
    END
  RETURNING rate_limits.count, rate_limits.reset_at
  INTO v_count, v_reset_at;

  IF v_count > p_max THEN
    allowed := FALSE;
    retry_after_seconds := GREATEST(
      1,
      CEIL(EXTRACT(EPOCH FROM (v_reset_at - v_now)))::INTEGER
    );
  ELSE
    allowed := TRUE;
    retry_after_seconds := 0;
  END IF;

  RETURN NEXT;
END;
$$;
