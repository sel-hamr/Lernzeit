# How a Progress table travels through the app

Research for the wayfinder map "Wayfinder: Sentences", ticket "How a Progress table travels through the app".

**Question.** How does an existing per-User **Progress** table (Tasks, Private topics, story reading state) travel through the app today: its Dexie table and schema version, the sync rules, the Worker's storage and partitioning, backups, the MCP tools that read and write it, and the Android app? List every place a new Progress table like **Sentences** would have to be added.

**Sources.** This repo's source code at commit `5645ae6` (branch `main`, after "Merge pull request #50 from sel-hamr/feat/multi-user"), plus the commits that added the newest Progress table, `privateTopics`: `2d02189` "Private topics: each User's own Topics, kept in their Progress", `1f3cb4b` "Claude sees the User's Private topics" and `8453d68` "Backups keep the User's Private topics". All paths are relative to the repo root. Vocabulary follows `GLOSSARY.md`, `docs/adr/0001-shared-library-per-user-progress.md` and ADR 0002 "Sentences are each User's own Progress".

## Summary

- **One list decides that a table is Progress.** A table syncs if it is in `SYNC_TABLES` (`packages/core/src/sync.ts:8-32`). It counts as Progress if it is *not* in `LIBRARY_TABLES` (`packages/core/src/sync.ts:41`). Everything downstream follows from those two lists: the Worker's partition, the Normal-user write check, Reset my Progress, the first-sign-in upload filter and the pull filter. `privateTopics` became Progress just by being added to `SYNC_TABLES` and left out of `LIBRARY_TABLES` (commit `2d02189` message; `packages/core/src/sync.ts:30`).
- **The cloud needs no schema change.** D1 has one generic `records (owner, tbl, id, data, …)` table (`worker/migrations/0001_init.sql:6`). The phone's SQLite has one generic `records (tbl, id, data, updated_at)` table (`mobile/src/store/db.ts:2-3, 29-36`). Only the web's Dexie database needs a new table and a new schema version (`src/db/db.ts:82-138`).
- **There are two kinds of Progress table.** (a) *State on a Library record*, stored under the Library record's id: `answers`, `docReading`, `storyReading`, `goals` (`packages/core/src/personal.ts:1-13, 41-47`). (b) *Free-standing records the User owns*, with ids of their own: `tasks`, `sessions`, `privateTopics`. A Sentence is kind (b) (ADR 0002), so it follows the `tasks` / `privateTopics` path and skips the `personal.ts` join machinery.
- **Backups, the first-sign-in fold, the MCP tools and the UIs are hand-listed per table.** The sync core is not. Those hand lists are where a new table gets forgotten. Some are `Partial` types, so the compiler does not catch an omission (`packages/core/src/fold.ts:20, 267`).

## 1. Web app: Dexie table and schema version

- The `LernzeitDB` class declares one typed property per table, e.g. `tasks!: EntityTable<Task, 'id'>`, `storyReading!: EntityTable<StoryReading, 'id'>`, `privateTopics!: EntityTable<Topic, 'id'>` (`src/db/db.ts:54-80`).
- Schema versions are additive: "Later versions list only the tables they add or change" (`src/db/db.ts:95`).
  - `tasks` came in version 1: `'id, status, order, dueDate, topicId'` (`src/db/db.ts:84-94`).
  - `answers`, `docReading`, `storyReading` and `goals` came in version 11, as `'id'` only, with an `.upgrade(moveOwnFields)` that moves old fields off Library records (`src/db/db.ts:129-133`; `src/db/personal.ts:18-26`).
  - `privateTopics` came in version 12: `'id, order'` (`src/db/db.ts:134-135`). **The current version is 12**, so a new table would be version 13.
- The sync middleware is installed with `this.use(syncMiddleware)` (`src/db/db.ts:136-137`). Every write to a table named in `SYNC_TABLES` records an outbox entry automatically, so data code never touches the outbox itself (`src/sync/outbox.ts:1-16, 100-107`).
- **The Dexie table must exist for every name in `SYNC_TABLES`.** Several transactions open *all* synced tables by name, and Dexie rejects an unknown store name. Examples:
  - the push read: `database.transaction('r', [...SYNC_TABLES, database.outbox], …)` (`src/sync/engine.ts:110-111`)
  - `applyRemote`: `REMOTE_STORES = [...SYNC_TABLES, OUTBOX, 'meta']` (`src/sync/outbox.ts:113-124`)
  - the first-sign-in read: `src/sync/firstSignIn.ts:206-219`

  So the `SYNC_TABLES` entry and the Dexie store have to ship in the same build.
