-- `started` is the spec of the last container created for the bot, and `fallback` the spec of the
-- generation to return to. `copied` is 1 while the volume has the copy of the database to restore.
ALTER TABLE instance ADD COLUMN started TEXT;
ALTER TABLE instance ADD COLUMN fallback TEXT;
ALTER TABLE instance ADD COLUMN copied INTEGER NOT NULL DEFAULT 0;
-- It only counts when its generation is the one of the container.
UPDATE instance SET started = wanted;
