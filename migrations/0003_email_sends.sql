-- The last day's emails, which the Worker counts before it sends another.
CREATE TABLE email_sends (
  id INTEGER PRIMARY KEY,
  inbox TEXT NOT NULL,
  ip TEXT NOT NULL,
  sent_at INTEGER NOT NULL
) STRICT;

CREATE INDEX email_sends_inbox_idx ON email_sends (inbox, sent_at);

CREATE INDEX email_sends_ip_idx ON email_sends (ip, sent_at);

CREATE INDEX email_sends_sent_at_idx ON email_sends (sent_at);
