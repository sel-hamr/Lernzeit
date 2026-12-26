# Sentences

> Status: built. Claude's tools, the web page and the Android page.

Save the sentences you want to remember, and study them until you do. You give Claude a sentence. Claude corrects it if needed, translates it, and writes a note on every word: what it means, why it has this form, and why it sits where it does. Lernzeit shows your Sentences one at a time and counts how often you have seen each one.

A **Sentence** is part of a User's own **Progress** ([ADR 0002](adr/0002-sentences-are-progress.md)). Only that User sees it, every User can save them, Normal users included, and it is not a card and not in the Library.

Each Sentence stores its [Learning language](languages.md), which never changes. The page shows only the Sentences of the current Learning language. You switch it in Settings, on Android with tabs under the title. Claude names the language of each Sentence it saves, from the sentence itself (`create_sentences` takes a required `language`).

## Saving a Sentence

1. Open **Sentences** and press **Add with Claude** (**Open Claude** while you have no Sentences).
2. Claude opens with "Save this German sentence to Lernzeit: ", naming the current Learning language ("Save this French sentence to Lernzeit: "). Finish it with your sentence, and where you met it if you like. If the sentence is really in another of the three languages, Claude saves it in its own language and says so.
3. Claude checks the sentence. If something was wrong, it saves the corrected sentence and tells you in the chat what it changed. The wrong version is not kept.
4. Claude saves it through the [Claude connector](mcp.md), and it shows up after the next sync.

You can also just ask Claude, or pick the `save_sentence` prompt from the connector's menu.

The app never adds or edits a Sentence by hand. To change one, ask Claude: it rewrites the whole Sentence, and how often you have seen it is kept. You can delete a Sentence in the app or ask Claude to.

## What a Sentence holds

Claude writes every field, so a saved Sentence is always complete.

| Field | Required | Holds |
|---|---|---|
| `language` | no | Its Learning language. None means German |
| `german` | yes | The sentence in its Learning language, corrected. The field keeps its name in every language; Claude's tools call it `text` |
| `translation` | yes | One natural translation into the Meaning language (English, or Arabic for English Sentences), not a literal one |
| `source` | no | One line on where the User met it ("Dinner at Anna's") |
| `grammar` | 1 to 3 | The big rules the sentence teaches: `{ rule, why, grammarTopicId? }` |
| `words` | a note on every word | See below |
| `id`, `createdAt`, `updatedAt` | set by the app or the Worker | |

There is no level, tag, group, Topic, stored audio or register note.

### Word notes

