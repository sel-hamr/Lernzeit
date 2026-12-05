-- One shared Library and Progress per User (docs/adr/0001-shared-library-per-user-progress.md,
-- worker/src/partition.ts). The Library tables move from the Admins' partitions into the one
-- partition '*library', with the image bytes. Every other record stays in its User's partition.
-- Library records a Normal user pushed before this are dropped: only Admins write the Library.
-- The list of tables must match LIBRARY_TABLES in packages/core/src/sync.ts.
UPDATE OR IGNORE records SET owner = '*library'
  WHERE owner IN (SELECT id FROM users WHERE role = 'admin')
    AND tbl IN ('topics', 'decks', 'cards', 'images', 'stories', 'questions', 'grammarTopics', 'docFolders', 'docs');
DELETE FROM records
  WHERE owner <> '*library'
    AND tbl IN ('topics', 'decks', 'cards', 'images', 'stories', 'questions', 'grammarTopics', 'docFolders', 'docs');
UPDATE OR IGNORE blobs SET owner = '*library' WHERE owner IN (SELECT id FROM users WHERE role = 'admin');
DELETE FROM blobs WHERE owner <> '*library';
-- One counter numbers every write from now on. It starts at the highest number handed out, so a
-- device's cursor stays valid and every later write comes after it. With no writes yet there is no
-- row, as before the first write.
INSERT INTO counters (owner, seq) SELECT '*', MAX(seq) FROM counters HAVING COUNT(*) > 0;
DELETE FROM counters WHERE owner <> '*';
