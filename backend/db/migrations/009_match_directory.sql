ALTER TABLE matches ADD COLUMN scheduled_at timestamptz;
ALTER TABLE matches ADD COLUMN simulation_enabled boolean NOT NULL DEFAULT false;
UPDATE matches SET simulation_enabled = true WHERE id = 'demo';

INSERT INTO teams (id, name) VALUES
  ('england', 'England'), ('south-africa', 'South Africa'),
  ('new-zealand', 'New Zealand'), ('pakistan', 'Pakistan');

INSERT INTO players (id, team_id, name)
SELECT ('00000000-0000-4000-8000-' || lpad((offset_id + position)::text, 12, '0'))::uuid,
  team_id, player_name
FROM (VALUES
  ('england', 200, ARRAY['Phil Salt','Jos Buttler','Harry Brook','Ben Duckett','Liam Livingstone','Sam Curran','Jacob Bethell','Jofra Archer','Adil Rashid','Mark Wood','Reece Topley']),
  ('south-africa', 300, ARRAY['Reeza Hendricks','Ryan Rickelton','Aiden Markram','Tristan Stubbs','Heinrich Klaasen','David Miller','Marco Jansen','Kagiso Rabada','Keshav Maharaj','Anrich Nortje','Tabraiz Shamsi']),
  ('new-zealand', 400, ARRAY['Finn Allen','Devon Conway','Tim Seifert','Glenn Phillips','Mark Chapman','Daryl Mitchell','Mitchell Santner','Michael Bracewell','Lockie Ferguson','Matt Henry','Ish Sodhi']),
  ('pakistan', 500, ARRAY['Mohammad Rizwan','Babar Azam','Saim Ayub','Fakhar Zaman','Salman Ali Agha','Iftikhar Ahmed','Shadab Khan','Shaheen Afridi','Haris Rauf','Naseem Shah','Abrar Ahmed'])
) AS roster(team_id, offset_id, player_names)
CROSS JOIN LATERAL unnest(player_names) WITH ORDINALITY AS player(player_name, position);

INSERT INTO matches (id, team_a, team_b, overs, simulation_enabled, scheduled_at) VALUES
  ('eng-sa', 'england', 'south-africa', 5, true, NULL),
  ('nz-pak', 'new-zealand', 'pakistan', 5, true, NULL),
  ('ind-eng', 'india', 'england', 5, true, date_trunc('day', clock_timestamp()) + interval '1 day 18 hours'),
  ('aus-nz', 'australia', 'new-zealand', 5, true, date_trunc('day', clock_timestamp()) + interval '2 days 18 hours');
