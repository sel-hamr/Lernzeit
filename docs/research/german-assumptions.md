# Where the app assumes German

Research for [issue 71](https://github.com/sel-hamr/Lernzeit/issues/71), part of the map in [issue 65](https://github.com/sel-hamr/Lernzeit/issues/65). It states what the code does. It does not decide what the language switch should do.

- **Code read:** `382f44c`. "The old code" is `69f84cc^`, the last commit with language packs (2026-11-07, `69f84cc` removed them). See it with `git show 69f84cc^:<path>`.
- **Cases asked about:** French material with English meanings, and English material with Arabic meanings.
- **How sure:** **[ran]** means I bundled today's pure functions outside the repo and called them, with the old French and English packs as input. **[inferred]** means I expect it from the code but did not see it happen. Everything else is read directly from the code. No test suite was run and no screen was opened, so everything about how a screen looks is inferred.
- **Paths:** `core/` is `packages/core/src/`.

## Main facts

1. **Nothing records a language.** No card, deck, topic, story, question, grammar topic, Sentence or setting has a language field (`core/types.ts`). The old code did not have one on records either, only `Settings.learning` and `Settings.native`, one pair per install.
2. **The shared logic was never made per-language.** `answer.ts`, `reader.ts`, `german.ts`, `drills.ts` and `conjugation.ts` differ from the old code only in an import path (checked with `git diff`). French and English got the same results in the pack era as they do today. There is no old French or English version of that logic to bring back.
3. **What `69f84cc` removed** is the packs, the two settings, `lang`/`dir` for each language, the browser voice's language, two prompt parameters, and the conditions that hid German-only fields and hints on the web.
4. **Five areas never had a language version:** Android, Sentences, the MCP server's card, question, grammar and Sentence tools, CSV import, and the starter file.
5. **The old packs still fit.** Once each meaning is reduced to one language, the French and English packs type-check against today's pack types and pass today's parsers [ran].

## Breaks or gives wrong results

### Card shape

Old packs wrote French nouns with their article in the word ("le chien") and English nouns bare ("dog"), with `partOfSpeech: 'noun'` and no `gender` or `plural`.

| Where | Assumes | French / English today | Old code |
|---|---|---|---|
| `core/german.ts:47-59` `isPluralOnly`, `germanText` | A noun with a plural but no `gender` is plural-only, like "die Leute" | A noun card with its `plural` filled in shows, speaks and expects **the plural**: "le chien" becomes "les chiens", "child" becomes "children" [ran]. Pack cards have no plural, so they are not hit | Same |
| `core/german.ts:3-12` `splitArticle`; used in `src/data/cards.ts:40`, `mobile/src/cards/data.ts:54`, `core/cardPack.ts:68`, `core/csv.ts:61` | Leading der/die/das is an article | French is safe. English text starting with "die " is split: "die out" becomes gender `die`, word "out" [ran]. No old pack card is hit [ran] | The web card editor skipped it for other languages on blur; the save functions did not |
| `core/types.ts:114` `Gender`, `core/cardPack.ts:104`, `core/csv.ts:59` | Gender is der, die or das | `le`/`la` is dropped without a message on import | Same |
| `core/types.ts:105-113` `Conjugation` | Three tenses, six forms: ich, du, er, wir, ihr, sie | No place for other tenses. French has six matching persons, but the labels are German | Same |

Works as is: the French article is part of the text, so it is shown and spoken. Picture practice accepts 60 cards in each pack through `partOfSpeech` [ran].

### Answer checking

`core/answer.ts`, used by cards, grammar and questions on web and Android. All results here are **[ran]**.

| Typed | Answer | Result | Why |
|---|---|---|---|
| chien | le chien | close | `le la les el los las` are still in `ARTICLES` (line 20) |
| la chien | le chien | wrong, "The article is le" | Same |
| école | l'école | **wrong** | `l'` is not known as an article |
| chien | un chien | **wrong** | Nor are `un`, `une` |
| dog | the dog | **wrong** when English is the learned side | Nor are `the`, `a`, `an` |
| soeur | sœur | **wrong** | `œ` is not folded to `oe` |
| garcon | garçon | close, "Watch the accents" | Accents are folded for every language |
| ou | où | close | The same rule accepts a different word |
| jou, blu, sho | joue, blue, shoe | **close, "Watch the umlauts"** | `ae/oe/ue` count as typed umlauts in every language (`foldTyped`, line 49) |
| dont | don't | wrong | Apostrophes are compared |

- **Grammar exercises are stricter.** `core/grammar.ts:336` turns the slip rule off, so a missing French accent is **wrong** there. In the old French pack this touches 1 of the 24 exercises that need typing or a correction [ran].
- **Arabic meanings** (`src/features/flashcards/ReviewPage.tsx:72-80`, `mobile/src/practice/round.ts:86-95`) [ran]:
  - Missing vowel marks or a missing hamza count as close: كلب for كَلْبٌ, اخ for أخ.
  - A missing or added ال is **wrong**. Only `to/the/a/an` are stripped.
  - ه for ة and ى for ي are **wrong**.
  - Alternatives are split on `, ; /` but **not on the Arabic comma `،`**. For "دكان، متجر", typing either word alone is wrong. Seven cards of the old English pack are written this way.

**Old code:** identical. Better handling never existed.

### Reading and word lookup

`core/reader.ts` finds a card's forms in a text. It drives story highlights, coverage, difficulty, the word panel and the card links in Sentences.

| Pack | Words of its own A1-A2 stories found by its own cards [ran] |
|---|---|
| German | 5210 of 5617 (93%) |
| French | 73 of 343 (21%) |
| English | 57 of 294 (19%) |

The German pack is far larger, so these numbers mix vocabulary size with missing word forms.

- **Verbs get German endings** (`addPresent`, line 246) [ran]:
  - "manger" gives mange, but also mangest and manget. It never gives "mangeons" or "mangez".
  - "go" gives g, ge, gst, gt, gest and **get**, so "get" opens the card for "go". "goes", "going" and "went" are not found.
  - `verbForms` "went, gone" adds "gone" but not "went".
- **Two-word verbs match their first word** (line 347) [ran]: a card "to go" marks every "to". "get up" marks "get", and "se lever" marks "se".
- **Nouns and adjectives:** +s works for both languages. Adjectives get German endings: "petite" is found by luck, "bigger" is not. A French plural written with its article is ignored (`addPlural`, line 235).
- **Capital letters decide between cards** (lines 383-444): a noun is expected to have a capital. With both a noun and another card for "work" or "orange", "her work" picks the verb and "an orange" picks the adjective [ran].
- **Apostrophes split words** (`WORD_RE`, line 18) [ran]: "l'école" is "l" + "école" and "don't" is "don" + "t". `core/sentences.ts:14` treats both as **one** word, so the two tokenisers disagree on the same text.
- **All decks share one vocabulary.** With all three packs loaded, cards match across languages [ran]: French "les" opens "lesen", "mais" opens "Mai" and "des" opens the article card; English "was", "so", "an", "in" and "Last" open German cards, and "See" opens both "See" and "see".
- `SENTENCE_RE` (line 74) does not end a sentence at `؟` [ran]. This matters only for text learned in Arabic.

Still there from the packs: `le la les l un une the` are skipped before a noun (`WRITTEN_ARTICLES`, line 189), and Arabic prefixes are handled (lines 190-192, 315-319).

**Old code:** identical.

**Example highlighting differs by app.** The web looks for the card's whole text (`ReviewPage.tsx:344`), so "le chien" is not marked in "un chien" [inferred]. Android marks by stem and strips only German articles (`mobile/src/practice/example.ts:9-18`): for "the dog", it marks "The", "dog", "the", "there" and "them" [ran].

### Grammar drills

- `core/drills.ts` asks about der/die/das, plurals as "die …" (lines 54-58) and six German persons (`PERSON_LABEL` line 19, `PRONOUNS` line 35). French and English pack cards produce **no drill questions of any kind** [ran]. A topic with a drill then has only its written exercises.
- `core/actions/grammar.ts:93` finds a topic by title across the whole Library. `add_grammar` with a title that another language already uses adds to that topic. The three packs share no titles, but they do share section names such as "Verbs" [ran], so sections would mix on the Grammar page [inferred].
- `core/grammar.ts:555-562`: the "ask Claude" text says "I'm learning **German** grammar" and "Explain simply, in **English**". This is a wrong prompt, not only a label.

**Old code:** the drills were the same, but the web topic editor hid the drill choice for other languages. The Claude prompt took `language: { name, native }`. Both can be restored.

Written exercises (choices, typed gap, find the mistake, word order, translate) do not depend on the language. All 63 French and 48 English exercises parse [ran].

### Sentences

Added on 2026-12-14, after the packs were gone, so **no language version ever existed**.

- `core/actions/sentences.ts:34,72` refuses any gender other than der, die or das. French gender cannot be saved in that field. Leaving it out works.
- The User's Sentences are one list. The same text in two languages counts as a duplicate (`sentenceKey`, `core/sentences.ts:20`).
- The card links have all the problems listed under reading.
- The prompt "Save this **German** sentence to Lernzeit" is fixed in `src/features/sentences/ClaudeCheck.tsx:9` and `mobile/src/sentences/SentencesScreen.tsx:36`.

Note placement, study order and the required "form" and "position" explanations do not depend on the language.

### Stories and prompts

- `core/storyPrompt.ts:139-229,294-346`: the prompt always asks for a German story with an English translation and English notes. The level rules name German grammar such as Perfekt, Konjunktiv and "weil, dass, wenn".
  - **Old code:** took `language: { code, name, native }` and had general rules for each level beside the German ones. The general rules can be recovered from the diff of `69f84cc`. The prompt has been rewritten since (`4349094`, `ed9f743`), so they must be merged in, not reverted.
- `core/storyThemes.ts` has scenes set in Germany (lines 70, 97, 120, 151) and German tales (from line 33). It came after the packs.
- `core/actions/stories.ts:94,108` refuses a word note whose gender is not der, die or das.
- `core/stories.ts:18-21` gives a story without a topic to the first deck's topic. A French story would count its reading time toward German if a German deck comes first.

Saved stories work: text, translation and notes are free text, and all ten old French and English stories line up with their translations [ran].

### Voice

| Where | Today | Old code |
|---|---|---|
| `src/lib/speech.ts:33` | Always `de-DE` | Took a `lang` option |
| `src/data/voice.ts` `voiceOptions` | Thorsten whenever it is chosen | Thorsten only for German, plus the pack's language tag |
| `src/app/layout/VoiceSelect.tsx:21`, `src/features/settings/VoiceField.tsx:33` | Thorsten is always offered | Only for German |
| `mobile/src/speech.ts:53`, `mobile/src/settings/groups.tsx:306` | Always `de-DE`; only German voices are listed | Never language-aware |

French and English are therefore read by a German voice everywhere, including listening mode. The web part can be restored; Android's never existed.

The chosen voice is a device setting with one value (`core/settings.ts`), so today a device cannot remember one voice for each language.

### Today, goals and topics

- A topic is only a name. "German" is recognised by that name in the pack installer (`src/data/languages.ts`), `src/app/StarterDialog.tsx:15` and `mobile/src/starter/Welcome.tsx:37-43`. Android already suggests "English" as a plain study topic (`Welcome.tsx:15`).
- The word of the day (`core/today.ts:131`), due counts, the study queue, search and the reader's vocabulary use every deck. With several languages they mix.
- Time defaults to the first deck's topic, or the first active topic.
- Goals, streaks and study time themselves do not depend on the language.

**Old code:** same. It avoided mixing by refusing a second language in one install.

### CSV

`core/csv.ts:50-54`, never language-aware. Results are **[ran]**.

| Header | Result |
|---|---|
| `french,english` | Every row skipped: "English and German are required" |
| `english,arabic` | Every row skipped |
| `german,english` holding English words and Arabic meanings | Works, with misleading names |

`english` always means the **meaning** column. A file that uses it for the learned word needs `german` for its other column, and then both sides land the wrong way round.

### Backups and folding

- Backups (`core/backup.ts`) carry every table and no language. Nothing breaks, but a restored backup cannot say what language its cards are in.
- A backup from the pack era may still hold `learning` and `native` in its settings. `mergeSettings` keeps unknown keys, so they survive and nothing reads them [inferred].
- Folding (`core/fold.ts:137-172`) matches by name and text. Equal topics, decks or items in two languages would fold together.

### Starter content

- One file, one topic: `src/data/starter.ts:20-23` (`/starter/german.json`), `scripts/make-starter.ts:34`, `mobile/src/starter/starter.ts:20-24`.
- `scripts/starter-sql.ts:37-48` fills a cloud Library only while it is **empty and has no Users**. It cannot add French or English to a Library already in use.
- `src/languages/index.ts` loads only `./de` and puts every deck and story under `PACK.name`. The French decks passed through it came out under the topic "German" [ran].
- `Settings.levels` is one list, so it cannot say "German A2, French A1".
- Signed-in apps never install starter content (`src/data/languages.ts`, `updateStarterData`).

**Old code:** a folder per language, loaded on demand, one language per install. Restorable for the packs. A way to seed a shared Library with a second language never existed.

### MCP

- No tool takes or returns a language, and the list tools return everything together (`worker/src/mcp/tools.ts`).
- Descriptions, guide, prompts and server instructions tell Claude that the material is German with English meanings (`tools.ts:53-79,163-257`, `guide.ts:23-181`, `prompts.ts:22-154`, `server.ts:10-17`). Claude follows these, so they shape what gets written.
- One exception: `create_story` says "the language the student is learning (German unless they say otherwise)" and "own language (English unless they say otherwise)" (`tools.ts:114`).
- The card schema accepts only der, die or das as gender. All other text is free, so French and English material can be saved today.

**Old code:** the earlier local MCP server had the same German wording and the same `create_story` exception. The old `docs/languages.md` said Claude had to be told which language you learn.

### Android

Android started on 2026-11-22, after the packs were removed, and was **never language-aware**. It shares `core`, so every core result above applies. It adds:

- the fixed German voice and German-only voice list;
- German article handling in example highlighting;
- no `lang`, direction or right-to-left handling at all (see below).

## Only labels

These read wrongly for other languages but do not change a result.

- **Web, one change away.** Most labels use `useLanguage()`, which now returns a constant (`src/data/languages.ts:28-34`, `src/data/hooks.ts:23-38`). The old hook built it from the settings. Restorable.
- **Web, fixed text that was conditional before:** examples and hints such as "der Hund" in `CardEditor.tsx`, `QuickAdd.tsx:63`, `ReviewPage.tsx:820`, `TopicEditor.tsx` and `QuestionEditor.tsx`, and the always-visible Gender and conjugation fields. Restorable from the diff.
- **Web, fixed text:** `questions/PracticePage.tsx:225,309` ("English"), `questions/plugin.ts:11`, `WordPanel.tsx:236`, the login page and the tour.
- **Gender colours:** the story legend shows der, die, das and German samples (`StoryText.tsx:133,158`, `mobile/src/stories/StoryReader.tsx:435`). French and English nouns get no colour.
- **Android, all fixed text:** `CardsScreen.tsx:29-37,471-496`, `CardEditor.tsx:67,166-202`, `PracticeScreen.tsx:283,443,615`, `WordSheet.tsx:213-214`, `settings/groups.tsx:231-233,343-365`, `features.ts:30`, `QuestionPractice.tsx:133,188`, `search.tsx:170-172`, `sign-in.tsx:108`. New decks are named "German words" (`stories/data.ts:83`).
- **Letter buttons** offer ä, ö, ü, ß (web only). The old French pack listed its own letters; English had none.
- **Picture tiles** use the first letter after a German article, so every "le …" card shows "L" (`src/components/CardImage.tsx:75`, `mobile/src/cards/CardPicture.tsx:16`).
- **Sorting** uses German order (`LibraryPage.tsx:200`, `CardsScreen.tsx:87`, `search.tsx:56`). Differences for French and English are small.
- **"the" before the meaning** of the word of the day appears only when a card has a `gender` (`TodayPage.tsx:170`, `TodayScreen.tsx:411`), so French and English cards are unaffected.

## `lang`, `dir` and right-to-left text

**Still there on the web**

- `dir="auto"` on many inputs and some card text: `ReviewPage`, `CardEditor`, `QuickAdd`, `TopicEditor`, `QuestionEditor`, `StoryEditor`, `WordPanel`, `TodayPage`, `LibraryPage`, `DocEditor`.
- Mirrored arrows in Docs, and `text-start` in card examples.
- Arabic punctuation in answer checking, grammar and sentence starts.

**Removed by `69f84cc`**

- `useNativeText()` returned `dir: 'rtl' | 'ltr'`; it now returns only `lang: 'en'`. `useLearningText()` returned `dir: 'auto'`; it now returns only `lang: 'de-DE'`.
- The direction of the explanation in a grammar round (`Round.tsx`).
- `isRtl()` and a pack's `rtl` flag.

So Arabic text is marked as English, and has no direction set, in story translations, word notes, Sentence translations and notes, and parts of the card back. The words themselves still join and read correctly, but punctuation, mixed Arabic and English, and alignment follow a left-to-right line [inferred].

**Never there**

- Grammar rule text (`RuleText.tsx`) uses left-aligned tables and left padding with no direction. The old English pack's Arabic rules contain tables and lists.
- An Arabic font. Web and Android use Geist, then the system's fallback.
- Anything on Android: no `writingDirection` or `I18nManager` was found.
- Tight letter spacing is set on some headings, which suits joined Arabic letters badly [inferred].
- `foldText` keeps Arabic vowel marks, so a search for كلب does not find كَلْبٌ [ran].

## Do the old packs still fit?

Yes, after one step. Old packs wrote a meaning as a string or a map per language (`{ ar, fr, es, de }`). Today's `src/languages/types.ts` wants one plain string. With the old `localize()` applied, both packs type-check as today's `PackContent` and pass through today's `packLevels()` [ran].

| | French, explained in English | English, explained in Arabic |
|---|---|---|
| Levels | A1, A2 | A1, A2 |
| Cards (A1 + A2) | 95 + 50 | 95 + 50 |
| Stories | 3 + 2 | 3 + 2 |
| Questions | 10 + 6 | 10 + 6 |
| Grammar topics | 4 + 3 | 3 + 3 |
| Exercises | 63, all parse | 48, all parse |
| Missing card meanings | 0 | 0 |
| Word examples without a translation | 0 | **all 120** |

- Not present in either pack: `gender`, `plural`, `verbForms`, `conjugation`, and teaching notes on stories.
- French could be explained only in English. English could be explained in Arabic, French, Spanish or German.
- Card ids do not clash with the German pack [ran]; French and English ids start with `fr-` and `en-`.
- The helper files need today's import paths, and `src/languages/types.ts` and `index.ts` have lost `code`, `natives`, `rtl`, `endonym` and the multi-language `Text` type.
- The packs are small next to the German starter (898 cards, 107 stories).
- I checked shape only. Nobody has reviewed the quality of the Arabic here.

## What can be brought back

| Restorable from `69f84cc^` | Restorable, but must be merged | Never existed |
|---|---|---|
| French and English pack content | Story prompt with a language | A language on any record |
| `localize()` and the pack index | Claude prompt for grammar | Two languages in one install |
| `lang`/`dir` from the hooks | Web labels, in screens changed since | French or English word forms, drills and article rules |
| Voice language on the web; Thorsten only for German | Hidden German-only fields and hints | Any of it on Android, in Sentences, in CSV or in the starter |

## Questions this raises

1. Where does a record's language live? The topic name is the only hint today, and grammar topics and questions have no topic.
2. What do installed apps that do not know about languages do with French and English rows when they sync?
3. Should lookups and duplicate checks by title or text (grammar topics, Sentences, `sentenceKey`, folding) stay inside one language?
4. How does French or English content get into a cloud Library that is already in use?
5. Does a noun with its article in the text keep that shape, given the plural-only rule?
6. Which CSV column names apply when English is the learned language?
7. Is a missing French accent wrong in grammar exercises, as a missing umlaut is?
8. Is the voice remembered for each language, and are installed levels?
