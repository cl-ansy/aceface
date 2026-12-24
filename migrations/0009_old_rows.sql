CREATE INDEX rounds_ended_at_idx ON rounds (ended_at);

CREATE INDEX "session_expiresAt_idx" ON "session" ("expiresAt");
