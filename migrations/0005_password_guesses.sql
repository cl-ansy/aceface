-- Passwords tried, which the Worker counts before it checks another. A right
-- one is deleted at once. A wrong one stops counting after a while, and goes
-- when the next password is tried.
CREATE TABLE password_guesses (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL,
  ip TEXT NOT NULL,
  guessed_at INTEGER NOT NULL
) STRICT;

CREATE INDEX password_guesses_email_idx ON password_guesses (email);

CREATE INDEX password_guesses_ip_idx ON password_guesses (ip);

CREATE INDEX password_guesses_guessed_at_idx ON password_guesses (guessed_at);
