ALTER TABLE match_cycles
  ADD COLUMN final_result jsonb,
  ADD COLUMN final_scorecard jsonb,
  ADD COLUMN pruned_through bigint;

CREATE INDEX completed_cycles_awaiting_delivery_cleanup ON match_cycles (ended_at, match_id, cycle)
  WHERE ended_at IS NOT NULL AND pruned_through IS NULL;

CREATE INDEX pruned_delivery_cursor ON match_cycles (match_id, pruned_through DESC)
  WHERE pruned_through IS NOT NULL;
