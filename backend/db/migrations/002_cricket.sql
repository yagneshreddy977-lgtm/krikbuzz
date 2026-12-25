CREATE TABLE teams (
  id text PRIMARY KEY,
  name text NOT NULL
);

CREATE TABLE players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id text NOT NULL REFERENCES teams,
  name text NOT NULL
);

-- Keep the sequence on the match so it survives each demo restart.
CREATE TABLE matches (
  id text PRIMARY KEY,
  team_a text NOT NULL REFERENCES teams,
  team_b text NOT NULL REFERENCES teams,
  overs integer NOT NULL CHECK (overs > 0),
  last_seq bigint NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  CHECK (team_a <> team_b)
);

CREATE TABLE match_cycles (
  match_id text NOT NULL REFERENCES matches,
  cycle integer NOT NULL CHECK (cycle > 0),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  PRIMARY KEY (match_id, cycle)
);

CREATE UNIQUE INDEX one_active_cycle ON match_cycles (match_id) WHERE ended_at IS NULL;

CREATE TABLE innings (
  match_id text NOT NULL,
  cycle integer NOT NULL,
  innings integer NOT NULL CHECK (innings IN (1, 2)),
  batting_team text NOT NULL REFERENCES teams,
  runs integer NOT NULL DEFAULT 0 CHECK (runs >= 0),
  wickets integer NOT NULL DEFAULT 0 CHECK (wickets BETWEEN 0 AND 10),
  legal_balls integer NOT NULL DEFAULT 0 CHECK (legal_balls >= 0),
  ended_at timestamptz,
  summary jsonb,
  PRIMARY KEY (match_id, cycle, innings),
  FOREIGN KEY (match_id, cycle) REFERENCES match_cycles
);

CREATE TABLE balls (
  match_id text NOT NULL,
  seq bigint NOT NULL CHECK (seq > 0),
  cycle integer NOT NULL,
  innings integer NOT NULL,
  over_number integer NOT NULL CHECK (over_number > 0),
  batter_id uuid NOT NULL REFERENCES players,
  bowler_id uuid NOT NULL REFERENCES players,
  bat_runs integer NOT NULL CHECK (bat_runs >= 0),
  extras integer NOT NULL DEFAULT 0 CHECK (extras >= 0),
  extra_type text CHECK (extra_type IN ('wide','no_ball','bye','leg_bye')),
  is_legal boolean GENERATED ALWAYS AS
    (extra_type IS NULL OR extra_type NOT IN ('wide','no_ball')) STORED,
  is_wicket boolean NOT NULL DEFAULT false,
  score_after jsonb NOT NULL,
  commentary text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq),
  FOREIGN KEY (match_id, cycle, innings) REFERENCES innings,
  CHECK ((extras = 0) = (extra_type IS NULL)),
  CHECK (extra_type IS NULL OR extra_type = 'no_ball' OR bat_runs = 0)
);

CREATE INDEX balls_by_over ON balls (match_id, cycle, innings, over_number, seq);
