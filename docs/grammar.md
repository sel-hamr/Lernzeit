# Grammar

A grammar course inside Lernzeit, in each [Learning language](languages.md). Each topic teaches the **rule**, shows **examples**, and practises it with **exercises that explain every answer**. A path tells you what to learn next, and a spaced **review** brings back what you got wrong until it stays. Topics that fit your cards also practise on **your own words**, and you can write your own topics, or let Claude write them.

## Where things live

| Part | File | Job |
|---|---|---|
| Topics and practice | [packages/core/src/grammar.ts](../packages/core/src/grammar.ts) | The text formats, the four kinds of exercise, practice and review rounds, progress, the Ask Claude message |
| Card questions | [packages/core/src/drills.ts](../packages/core/src/drills.ts) | Questions about your cards (gender, plural, verb forms); ordering by need and retries, shared with exercises |
| Conjugation tables | [packages/core/src/conjugation.ts](../packages/core/src/conjugation.ts) | Reads a verb card's conjugation; no grammar rules |
| Data | [src/data/grammar.ts](../src/data/grammar.ts), [src/data/drills.ts](../src/data/drills.ts) | Save and delete topics, install and update the starter topics, scores of exercises and cards |
| Starter topics | [src/languages/de/grammar.ts](../src/languages/de/grammar.ts) | The older German pack, for a browser that never signed in. The cloud Library gets its topics from `public/starter/german.json` |
| Starter verb tables | [src/languages/de/words.json](../src/languages/de/words.json), [src/data/languages.ts](../src/data/languages.ts) | The conjugation of all 139 starter verbs, and the one-time step that adds it to starter verbs saved before |
| Pages | [src/features/grammar/](../src/features/grammar) | The Grammar page, a topic, practice and review (one shared round), the topic editor |
| AI | [packages/core/src/actions/](../packages/core/src/actions), [worker/src/mcp/tools.ts](../worker/src/mcp/tools.ts) | `list_grammar_topics`, `add_grammar` and the `make_grammar` prompt |

## The starter topics

| Section | Topics |
|---|---|
| Nouns and articles | Der, die, das · Plural · Der, ein, kein |
| Cases | Nominativ und Akkusativ · Dativ · Genitiv |
| Pronouns | Personalpronomen · Possessivartikel |
| Prepositions | Präpositionen mit Akkusativ · Präpositionen mit Dativ · Wechselpräpositionen · Zeitangaben: am, um, im |
| Verbs | Präsens · Modalverben · Trennbare Verben · Perfekt · Präteritum · Reflexive Verben · Imperativ · Konjunktiv II · Passiv · Verben mit Präposition |
| Sentences | Verb an Position 2 · Fragen · Nicht und kein · Nebensätze: weil, dass, wenn · Relativsätze · Infinitiv mit zu, um … zu · Deshalb, trotzdem, obwohl |
| Adjectives | Adjektivendungen · Komparativ und Superlativ |

That is 31 topics, from A1 to B1. Each has a rule with tables, 3 or 4 examples with their English, and 9 to 16 exercises, 421 in all: 200 with choices, 74 typed gaps, 68 mistakes to find, 32 sentences to put in order and 47 to write. Every exercise has its English (except rewrites) and a **why**.

These are German's. The French Starter has 21 topics with 197 exercises and the English one 22 with 188, from A1 to B1, in `public/starter/french.json` and `public/starter/english.json` ([languages.md](languages.md#french-and-english-starters)).

### Installing and updating

