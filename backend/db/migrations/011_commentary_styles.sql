CREATE TABLE commentary_styles (
  model text PRIMARY KEY,
  choices jsonb NOT NULL CHECK (jsonb_typeof(choices) = 'object')
);
