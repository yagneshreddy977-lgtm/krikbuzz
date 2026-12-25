ALTER TABLE chat_messages ADD COLUMN removed_at timestamptz;

CREATE TABLE chat_moderation_actions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches,
  message_id bigint NOT NULL REFERENCES chat_messages,
  moderator_id uuid NOT NULL REFERENCES users,
  action text NOT NULL CHECK (action IN ('remove', 'restore')),
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 1 AND 160),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX chat_moderation_actions_by_match ON chat_moderation_actions (match_id, id DESC);
