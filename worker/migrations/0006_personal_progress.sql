-- A User's own state on Library records moves into Progress tables of its own
-- (packages/core/src/personal.ts, docs/adr/0001-shared-library-per-user-progress.md): a Question's
-- answer to `answers`, a doc's status, pin, position and last opened time to `docReading`, a
-- story's read count and last opened time to `storyReading`, and a Topic's goal minutes and goal
-- history to `goals`, each under the Library record's id.
--
-- The values on the Library records are the first Admin's (id 'owner', made by `npm run
-- cloud:owner` from the one owner before Users): the Library was their library, and nobody else
-- could write to it before roles. They are copied into that Admin's Progress with the time of the
-- record they came from, so everything looks to them as before. Records holding only the defaults
-- (no answer, unread, unpinned, never opened) get no copy. Other Admins and Normal users start with
-- none, as new Users do.
--
-- Then the fields are stripped from the Library, so no other User reads them. Every record this
-- changes takes one new number from the counter, after every cursor handed out, so each device
-- pulls the stripped records and the copies and its cursor stays valid.
UPDATE counters SET seq = seq + 1 WHERE owner = '*';

INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq)
SELECT 'owner', 'answers', id,
       json_object('id', id, 'text', trim(json_extract(data, '$.myAnswer')), 'updatedAt', updated_at),
       updated_at, 0, (SELECT seq FROM counters WHERE owner = '*')
FROM records
WHERE owner = '*library' AND tbl = 'questions' AND deleted = 0
  AND json_type(data, '$.myAnswer') = 'text' AND trim(json_extract(data, '$.myAnswer')) <> ''
  AND EXISTS (SELECT 1 FROM users WHERE id = 'owner')
ON CONFLICT (owner, tbl, id) DO NOTHING;

-- json_patch leaves out a field whose value is null: a position or opened time the doc never had.
INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq)
SELECT 'owner', 'docReading', id,
       json_patch(
         json_object(
           'id', id,
           'status', CASE WHEN json_extract(data, '$.status') = 'read' THEN 'read' ELSE 'toRead' END,
           'pinned', json(CASE WHEN json_type(data, '$.pinned') = 'true' THEN 'true' ELSE 'false' END),
           'updatedAt', updated_at
         ),
         json_object('position', json_extract(data, '$.position'), 'openedAt', json_extract(data, '$.openedAt'))
       ),
       updated_at, 0, (SELECT seq FROM counters WHERE owner = '*')
FROM records
WHERE owner = '*library' AND tbl = 'docs' AND deleted = 0
  AND (json_extract(data, '$.status') = 'read' OR json_type(data, '$.pinned') = 'true'
       OR json_type(data, '$.position') IN ('integer', 'real') OR json_type(data, '$.openedAt') IN ('integer', 'real'))
  AND EXISTS (SELECT 1 FROM users WHERE id = 'owner')
ON CONFLICT (owner, tbl, id) DO NOTHING;

INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq)
SELECT 'owner', 'storyReading', id,
       json_patch(
         json_object('id', id, 'readCount', coalesce(json_extract(data, '$.readCount'), 0), 'updatedAt', updated_at),
         json_object('openedAt', json_extract(data, '$.openedAt'))
       ),
       updated_at, 0, (SELECT seq FROM counters WHERE owner = '*')
FROM records
WHERE owner = '*library' AND tbl = 'stories' AND deleted = 0
  AND (coalesce(json_extract(data, '$.readCount'), 0) > 0 OR json_type(data, '$.openedAt') IN ('integer', 'real'))
  AND EXISTS (SELECT 1 FROM users WHERE id = 'owner')
ON CONFLICT (owner, tbl, id) DO NOTHING;

INSERT INTO records (owner, tbl, id, data, updated_at, deleted, seq)
SELECT 'owner', 'goals', id,
       json_object(
         'id', id,
         'goalMinutes', json(json_extract(data, '$.goalMinutes')),
         'goalHistory', json(coalesce(json_extract(data, '$.goalHistory'), '[]')),
         'updatedAt', updated_at
       ),
       updated_at, 0, (SELECT seq FROM counters WHERE owner = '*')
FROM records
WHERE owner = '*library' AND tbl = 'topics' AND deleted = 0 AND json_type(data, '$.goalMinutes') = 'object'
  AND EXISTS (SELECT 1 FROM users WHERE id = 'owner')
ON CONFLICT (owner, tbl, id) DO NOTHING;

-- The fields must match PERSONAL_FIELDS in packages/core/src/personal.ts.
UPDATE records SET data = json_remove(data, '$.myAnswer'), seq = (SELECT seq FROM counters WHERE owner = '*')
WHERE owner = '*library' AND tbl = 'questions' AND json_type(data, '$.myAnswer') IS NOT NULL;

UPDATE records SET data = json_remove(data, '$.status', '$.pinned', '$.position', '$.openedAt'), seq = (SELECT seq FROM counters WHERE owner = '*')
WHERE owner = '*library' AND tbl = 'docs'
  AND (json_type(data, '$.status') IS NOT NULL OR json_type(data, '$.pinned') IS NOT NULL
       OR json_type(data, '$.position') IS NOT NULL OR json_type(data, '$.openedAt') IS NOT NULL);

UPDATE records SET data = json_remove(data, '$.readCount', '$.openedAt'), seq = (SELECT seq FROM counters WHERE owner = '*')
WHERE owner = '*library' AND tbl = 'stories'
  AND (json_type(data, '$.readCount') IS NOT NULL OR json_type(data, '$.openedAt') IS NOT NULL);

UPDATE records SET data = json_remove(data, '$.goalMinutes', '$.goalHistory'), seq = (SELECT seq FROM counters WHERE owner = '*')
WHERE owner = '*library' AND tbl = 'topics'
  AND (json_type(data, '$.goalMinutes') IS NOT NULL OR json_type(data, '$.goalHistory') IS NOT NULL);