- Screens read through `dexie-react-hooks`' `useLiveQuery` (`src/data/hooks.ts:2`), and a data module writes the table directly. For example, `createTask` does `database.tasks.add(task)` (`src/data/tasks.ts:19-32`). The record type lives in core: `Task` is at `packages/core/src/types.ts:437-448` and `StoryReading` at `packages/core/src/types.ts:273-282`.
- A record needs no `updatedAt` field of its own. `Task` has none (`packages/core/src/types.ts:437-448`): the outbox stamp `at` becomes the change's `updatedAt` (`src/db/db.ts:36-46`; `packages/core/src/syncRules.ts:83-86`). The first-sign-in fold falls back to `createdAt` for a row that never synced (`packages/core/src/fold.ts:70-78`). So a Sentence should carry at least `createdAt`, and preferably `updatedAt`.

## 2. Sync rules (`packages/core/src/sync.ts`, `syncRules.ts`)

- `SYNC_TABLES` is the ordered list of synced tables, and "kv comes last" (`packages/core/src/sync.ts:7-32`). The test pins its length at 23 (`packages/core/src/sync.test.ts:6`). Commit `2d02189` bumped it from 22 to 23 for `privateTopics`.
- `LIBRARY_TABLES` lists the Library. "Every other table is Progress, kept per User" (`packages/core/src/sync.ts:36-48`). `isLibraryTable` is the one predicate everyone uses (`packages/core/src/sync.ts:46-48`).
- `isSynced(tbl, id)` accepts any id for any table in `SYNC_TABLES`. Only `kv` is filtered by key (`packages/core/src/sync.ts:107-110`).
- Newest `updatedAt` wins, and a tie goes to the later arrival (`packages/core/src/sync.ts:112-115`).
- Per-record limit: `MAX_RECORD_BYTES = 1_000_000` (`packages/core/src/sync.ts:94`). The client refuses larger records before sending them (`packages/core/src/syncRules.ts:30-40`).
- A pulled change is accepted only if its table is in `SYNC_TABLES` and its data names its own id (`packages/core/src/syncRules.ts:42-46`).
- **Compatibility consequence.** A device on an older build silently drops pulled changes for a table it does not know, but still moves its cursor past them.
  - Web: `page.changes.filter(acceptablePulled)`, then `meta.put({ key: CURSOR_KEY, value: page.cursor })` (`src/sync/engine.ts:241-282`).
  - Phone: `if (!acceptablePulled(change)) continue`, then `setMeta(CURSOR_KEY, page.cursor)` (`mobile/src/sync/engine.ts:213-238`).
  - After that device updates, it will not re-pull those Sentences unless a resync happens or the records change again. I found no mechanism for this in the code. `privateTopics` shipped without one, because neither the Dexie v12 step (`src/db/db.ts:134-135`) nor the phone's schema version (`mobile/src/store/db.ts:27`) touches the cursor.

## 3. Worker: storage and partitioning

- **Storage.** One D1 table: `records (owner, tbl, id, data TEXT, updated_at, deleted, seq, PRIMARY KEY (owner, tbl, id))` (`worker/migrations/0001_init.sql:6-7`). A new synced table needs **no D1 migration**. Rows are JSON in `data`.
- **Partition.** `partitionOf(tbl, userId)` returns `'*library'` for a Library table and otherwise the User's id (`worker/src/partition.ts:13-25`). The write SQL makes the same choice in place: `CASE WHEN tbl IN (LIBRARY_TABLES_SQL) THEN '*library' ELSE ?1` (`worker/src/changes.ts:49-56`). A Progress table therefore lands in the writer's own partition without any code naming it.
- **Pull.** A User pulls `owner IN ('*library', userId)` in `(seq, tbl, id)` order with one cursor (`worker/src/sync.ts:42-44`). Their Sentences reach only their own devices.
- **Push validation.** An unknown table is refused with 400: `has an unknown table` (`worker/src/changes.ts:135`). The same check guards the AI store (`worker/src/store.ts:45`).
  - So **the Worker must be deployed first**. A new client pushing to an old Worker gets 400 and parks the change as stuck (`src/sync/engine.ts:65, 164-167`).
  - Parked entries are retried when the record changes again or the app next starts (`src/sync/engine.ts:108, 376-378`; `mobile/src/sync/engine.ts:16, 331-349`).
