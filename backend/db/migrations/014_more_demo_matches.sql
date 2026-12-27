-- These fixtures use the existing simulation squads and start on the local demo schedule.
INSERT INTO matches (id, team_a, team_b, overs, simulation_enabled, scheduled_at) VALUES
  ('ind-pak', 'india', 'pakistan', 5, true, NULL),
  ('aus-eng', 'australia', 'england', 5, true, NULL),
  ('sa-nz', 'south-africa', 'new-zealand', 5, true, clock_timestamp() + interval '30 minutes'),
  ('aus-pak', 'australia', 'pakistan', 5, true, clock_timestamp() + interval '2 hours'),
  ('ind-sa', 'india', 'south-africa', 5, true, clock_timestamp() + interval '1 day'),
  ('eng-pak', 'england', 'pakistan', 5, true, clock_timestamp() + interval '2 days')
ON CONFLICT (id) DO NOTHING;
