ALTER TABLE predictions ADD COLUMN settled_at timestamptz;

CREATE INDEX predictions_recent_awards ON predictions (user_id, settled_at DESC)
  WHERE points > 0 AND voided_at IS NULL AND settled_at IS NOT NULL;
