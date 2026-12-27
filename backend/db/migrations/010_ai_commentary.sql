ALTER TABLE balls ADD COLUMN ai_commentary text;
ALTER TABLE balls ADD COLUMN commentary_due_at timestamptz;
ALTER TABLE balls ADD COLUMN commentary_attempts integer NOT NULL DEFAULT 0;
CREATE INDEX balls_commentary_jobs ON balls (commentary_due_at) WHERE commentary_due_at IS NOT NULL;
