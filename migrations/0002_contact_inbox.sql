-- Preserve messages written with the original email/message schema.
CREATE TABLE contact_inbox_next (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);
INSERT INTO contact_inbox_next (id, path, payload, created_at)
SELECT 'msg_' || lower(hex(randomblob(8))), '/contact/',
       json_object('name', '', 'email', email, 'message', message), created_at
FROM shipsite_contact_messages;
DROP TABLE shipsite_contact_messages;
ALTER TABLE contact_inbox_next RENAME TO shipsite_contact_messages;
