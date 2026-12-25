ALTER TABLE matches ADD COLUMN scoring_state jsonb;
ALTER TABLE matches ADD COLUMN last_delivery_at timestamptz;

ALTER TABLE balls ADD COLUMN ball_number integer CHECK (ball_number BETWEEN 1 AND 6);
ALTER TABLE balls ADD COLUMN boundary integer CHECK (boundary IN (4, 6));
ALTER TABLE balls ADD COLUMN dismissal jsonb;

INSERT INTO teams (id, name) VALUES ('india', 'India'), ('australia', 'Australia');

INSERT INTO players (id, team_id, name)
SELECT ('00000000-0000-4000-8000-' || lpad((offset_id + position)::text, 12, '0'))::uuid,
  team_id, player_name
FROM (VALUES
  ('india', 0, ARRAY['Rohit Sharma','Shubman Gill','Virat Kohli','Suryakumar Yadav',
    'Hardik Pandya','Ravindra Jadeja','Axar Patel','Kuldeep Yadav','Arshdeep Singh',
    'Jasprit Bumrah','Mohammed Siraj']),
  ('australia', 100, ARRAY['Travis Head','Mitchell Marsh','Steve Smith','Glenn Maxwell',
    'Marcus Stoinis','Tim David','Matthew Wade','Pat Cummins','Mitchell Starc',
    'Adam Zampa','Josh Hazlewood'])
) AS roster(team_id, offset_id, player_names)
CROSS JOIN LATERAL unnest(player_names) WITH ORDINALITY AS player(player_name, position);

INSERT INTO matches (id, team_a, team_b, overs) VALUES ('demo', 'india', 'australia', 5);