- **Role check.** A Normal user's push is refused with 403 only if it touches a Library table (`worker/src/sync.ts:111-114`). The AI store refuses the same way with `LibraryRefused` (`worker/src/store.ts:128-132, 170`). A Progress table needs nothing here.
- **Library fields are stripped on write** only for tables in `PERSONAL_FIELDS` (`worker/src/changes.ts:148`; `packages/core/src/personal.ts:33-39, 54-62`). This does not apply to a free-standing table.
- **Cascades.** Deleting a Library card tombstones every User's rows in `CARD_PROGRESS_TABLES` (`reviews`, `reviewLogs`, `drillStats`) (`packages/core/src/cardPack.ts:149`; `worker/src/changes.ts:62-91`). No other Progress table cascades. If a Sentence points at a Library record (a story, a card), deleting that record will leave the pointer dangling unless a new cascade is written.
- **Resets and User removal need no change for a new table.** Each acts on the whole partition:
  - Reset my Progress tombstones the User's partition (`worker/src/reset.ts:19-21, 54-59`; route at `worker/src/sync.ts:157-160`).
  - An Admin's Delete all data, and the first step of a restore, tombstones the Library and **the Admin's own Progress** (`worker/src/reset.ts:40-52`; Admin-only route at `worker/src/sync.ts:151-155`).
  - Removing a User deletes their partition (`worker/src/users.ts:64-79`).
- **Indexes for the AI tools.** Tool reads compile filters to `json_extract(data, '$.field')` SQL (`worker/src/store.ts:33-60, 86-114`). The fields tools filter on get partial indexes. For example, `records_tasks_status` exists for `list_tasks`' `status` filter (`worker/migrations/0002_json_indexes.sql:1-13`). A Sentences tool that filters on a field should get a matching partial index in a new migration. Without one, the query still works over the `(owner, tbl, id)` primary-key prefix.

## 4. Backups (`packages/core/src/backup.ts`)

- The backup file is `version: 1`, with one top-level array per table (`packages/core/src/backup.ts:12-45`). Newer tables are optional fields ("Missing in backups made before …"). `privateTopics?: Topic[]` was added this way, and "older versions ignore it" (`packages/core/src/backup.ts:17-21`; commit `8453d68`).
- `assertBackup` lists the optional arrays it checks (`packages/core/src/backup.ts:53`). `assertUniqueIds` lists every table explicitly (`packages/core/src/backup.ts:59-65`).
- Kind (a) Progress is *not* stored as its own array. `withPersonalState` folds `goals`, `storyReading`, `answers` and `docReading` back onto their Library records on export, and `splitPersonalState` splits them off again on restore (`packages/core/src/personal.ts:195-246`). Tasks and Private topics are plain arrays.
- **Web**: `exportBackup` reads each table by name (`src/data/io.ts:193-238`; `tasks` at 201 and 224, `privateTopics` at 214). `restoreBackup` writes each one by name (`src/data/io.ts:334-376`; `privateTopics` at 345, `tasks` at 351).
- **Phone**: `exportBackup` (`mobile/src/data/backup.ts:54-90`; `tasks` at 75, `privateTopics` at 84) and `restoreBackup` (`mobile/src/data/backup.ts:159-205`; `privateTopics` at 173, `tasks` at 179).
- **Why backups must include Sentences.** A restore first empties every local synced table (`src/data/io.ts:278-294`; `mobile/src/data/backup.ts:127-133`). In the cloud, the restoring Admin's own Progress is tombstoned (`worker/src/reset.ts:46`). A Sentence table left out of the backup would be **deleted on every device of the restoring Admin**.
- `scripts/make-starter.ts` picks named Library fields from a backup (`scripts/make-starter.ts:1-20`), so a new Progress array is dropped from the starter with no change.

