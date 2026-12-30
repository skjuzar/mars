-- 035: User-specific table column order and visibility preferences

CREATE TABLE IF NOT EXISTS user_table_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  table_key TEXT NOT NULL,
  column_order JSONB NOT NULL DEFAULT '[]'::jsonb,
  hidden_columns JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, table_key)
);

ALTER TABLE user_table_preferences ENABLE ROW LEVEL SECURITY;