- The starter topics are in the cloud Library from the start ([cloud.md](cloud.md#create-an-admin)). A signed-in app neither installs nor updates them, for any role.
- The rest of this list is for a browser with the starter topics from an earlier version of Lernzeit that has never signed in. It keeps them up to date until its first sign-in.
- When the app ships a new version of them (`STARTER_GRAMMAR_VERSION` in [src/data/grammar.ts](../src/data/grammar.ts)), every starter topic **you have not edited** is updated once. Exercise ids stay with their exercise, so your scores are kept; an exercise that was removed takes its score with it.
- A topic you edited is never changed. A topic you deleted stays deleted.

## The Grammar page

You switch the Learning language in Settings, on Android with tabs under the title. The path, **Continue** and **Review** hold only the topics of the current Learning language, and a new topic gets that one, for good ([languages.md](languages.md)). An open topic and a round stay in the topic's, with the words of the cards in it.

- **Continue** shows the next topic on your path with its progress: the one you started and have not mastered, or else the first new one. **Practise** starts a round; for a new topic, **Start: read the rule** opens it first.
- **Review** shows how many exercises are due, and **Start review** practises them. On the web the card shows only when something is due; on Android it says when the next one is.
- **Your path** lists the topics by level (A1, A2, B1, then topics without a level); **By section** lists them by section. The choice is remembered in this browser.
- Each topic has a ring that fills with how many of its exercises you know, a tick when it is mastered, and how many are **to work on**.

A topic is **mastered** when you know 80% of its exercises. You know an exercise when your last answer was right and your mistakes on it are made up for (its score is back to 0).

## A topic

- **Progress:** a bar and *3 of 15 exercises known · 2 to work on*.
- **The rule**, with its tables. On a phone a wide table scrolls on its own.
- **Examples**, each with a speaker button.
- **From your cards**, for a topic linked to a card drill: your words that fit it (your nouns in their gender colours, your plurals, your verbs with that tense's forms), or what to add to your cards when none fit yet.
- **Exercises:** **Show all** lists every exercise solved, with its kind, its meaning and its why, to read before or after practising.
- **Edit** and **Practise**.

## Practice

On the web, the top of a round shows how far you are: *3 of 12 done · 1 to try again*. The number of questions never grows, whatever you miss.

A round has up to 12 of the topic's exercises, the ones you get wrong first, then ones not done yet (in random order), then the rest, practised longest ago first. A topic linked to a card drill adds up to 5 questions about your words, spread among the exercises. On the web it also brings back up to 4 exercises you have answered before from other topics, never more than half the topic's own, each marked **Repeat** with its topic's name. A topic with no exercises of its own asks only about your cards, up to 15.

| Kind | You see | You answer |
|---|---|---|
| Fill the gap, with choices | *Ich helfe ___ Mann.* | Press a button or <kbd>1</kbd>–<kbd>4</kbd>. Articles always come as der, die, das in their colours |
| Fill the gap, typed | *Du ___ zu schnell. (fahren)* | Type the missing word |
| Find the mistake | *Das Buch gehört die Lehrerin.* as words | Tap the wrong word |
| Put the words in order | The words, shuffled, and the English | Tap them in order. **Take back** (or <kbd>Backspace</kbd>) and **Start over** undo |
| Write the sentence | *Ich esse Pizza. (Perfekt)* | Type the whole sentence |
| Your noun's gender | Its picture and *___ Hund* | <kbd>1</kbd> der, <kbd>2</kbd> die, <kbd>3</kbd> das |
| Your noun's plural | *der Hund* | Type it; *die* is optional |
| Your verb | *du ___ (fahren)* | Type the form; the pronoun is optional |

After each answer:

- The right sentence, with the answer in green, and its audio.
- **Right**, **Almost** (a small slip, see below) or **Not quite**, with the right choice (*Not quite: are*), the letters you got wrong marked, the order you built, or the word you tapped.
- **Why**: the exercise's explanation, such as *helfen takes the dative: dem Mann.* A verb question shows that tense's six forms from the card instead.
- **Ask Claude why** (or **Ask Claude for more examples** after a right answer) opens a new Claude chat with the topic, the exercise, your answer, the right one and the why, asking for a simple explanation, two more examples and three sentences to try. It names the topic's language ("I'm learning French grammar: …"). German and French are explained in English; English is explained in simple Modern Standard Arabic, not a dialect, with English words in bold, and its examples and sentences to try are in English.

A wrong answer comes back three questions later in the same round, once. Missed again, it waits for the review. **Don't know** shows the answer and counts as wrong. At the end: how many you got right the first time, how far the topic moved (*Personalpronomen 0% → 53% known*, and *Mastered* when it gets there), and the ones to work on with their answers. **Practise again** starts a new round.

<kbd>Enter</kbd> checks a typed answer or the word order, then goes on. <kbd>Esc</kbd> ends the round.

### Small slips

Typed answers are checked like typing mode, with one difference:

| You type | Answer | Result |
|---|---|---|
| *faehrst* | *fährst* | Right, with a note: write umlauts as ä, ö, ü |
| *Um* | *um* | Right, with a note: check the capital letters |
| *fahrst* | *fährst* | **Wrong**: watch the umlauts |

Typing mode accepts a missing umlaut as a slip. Grammar does not, because the umlaut is often the point: *Äpfel*, *fährst*.

French and English topics follow the table in [languages.md](languages.md#checking-answers): a missing French accent (*ecole*) and a missing English apostrophe (*dont*) are wrong here, *oe* for *œ* is a slip, *do not* for *don't* and British or American spelling are right, and an English article too many or missing is wrong. `ae`, `oe` and `ue` stand for an umlaut only in German.

Word order is compared without capitals or punctuation, so any right order counts. When another right order starts with a different word, the first word's tile is shown in lowercase, so its capital does not give the start away; commas are left off the tiles because they move with the order.

## Review

Each exercise remembers when it is due again:

| Answer | Comes back |
|---|---|
| Wrong | 10 minutes later |
| Right, the 1st time in a row | 1 day later |
| 2nd, 3rd, 4th, 5th time in a row | 3, 7, 16, 35 days later |
| 6th time and after | 75 days later |

**Review** practises up to 20 due exercises from every topic of the current Learning language, most overdue first, in mixed order, each labelled with its topic. It works like practice, and only asks exercises you have practised before. Card questions are not reviewed here; your cards have their own schedule in Flashcards.

## Writing a topic

**New topic** or **Edit** opens the editor. Every field is plain text:

| Field | Format |
|---|---|
| Title, meaning, Summary | One line each. The meaning field is named after the Meaning language: English, or Arabic for English topics |
| Section | Pick one or type a new one. Empty means *My topics* |
| Level | A1 to C2, or none. The path orders topics by it |
| Rule | A blank line starts a new paragraph. `- ` lines make a list, `\| a \| b \|` lines a table (a `\|---\|---\|` line under the first row marks the header), `### ` a heading, `**bold**` and `*italic*` |
| Examples | One per line: `German = English`, or the topic's Learning language = its Meaning language. The meaning is optional |
| Exercises | One per line: `exercise = meaning // why`. The meaning and why are optional |
| Also practise with my cards | Only the drills of the topic's language: None, der / die / das (le / la in French), plurals, French feminines, or your verbs (every tense, or one) |

The four kinds of exercise:

| Write | Kind |
|---|---|
| `Ich helfe {{dem\|den\|der}} Mann.` | Choices; the first is right, and they are shuffled |
| `Du {{fährst}} zu schnell.` | Typed gap. `{{fandest/fandst}}` takes either spelling |
| `Ich helfe {{den>dem}} Mann.` | Find the mistake: shows *den*, the fix is *dem*. Mark one whole word |
| `~ Ich gebe dem Mann das Buch.` | Word order. `~ A / B` adds another right order with the same words |
| `Ich esse Pizza. (Perfekt) => Ich habe Pizza gegessen.` | Write the sentence. `=> A / B` takes either |

A line the app cannot use stops the save and says which line and why. An exercise whose text you do not change keeps its score; removing an exercise removes its score.

## Asking Claude

Two ways, both through Claude:

- **Ask Claude why**, after any exercise, opens claude.ai in a new tab with the question filled in. Nothing is sent until you send it there.
- **Claude** ([docs/mcp.md](mcp.md)) writes grammar into the app. The `make_grammar` prompt asks for exercises on a topic at your level; Claude calls `list_grammar_topics`, then `add_grammar` to add them to the topic that fits, or to start a new one with a rule. Exercises the app cannot use are refused before anything is saved, and ones a topic has already are skipped. Claude sees topic names only, never your answers or scores.

## Your cards in grammar

Card questions come from the card's own fields, never from rules:

| Drill | Uses |
|---|---|
| der / die / das | `gender` of a word card |
| Plural | `gender` and `plural` (`die Hunde` or `Hunde`) |
| Verbs | `conjugation`: each tense as six forms, for *ich, du, er/sie/es, wir, ihr, sie* |

```json
"conjugation": {
  "present": "fahre, fährst, fährt, fahren, fahrt, fahren",
  "past": "fuhr, fuhrst, fuhr, fuhren, fuhrt, fuhren",
  "perfect": "bin gefahren, bist gefahren, ist gefahren, sind gefahren, seid gefahren, sind gefahren"
}
```

- `–` marks a form that is not asked (*regnen*: `–, –, regnet, –, –, –`, shown with *es*), and `/` gives two right spellings.
- A tense is asked only when its line has exactly six forms. A verb without a conjugation is not asked.
- All 139 starter verbs have one. For your own verbs, write it in the card editor (**Conjugation**: Present, Past, Perfect), a card pack, a CSV (`present`, `past`, `perfect` columns, and `future` for French), or let Claude fill it (`create_cards` takes `conjugation`).
- Starter verbs saved before conjugations existed get the pack's table once, unless you changed their verb forms or gave them a table yourself.

**French and English** ([languages.md](languages.md#drills-on-your-own-cards)), from `packages/core/src/drills.ts`:

| Drill | French | English |
|---|---|---|
| Gender | `nounGender`: *le · masculine* or *la · feminine*, the word shown without its article (*école*). A noun without `nounGender` is not asked | – |
| Plural | The irregular `plural` a card holds, *les* optional | The irregular `plural` a card holds |
| Feminine | `feminine` of an adjective: *beau* → *belle* | – |
| Verbs | `conjugation` in four tenses (présent, passé composé, imparfait, futur simple), for *je* to *ils/elles*, the pronoun optional (*j'irai* or *irai*); *suis allé/suis allée* takes both | The past and the participle from `verbForms`: *go* → *went*, *gone* |

Card scores are kept per card and drill, and shared between topics: a noun you got wrong in *Der, die, das* comes first in any topic that asks about genders. The [Genders](training.md#genders) page uses the same gender scores. Grammar never changes the flashcard schedule.

## Data

| Table | Fields | Index |
|---|---|---|
| `grammarTopics` | `id`, `language` (none means German), `title`, `english`, `group`, `level`, `summary`, `rule`, `examples` (`de`, `en`), `exercises` (`id`, `text`, `en`, `why`), `drill` (`kind`, `tense`), `createdAt`, `updatedAt` | `id, group, createdAt` |
| `exerciseStats` | `id` (the exercise id), `topicId`, `right`, `wrong`, `score`, `streak`, `lastAt`, `due` | `id, topicId` |
| `drillStats` | `id` (`cardId:drill`), `cardId`, `drill`, `right`, `wrong`, `score`, `lastAt` | `id, cardId, drill` |

- `score` rises by 2 for a wrong answer and falls by 1 for a right one, never below 0. `streak` counts right answers in a row and sets `due`.
- Deleting a topic deletes its exercise scores. Deleting a card or a deck deletes its drill scores.
- `grammarTopics` is in the shared Library, which only Admins change. `exerciseStats` and `drillStats` are each User's own Progress.
- All three tables are in backups. Backups made before grammar restore without them.

Practice and review time count toward the first deck's topic, for example German, whatever language you practise, like question practice does, unless a timer is already running for it. Each is saved as a session with a note such as *Grammar: Dativ* or *Grammar: Review*. [Genders and Sounds](training.md) count here too. **Settings → Count grammar practice as study time** turns it off.

## Why topics are mixed

The review mixes topics, and a round repeats a few exercises from older ones. Mixing grammar topics, with feedback, often leads to better results a week later, though you may make more mistakes while practising: [Nakata & Suzuki 2019](https://doi.org/10.1111/modl.12581). In real classes it helped only where learners got feedback ([Schweppe et al. 2025](https://doi.org/10.1037/edu0000917)). This is research on the method; Lernzeit itself was not tested.

## Later

- Exercises with more than one gap.
- Listening exercises: hear a sentence, then answer.
- A placement check that marks the topics you already know.

## Why this way

German-only apps such as [KasusKnacker](https://apps.apple.com/app/id6757100358), [German Case Practice](https://apps.apple.com/app/id1247446191) and Der Die Das drill gender, cases and verbs, because these are the hardest part of German for most learners. A chat with an AI explains well but forgets what you got wrong. Lernzeit teaches the rule, explains every answer, remembers your mistakes and brings them back on a schedule, and practises on the words you already study; Claude is one tap away when you want more.

## Known limits

- One gap per exercise.
- Your own verbs need their conjugation written before they are asked.
- The starter content stops at B1.
- Ask Claude opens claude.ai; it needs a Claude account and leaves the app.