## 5. Reset my Progress and sign-out (web and phone)

Both are generic over `SYNC_TABLES` and `isLibraryTable`, so a new table is covered automatically:

- Web Reset my Progress: `src/data/io.ts:393-420`, with the progress set at 405.
- Phone Reset my Progress: `mobile/src/data/backup.ts:220-249`, with the progress list at 233.
- Web sign-out clears every synced table: `src/sync/account.ts:211-217`.

## 6. First sign-in merge (fold)

- `foldLibraries` builds the upload as an explicit object with one key per table (`packages/core/src/fold.ts:267-291`):
  - `tasks: kept('tasks').map(byTopic)` (275)
  - `storyReading: kept('storyReading').map((r) => repoint(r, 'id', storyMap))` (287)
  - `privateTopics: kept('privateTopics')` (289-290)

  `upload` is typed `Library = Partial<Record<SyncTable, …>>` (`packages/core/src/fold.ts:20`). **A table left out compiles, and is silently never uploaded** when a device that used the app before signing in merges into the cloud. Commit `2d02189` added the `privateTopics` line for exactly this reason ("The first sign-in fold keeps them, so one made on a phone before its first sync goes up too").
- If a Sentence holds an id of a Library record that the fold can remap (a story, a card, a Topic), it needs a `repoint` like `byTopic` (`packages/core/src/fold.ts:266`).
- The web caller (`src/sync/firstSignIn.ts:206-249`) and the phone caller (`mobile/src/sync/merge.ts:86-88, 134, 148`) iterate `SYNC_TABLES`. A Normal user uploads only non-Library tables (`src/sync/firstSignIn.ts:89-90`; `mobile/src/sync/merge.ts:88`).
- The merge summary names some tables (`src/sync/firstSignIn.ts:134-146`). Adding `['sentences', 'sentence']` there is optional.

## 7. MCP tools (Claude)

- The flow is: tool → `runAction` → handler → `LibraryStore`.
  - `registerTools` registers each tool with a zod schema (`worker/src/mcp/tools.ts:267-635`).
  - `runTool` creates a D1 store per call and retries on `BusyError` (`worker/src/mcp/tools.ts:238-256`).
  - `runAction` dispatches through a `handlers` map (`packages/core/src/actions/index.ts:21-68`).
  - Handlers read and write through `ctx.store.list/get/put/remove` with table names (`packages/core/src/library.ts:26-40`).
- **Tasks today.** `list_tasks` reads `ctx.store.list<Task>('tasks', { status })` and `create_task` does `ctx.store.put('tasks', task)` (`packages/core/src/actions/tasks.ts:7-58`). Both are registered with `run`, not `change`, so a Normal user may call them (`worker/src/mcp/tools.ts:568-600`). `change` answers a Normal user with `admin_only` before running (`worker/src/mcp/tools.ts:268-270`).
- **Story reading state** is read-only to Claude: `list_stories` and `read_story` read `storyReading` (`packages/core/src/actions/stories.ts:62, 82`). No tool writes it. Private topics are read through `userTopics` (`packages/core/src/actions/shared.ts:46-51`).
- **Types.** Each action needs its params and result in `ActionMap` (`packages/core/src/protocol.ts:558-586`; `list_tasks`/`create_task` at 578-579). Limits such as `MAX_TASKS_PER_LIST` live at the top of `protocol.ts` (`packages/core/src/protocol.ts:41-42`).
- **Text Claude reads.**
  - The connect-time guide lists what is Progress and which tools a Normal user may use (`worker/src/mcp/guide.ts:26-27, 31, 34`), and has a tool table (`worker/src/mcp/guide.ts:57-63`).
  - The `ADMIN_ONLY` message names the tools a Normal user can still use (`worker/src/mcp/tools.ts:211-216`).
  - `docs/mcp.md` mirrors these lists (`docs/mcp.md:13, 24, 76`).
