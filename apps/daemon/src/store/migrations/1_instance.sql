CREATE TABLE instance (
	bot_id INTEGER PRIMARY KEY,
	wanted TEXT NOT NULL,
	confirmed INTEGER,
	failed INTEGER,
	reason TEXT
) STRICT;
