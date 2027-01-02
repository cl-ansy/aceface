-- What a change's action and target don't say, such as a lobby's old and new name.
ALTER TABLE admin_changes ADD COLUMN detail text;