- **Today's tools only add**, except for cards (`worker/src/mcp/guide.ts:27`). ADR 0002 says Users change and delete Sentences "by hand or through Claude", so Sentences would be the first Progress table with edit and delete tools. The store already supports `remove` (`packages/core/src/library.ts:38-39`).
- **Query budget.** Each run of a tool should stay at about 10 D1 queries, under the Free plan's 50 per request across `MAX_TOOL_ATTEMPTS = 4` (`worker/src/mcp/tools.ts:204-208`; `worker/src/store.ts:6-11`). Reads issued together are batched into one query.

## 8. Android app (`mobile/`)

- **No local schema change.** The phone stores every synced record in one generic `records (tbl, id, data, updated_at)` table (`mobile/src/store/db.ts:1-36`). `SCHEMA_VERSION = 3` changes only when data has to move (`mobile/src/store/db.ts:19-27, 100-110`). `privateTopics` needed no bump (commit `2d02189` touches no `mobile/src/store` file).
- Reads and writes use `LocalLibrary.list/get/put/remove(tbl, …)`, typed by `SyncTable` (`mobile/src/store/library.ts:163-177`). Each local write records an outbox entry (`mobile/src/store/library.ts:5-14`). Live screens subscribe by table name: `useLiveQuery(['stories', 'storyReading'], …)` (`mobile/src/stories/data.ts:20-29`; `mobile/src/store/live.ts:22`; `mobile/src/store/bus.ts:7-8`). Story reading is written with `library.put('storyReading', storyReadingWith(…))` (`mobile/src/stories/data.ts:60-66`).
- The phone has **no Board**, so Tasks have no UI there: "the web also has History and Board, which the phone leaves out" (`mobile/src/features.ts:1-29`). Tasks still sync and are backed up on the phone (`mobile/src/data/backup.ts:75, 179`).
  - Private topics do have phone UI: `mobile/src/data/topics.ts:16-75` and `mobile/src/settings/groups.tsx`, per commit `2d02189`.
- Pages are a `FEATURES` entry (`mobile/src/features.ts:21-29`) plus an expo-router route under `mobile/app/` (tabs are in `mobile/app/(tabs)/_layout.tsx:28-31`). The web equivalent is a feature plugin listed in `PLUGINS` (`src/app/plugins.ts:15-19`).

## 9. Who may write (UI gates)

- `packages/core/src/roles.ts` decides what each app *offers*. `canEditLibrary` covers the Library (`packages/core/src/roles.ts:13-20`). `canMakePrivateTopics` gives Private topics to every signed-in User (`packages/core/src/roles.ts:22-28`), exposed on the web through `src/app/libraryAccess.tsx:15-36`.
- The cloud is the real protection (`packages/core/src/roles.ts:6-7`). Sentences need no Library gate. A Sentences gate is needed only if local-only use (`role === null`) should differ.

## Every place a new Progress table must be added

Required (the table will not sync, back up or merge correctly without these):

- [ ] **Record type** in `packages/core/src/types.ts` (next to `Task`, `packages/core/src/types.ts:437-448`), with `id`, `createdAt` and preferably `updatedAt` (`packages/core/src/fold.ts:70-78`).
- [ ] **`SYNC_TABLES`** in `packages/core/src/sync.ts:8-32`, before `'kv'`. Leave it **out** of `LIBRARY_TABLES` (`packages/core/src/sync.ts:41`) so it is Progress.
- [ ] **Bump the pinned count** in `packages/core/src/sync.test.ts:6` (23 → 24).
- [ ] **Dexie table and schema version 13** in `src/db/db.ts`: the class property (`src/db/db.ts:54-80`) and `this.version(13).stores({ sentences: 'id, …' })` after version 12 (`src/db/db.ts:134-135`). Ship it in the same build as the `SYNC_TABLES` entry (`src/sync/engine.ts:111`; `src/sync/outbox.ts:113`).
- [ ] **First-sign-in fold**: add a key to the `upload` object in `packages/core/src/fold.ts:267-291`. The compiler will not catch a missing key. Add a `repoint` if a Sentence references a Library record.
- [ ] **Backup format**: an optional top-level array in the `Backup` interface (`packages/core/src/backup.ts:12-45`), plus `assertBackup`'s optional list (53) and `assertUniqueIds` (59-65). Keep `version: 1`.
- [ ] **Web backup**: `exportBackup` and `restoreBackup` in `src/data/io.ts:193-238, 334-376`.
- [ ] **Phone backup**: `exportBackup` and `restoreBackup` in `mobile/src/data/backup.ts:54-90, 159-205`.
- [ ] **Deploy the Worker before the apps**, since an old Worker refuses the unknown table with 400 (`worker/src/changes.ts:135`). No D1 migration is needed for storage (`worker/migrations/0001_init.sql:6`).

