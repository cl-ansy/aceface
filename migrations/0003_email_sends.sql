-- Emails sent, which the Worker counts before it sends another. A row over a day
-- old no longer counts, and goes when the next email is requested, so the last
-- rows stay until then.
CREATE TABLE email_sends (
  id INTEGER PRIMARY KEY,
  inbox TEXT NOT NULL,
  ip TEXT NOT NULL,
  sent_at INTEGER NOT NULL
) STRICT;

CREATE INDEX email_sends_inbox_idx ON email_sends (inbox, sent_at);

CREATE INDEX email_sends_ip_idx ON email_sends (ip, sent_at);

CREATE INDEX email_sends_sent_at_idx ON email_sends (sent_at);
