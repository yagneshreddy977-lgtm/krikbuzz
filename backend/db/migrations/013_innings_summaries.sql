ALTER TABLE innings ADD COLUMN summary_due_at timestamptz;
CREATE INDEX innings_summary_jobs ON innings (summary_due_at) WHERE summary_due_at IS NOT NULL;