MCP tools (needed for "through Claude" in ADR 0002):

- [ ] **Params and results** in `ActionMap`, plus any limits, in `packages/core/src/protocol.ts:41, 558-586`.
- [ ] **Handlers** in a new `packages/core/src/actions/sentences.ts` (pattern: `packages/core/src/actions/tasks.ts`), registered in `packages/core/src/actions/index.ts:21-45`.
- [ ] **Tool registration** in `worker/src/mcp/tools.ts` (pattern: 568-600), with **`run`, not `change`**, so Normal users may use it (268-270). Update the `ADMIN_ONLY` text (211-216).
- [ ] **Claude's guide**: `worker/src/mcp/guide.ts:26-27, 31, 34, 57-63` (Progress list, "tools only add", Normal-user tools, tool table). Mirror it in `docs/mcp.md:13, 24, 76`.
- [ ] **Partial index** for any field a tool filters on, in a new `worker/migrations/0007_*.sql` (pattern: `worker/migrations/0002_json_indexes.sql:13`). The SQL text must match what `whereClause` writes (`worker/src/store.ts:33-60`).
- [ ] **Tests**: `packages/core/src/actions/*.test.ts`, `worker/test/mcp.test.ts`, and the query count in `worker/test/actions.test.ts` (`worker/src/mcp/tools.ts:204-208`).

UI (per app):

- [ ] **Web**: a data module such as `src/data/sentences.ts` (pattern: `src/data/tasks.ts`), live hooks (`src/data/hooks.ts`), and a feature plugin in `src/features/<name>/plugin.ts` listed in `PLUGINS` (`src/app/plugins.ts:15-19`).
- [ ] **Android**: a data module using `LocalLibrary` and `useLiveQuery([...tables])` (pattern: `mobile/src/stories/data.ts:20-66`), a `FEATURES` entry (`mobile/src/features.ts:21-29`) and a route under `mobile/app/`.
- [ ] **Role gate** in `packages/core/src/roles.ts` and `src/app/libraryAccess.tsx` / `mobile/src/libraryAccess.ts`, only if local-only use should differ from signed-in use.

Optional, or decisions to make:

- [ ] **Merge summary noun** in `src/sync/firstSignIn.ts:134-146`.
- [ ] **"Is the library empty" checks** for the starter offer: `src/data/languages.ts:37-40` and `mobile/src/starter/starter.ts:78, 93`. Decide whether Sentences count.
- [ ] **Older builds.** Decide how to handle devices that pulled Sentences before updating, since they drop them and move the cursor past (`src/sync/engine.ts:243, 282`; `mobile/src/sync/engine.ts:214, 238`). For example, reset the pull cursor in the Dexie v13 upgrade and a phone `SCHEMA_VERSION` 4 step, or accept the gap.
- [ ] **Cascades.** If a Sentence references a Library record, decide whether deleting that record should also delete it, as `CARD_PROGRESS_TABLES` does for cards (`worker/src/changes.ts:62-91`).

No change is needed for these, because they derive from `SYNC_TABLES` and `LIBRARY_TABLES`:

- the Worker partitioning, push and pull (`worker/src/partition.ts`, `worker/src/changes.ts:50-56`, `worker/src/sync.ts`)
- the Normal-user write check (`worker/src/sync.ts:111-114`, `worker/src/store.ts:170`)
- Reset my Progress, Delete all data and User removal (`worker/src/reset.ts`, `worker/src/users.ts:64-79`)
- the web outbox middleware (`src/sync/outbox.ts:16, 100-107`)
- the web and phone pull and push engines
- the web and phone Reset my Progress and sign-out (`src/data/io.ts:405`, `mobile/src/data/backup.ts:233`, `src/sync/account.ts:213`)
- the phone's SQLite schema (`mobile/src/store/db.ts`)
- the test sync server (`src/test/syncServer.ts:114`)
