CREATE TABLE predictions (
  match_id text NOT NULL,
  cycle integer NOT NULL,
  innings integer NOT NULL CHECK (innings IN (1, 2)),
  over_number integer NOT NULL CHECK (over_number > 0),
  user_id uuid NOT NULL REFERENCES users,
  bucket text NOT NULL CHECK (bucket IN ('0-5','6-10','11+')),
  -- NULL means the over has not been scored yet.
  points integer CHECK (points IN (0,3,10)),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, cycle, innings, over_number, user_id),
  FOREIGN KEY (match_id, cycle) REFERENCES match_cycles
);

CREATE TABLE chat_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches,
  user_id uuid NOT NULL REFERENCES users,
  body text NOT NULL CHECK (trim(body) <> ''),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX recent_chat ON chat_messages (match_id, id DESC);