One note per word, in sentence order, one per occurrence: in "Das ist das Buch." each *das* has its own note, because its position belongs to one place. Punctuation is skipped and a hyphenated word counts as one. Words are split as stories split them ([stories.md](stories.md#french-and-english)): French *l'* + *école* are two words, English *don't* is one, and the straight and the curly apostrophe are the same. A word already covered by an earlier note's `alsoTap` (the *ein* of "steigt … ein") needs no note of its own.

| Field | Required | Holds |
|---|---|---|
| `word` | yes | As written in the Sentence |
| `alsoTap` | no | Separable verbs ("steigt … ein"), English phrasal verbs ("look … up"), French negation ("ne … pas") and *est-ce que* |
| `baseForm` | yes | Dictionary form. German nouns leave the article to `gender`; French nouns write it (*la pomme*, *l'école*) |
| `partOfSpeech` | yes | |
| `gender` | no | German nouns: der, die or das |
| `nounGender` | no | French nouns: `m` or `f` |
| `translation` | yes | Short meaning in the Meaning language |
| `meaning` | yes | One simple line explaining the word |
| `whyHere` | yes | `{ form, position, grammarTopicId? }`. **form**: why the word looks like this here (case, ending, conjugation). **position**: why it sits here and what comes before and after. Word order lives here, not in a block of its own |
| `forms` | no | The forms worth knowing: "geht, ging, ist gegangen", "groß, größer, am größten" |
| `tip` | no | A memory trick |

For example, **mir** in "Kannst du mir bitte das Salz geben?": form "Dativ of *ich*: the person who receives", position "middle, before *das Salz*: a pronoun comes before a noun", linked to the Dativ grammar topic.

These notes have their own shape. They are not story notes (they have no `sentence` field).

A note whose gender does not fit the Sentence's language is refused as [languages.md](languages.md#word-notes) says, and nothing in the call is saved: the error names the Sentence, the note and the fix, such as "French nouns use nounGender (m or f), not gender. Write the article in baseForm: la pomme." `create_sentences` checks the notes by the language it names, and `update_sentence` by the Sentence's own, which it cannot change.

### Links

- **Grammar topics**: a `grammarTopicId` links a grammar point or a word note to a Library grammar topic. If the topic is deleted, the link is simply not shown.
- **Flashcards**: a Sentence holds no card ids. The word's cards are matched each time it is shown, the same way the story reader matches them.

## Studying

Sentences are studied, not tested. There is no typing, rating, word ordering or self-check, and no schedule.

```
┌────────────────────────────────────────────────┐
│  [ Search sentences          ]  2 of 5 matching│
│                                                │
│  Dinner at Anna's                          ⋯   │
│  Kannst du mir bitte das Salz geben?    ▶      │
│  Can you pass me the salt, please?             │
│                                                │
│  • The verb comes first in a yes/no question.  │
│  • The person who receives takes the Dativ.    │
│                                                │
│  mir   me, to me                               │
│  Form: Dativ of ich: the person who receives   │
│  Position: before das Salz: a pronoun comes    │
│  before a noun                      → Dativ    │
│                                  [Show card]   │
│                                                │
│  Seen 4 times · last 3 days ago                │
│  [← Previous]                       [Next →]   │
└────────────────────────────────────────────────┘
```

- **One Sentence at a time.** The card shows the `source`, the Sentence with a play button, the translation and the grammar points. **Previous** and **Next** move between Sentences.
- **Tap a word** to open its note inside the card, not in a popup: meaning, form, position, forms, tip and the grammar topic link.
- **The matching flashcard is shown separately**, as in the story reader. Words that match a card get a dotted underline.
  - Wide screens (1100px and up): a panel beside the Sentence uses the reader's word panel. It shows the card with New / Learning / Known and **Open card**, or "Not in your decks yet" with **Add card** for Admins.
  - Narrow screens: the note has **Show card**, which opens it in a dialog. For a word without a card, Admins get **Add to a deck** there; a Normal user gets no button.
- **Search**: the box above the card narrows which Sentences Previous and Next go through ("2 of 5 matching"). It matches the Sentence and the translation, in the current Learning language. There is no separate list page.
- **Order**: never-seen Sentences first, newest of those first, then the ones seen longest ago, so every Sentence comes back in turn.
- **Seen**: a Sentence counts as seen once it is on screen, at most once per local day. There is no button. The card shows "Seen 4 times · last 3 days ago", or "New".
- **Delete**: the ⋯ menu on the card, with a confirmation first. The next Sentence then shows.
- **Switching**: on the web you switch in Settings, on Android with this page's own tabs. When another device switches, the open Sentence and a word being added from it stay, and the new Learning language shows once you come back to the page. Tapping the tab that is shown keeps the User in it.
- **Study time**: active time on the page is saved as a **Study session**, the same way story reading is. It goes to the same Topic that Questions practice uses, unless a timer is already running for it. A new setting, **Count sentence study as study time**, controls it and is on by default.

## Where it is in the app

- **Feature** `sentences`: labelled "Sentences" (its short label too), at `/sentences`, with the `TextQuote` icon.
- **Menu**: under **Learn**, between Stories and Questions. It sits next to Stories because it uses the reader's word panel.
- **Phone**: in the menu. The bottom bar stays Today, Cards, Stories, Timer. The bar stays visible on the page.
- **Settings → Features**: a switch, on by default, with the description "Your own sentences, with a note on every word." Turning it off removes the page from the menu and deletes nothing. Claude can still save Sentences.
- **Empty page**: "No German sentences yet" (or French, or English), then what Claude does with a sentence and that Claude is an AI assistant with its own app and website. Beside it is an **example** of a saved Sentence with notes on its words, so you see what you get before you connect anything. There is one button:
  - not connected: **Connect Claude**, which leads to Settings → Claude. "You do this once. It takes about a minute."
  - connected: **Open Claude**, which opens a chat with "Save this German sentence to Lernzeit: " (or French, or English) for the User to finish
- **Add with Claude**: once there is a Sentence, the page header has this button. While Claude is not connected it is a link, **Connect Claude to add more**.
- **Left unchanged**: Today, the ⌘K search (the page has its own search, so there is no `?sentence=` link) and the starter tour.

### Android

The same page in the phone's menu, with the same study view, search, order, seen count, delete, study time, empty state and **Add with Claude**. The matched card opens in a sheet instead of a panel.

- **Add with Claude** is the wand button in the page's header. The phone has no Settings → Claude, so when Claude is not connected, **Connect Claude** (and the wand) open a sheet with the steps and the connector's address, the same steps as Stories' **Write with AI**.
- The note on a tapped word has **Show card** (or **Add to a deck**), which opens the story reader's word sheet. A word without a note opens it straight away.
- Delete is in the card's ⋯ sheet, then Android's own confirmation.
- `countSentenceTime` is read from the synced settings. Like the switches for reading, questions and grammar time, it is changed on the web.

## AI

Five tools on the Claude connector. They are registered for every role (`run`), because Sentences are the User's own Progress.

| Tool | Takes | Returns |
|---|---|---|
| `list_sentences` | `language?`, `search?`, `limit?` (up to 100, the default), `offset?` | Newest first, with `total` and `otherLanguages`. Each Sentence: `id`, `language`, `text`, `translation`, `source`, dates and the seen count. No word notes or grammar |
| `read_sentence` | `sentence`: an id or the text | Every field. Grammar topic links come back as `{ id, title }`, and a link to a topic that no longer exists is left out. No flashcard links: Claude uses `list_cards` with `search` |
| `create_sentences` | `language` and up to 10 Sentences | `saved: [{ id, text }]`, `skipped: [{ text, existingId }]` |
| `update_sentence` | `sentence` (an id or the text) and the **full** new content | The updated Sentence, as `read_sentence` returns it |
| `delete_sentences` | Up to 100 Sentences, each by id or text | What was deleted, and `notFound` |

### Rules

- **Validation is all-or-nothing** for create and update. If any Sentence is invalid, nothing is saved, and the error (`invalid_input`) gives the Sentence's number and the word without a note. Required: `text`, `translation`, 1 to 3 grammar points and a note on every word.
- **Duplicates**: text the User already has in that Learning language (the same text after trimming, ignoring case and the final punctuation), or text repeated in the same call, is skipped and listed under `skipped` with the existing id. The rest are saved.
- **Update** has no partial edits. The full content is required and validated as on create. It keeps `id`, `createdAt` and the seen count. If the new text matches a *different* Sentence of its language, the update is refused with `duplicate_sentence`, which names that Sentence's id.
- **Delete**: the tool description tells Claude to name the Sentences back to the User and ask first. There is no count guard, because only the User's own Progress is touched.
- **Search** in `list_sentences` matches the text, translation, `source` and each word note's `baseForm`, ignoring case and accents, so *geben* also finds *gibst*. This is wider than the app's search, because Claude has no screen to scroll through.
- **Grammar topic links** in the input take an id or a title from `list_grammar_topics`, and the Sentence stores the id. If a topic can't be found, the whole call is refused with `grammar_topic_not_found`, which lists the real topic names.
- **The seen count is read-only** to Claude. No tool sets or resets it.
- **Limits**: the text up to 300 characters and 40 words. Translation up to 300 characters, `source` up to 200, each note text up to 300 (the same as story notes).
- **New error codes**: `sentence_not_found` (call `list_sentences`) and `duplicate_sentence`.

### What Claude is told

- The server instructions get a line on Sentences. The Normal-user instructions and the `admin_only` message list the Sentence tools as working for everyone.
- The guide gets a section on saving sentences: write the word notes in order, one per occurrence, write 1 to 3 grammar points, save the *corrected* sentence and tell the User what changed. Its error table gets the new codes. Its line about content that can't be edited gets an exception for Sentences.
- A new prompt, `save_sentence`, takes `sentence` and an optional `source`.
- [mcp.md](mcp.md) lists the five tools, and the guide test covers them.

## Data

Two new Progress tables. Sync keeps whichever copy of a record has the newest `updatedAt`, for the whole record. If the seen count were on the Sentence itself, a device marking an old copy as seen would write the old text back over Claude's update. Keeping them apart avoids that, and updates keep the seen count with no extra work.

| Table | Key | Record | Written by |
|---|---|---|---|
| `sentences` | Sentence id | `{ id, language?, german, translation, source?, grammar[], words[], createdAt, updatedAt }` | Claude (create, update), and deletes from the app or Claude |
| `sentenceStudy` | the Sentence's id, as with `storyReading` | `{ id, seenCount, seenAt, updatedAt }` | the apps. Claude only reads it |

- The types go in core. Both tables go in `SYNC_TABLES` (before `kv`) and stay out of `LIBRARY_TABLES`, which is what makes them Progress. The pinned table count goes from 23 to 25.
- **Seen** is only a timestamp. A Sentence counts as seen again when `seenAt` is on an earlier local day than today on the device showing it. "Last seen", the order and the "New" label all come from `seenAt`.
- **Web**: Dexie version 13 adds `sentences: 'id, createdAt'` and `sentenceStudy: 'id'`, in the same build as the `SYNC_TABLES` entries.
- **Phone and cloud**: no table schema change. Both store records generically, and the Worker puts every non-Library table in the writer's own partition. So pull, the Normal-user check, Reset my Progress, Delete all data and removing a User cover both tables automatically.
- **Cloud search**: no D1 migration and no index. Search, duplicate checks and look-ups by text load the User's Sentences in one query and filter them in the Worker. Revisit only if a list reaches thousands.
- **Settings**: `countSentenceTime`, on by default, and a new Study session source for Sentences.

### Deletes

- Deleting a Sentence, in the app or with `delete_sentences`, deletes its `sentenceStudy` record in the same write.
- A study record left without its Sentence (seen offline on one device while another deleted it) is ignored by the apps and the tools. Nothing cleans it up.
- Deleting a Library grammar topic doesn't touch Sentences. The link just stops showing.

### First sign-in

The fold keeps both tables from the device. Every `grammarTopicId` in a Sentence (in `grammar` and in each word's `whyHere`) is remapped like other grammar topic links, and `sentenceStudy` is kept as it is, because its ids are the Sentences' own. The merge summary counts them as "sentence".

### Backups

Backups have two optional arrays, `sentences` and `sentenceStudy`. Both are checked for unique ids and included in export and restore on the web and the phone. Without them, a restore would delete an Admin's Sentences, because a restore replaces the Admin's own Progress. The starter backup has none, and Sentences don't count when the app checks whether the library is empty before offering the starter.

### Older builds and rollout

- Deploy the Worker first. An old Worker refuses an unknown table.
- A device on an older build drops the Sentences it pulls but still moves its sync position past them. So the Dexie version 13 upgrade and a phone schema version 4 step reset the pull cursor (only the cursor, not the merged flag). Each device downloads every record again once, and local edits waiting to sync are kept.

## Why this way

- **Progress, not Library**: the sentences worth remembering are the ones a learner met or needed themselves, and a Normal user can't add to the Library ([ADR 0002](adr/0002-sentences-are-progress.md)).
- **Studied, not tested**: a prototype tried four test flows (recall and rate, type it, read and say, build it) and all four were too much. Reading a well-explained sentence again is the point.
- **No groups**: Sentences come in one at a time, so one searchable list is enough. A group field can be added later as an optional field.

## Known limits

- You need Claude connected to add or change Sentences. Without it you can still study and delete them.
- If two devices show the same Sentence offline on the same day, the seen count can end up one too low.
- Claude can be wrong. The word notes explain the corrections so you can check them.

## Out of scope

- Saving a Sentence from a Story or the Journal.
- Sharing Sentences with other Users, or an Admin moving one into the Library.
- Groups or tags.
- Testing Sentences and spaced repetition.
- Adding or editing a Sentence by hand in the app.
