-- Recreates the contact inbox table so each stored message keeps the page it
-- came from and the full payload (name, email, message) as one JSON document.
DROP TABLE IF EXISTS shipsite_contact_messages;
CREATE TABLE IF NOT EXISTS shipsite_contact_messages(id TEXT PRIMARY KEY,path TEXT,payload TEXT NOT NULL,created_at TEXT NOT NULL);
