ALTER TABLE predictions ADD COLUMN settled_runs integer CHECK (settled_runs >= 0);
ALTER TABLE predictions ADD COLUMN voided_at timestamptz;
CREATE INDEX predictions_leaderboard ON predictions (match_id, user_id) WHERE points IS NOT NULL;
