-- Contact messages move to the site's inbox convention:
-- one row per message with (id "msg_"+16 hex, path, payload JSON with name/email/message, created_at).
DROP TABLE IF EXISTS shipsite_contact_messages;
CREATE TABLE shipsite_contact_messages(id TEXT PRIMARY KEY,path TEXT NOT NULL,payload TEXT NOT NULL,created_at TEXT NOT NULL);
