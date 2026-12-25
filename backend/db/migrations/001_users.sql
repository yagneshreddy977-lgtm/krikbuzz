CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = trim(email) AND email <> ''),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  password_hash text NOT NULL CHECK (password_hash <> ''),
  role text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX users_email ON users (lower(email));
