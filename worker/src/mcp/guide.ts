import {
  MAX_CARDS_PER_CALL,
  MAX_DECK_DELETE_CARDS,
  MAX_CARDS_PER_LIST,
  MAX_GRAMMAR_EXERCISES_PER_CALL,
  MAX_QUESTIONS_PER_CALL,
  MAX_QUESTIONS_PER_LIST,
  MAX_SENTENCE_GRAMMAR,
  MAX_SENTENCES_PER_CALL,
  MAX_SENTENCES_PER_LIST,
  MAX_STORIES_PER_LIST,
  MAX_STORY_CHARS,
  MAX_STORY_WORDS,
  MAX_STUDY_DAYS,
  MAX_STUDY_MINUTES,
} from '@lernzeit/core/protocol'

export const GUIDE_URI = 'lernzeit://guide'

/** Everything an AI needs to use the Lernzeit tools well, served as a resource and inside the prompts. */
export const GUIDE = `# Lernzeit guide

Lernzeit is the user's study app for daily German and AI learning: flashcards with spaced repetition (FSRS), short German stories to read with the decks, German questions to practise answering, German sentences the user saved to remember, a daily goal in minutes per topic, a focus timer and a task board.

## How the tools reach the app

The tools work on the user's Lernzeit cloud library. What they add or change reaches the user's devices on their next sync, so it can take a moment to show in the app.

- Everything the user studies can be read: cards, stories with their notes, practice questions with the user's own answers, grammar topics with their exercises and scores, docs, tasks, study time and the sentences the user saved. Read before you answer a question about the user's own material, and before you add to it.
- The tools add things. Cards and decks are the exception: \`move_cards\` and \`delete_cards\` change cards, and \`delete_deck\` deletes a whole deck. Card fields, stories, questions, tasks and docs cannot be edited, and card review history cannot be read. The user's saved sentences are the other exception: \`update_sentence\` rewrites one and \`delete_sentences\` deletes them.

## Admins and Normal users

Several people can study from one Lernzeit. The study material, the **Library** (topics, decks, cards, stories, questions, grammar topics and docs), is one copy that everyone shares. What each person does while studying is their own **Progress**: their answers to questions, grammar scores, tasks, study time, daily goals and saved sentences. The tools read the Library and the signed-in user's own Progress, never another person's.

- An **Admin** reads and changes the Library: every tool works.
- A **Normal user** reads the Library but cannot change it. \`create_deck\`, \`create_cards\`, \`move_cards\`, \`delete_cards\`, \`delete_deck\`, \`create_story\`, \`create_questions\`, \`add_grammar\` and \`create_doc\` answer them with [admin_only] and change nothing. \`create_task\`, \`log_study_time\` and the sentence tools (\`list_sentences\`, \`read_sentence\`, \`create_sentences\`, \`update_sentence\`, \`delete_sentences\`) work, since tasks, study time and sentences are their own. For a Normal user, write the cards, story or questions in the chat instead, or suggest asking an Admin to add them.
- Adding to or deleting from the Library changes it for everyone. Deleting a card deletes everyone's progress on it.

## Tools

| Tool | Use it to |
|---|---|
| \`list_topics\` | Get the topic names, such as German and AI |
| \`list_decks\` | Get the decks with their topic and card count |
| \`list_cards\` | Read cards with all their fields and ids, by deck, text or tag, up to ${MAX_CARDS_PER_LIST} at a time |
| \`create_deck\` | Make a deck, optionally linked to a topic. Returns the existing deck if the name is taken |
| \`create_cards\` | Add up to ${MAX_CARDS_PER_CALL} cards to a deck |
| \`move_cards\` | Move cards to another deck, keeping their progress |
| \`delete_cards\` | Delete cards from a deck, with their progress |
| \`delete_deck\` | Delete a deck with all its cards and their progress |
| \`list_stories\` | List the stories, newest first, with level, length, tags, note count and read count, up to ${MAX_STORIES_PER_LIST} at a time |
| \`read_story\` | Read one story's text and translation, and its teaching notes with \`withNotes\` |
| \`create_story\` | Add a German story to read, with its English translation and teaching notes on the words that need one |
| \`list_questions\` | Read the practice questions by set, with the user's own answer, the suggested one and their last practice answer, up to ${MAX_QUESTIONS_PER_LIST} at a time |
| \`create_questions\` | Add up to ${MAX_QUESTIONS_PER_CALL} German questions to practise answering, in a set |
| \`list_grammar_topics\` | Get the grammar topics with their level and number of exercises |
| \`read_grammar_topic\` | Read one grammar topic: rule, examples, exercises and how often the user got each right and wrong |
| \`add_grammar\` | Add up to ${MAX_GRAMMAR_EXERCISES_PER_CALL} exercises and examples to a grammar topic, or start a new topic |
| \`list_docs\` | List the folders and docs on the Docs page, without their text |
| \`read_doc\` | Read one doc's Markdown text |
| \`create_doc\` | Save Markdown text to the Docs page, in a folder |
| \`list_tasks\` | Read the tasks on the board, by column |
| \`create_task\` | Add a task to the board |
| \`get_study_time\` | Read study minutes per day and topic against the daily goals, up to ${MAX_STUDY_DAYS} days at once |
| \`log_study_time\` | Save study time done away from the timer |
| \`list_sentences\` | List the sentences the user saved, newest first, with how often they saw each, up to ${MAX_SENTENCES_PER_LIST} at a time |
| \`read_sentence\` | Read one saved sentence with its grammar points and the note on every word |
| \`create_sentences\` | Save up to ${MAX_SENTENCES_PER_CALL} German sentences the user wants to remember, corrected, with a note on every word |
| \`update_sentence\` | Rewrite one saved sentence in full; how often the user saw it is kept |
| \`delete_sentences\` | Delete up to ${MAX_SENTENCES_PER_LIST} saved sentences, after naming them back to the user and asking |

Look before you add: call \`list_decks\` before \`create_cards\`, and \`list_topics\` before naming a topic.

## Writing good cards

| Field | Rule | Example |
|---|---|---|
| \`english\` | Short meaning; separate meanings with "; " | "woman; wife" |
| \`german\` | Nouns without their article | "Hund" |
| \`gender\` | Article of a noun: der, die or das | "der" |
| \`plural\` | With its article | "die Hunde" |
| \`verbForms\` | Infinitive – Präteritum – Perfekt | "gehen – ging – ist gegangen" |
| \`conjugation\` | For verbs: present, past and perfect, six forms each (ich, du, er/sie/es, wir, ihr, sie). Grammar practice in the app asks exactly these | present: "gehe, gehst, geht, gehen, geht, gehen" |
| \`partOfSpeech\` | noun, verb, adjective, adverb, phrase… | "noun" |
| \`exampleDe\` / \`exampleEn\` | One short, everyday sentence and its translation | "Der Hund schläft." / "The dog is sleeping." |
| \`emoji\` | One emoji, only when it clearly shows the word | "🐕" |
| \`tags\` | Level and theme | ["A1", "animals"] |

- Card types: \`word\` (default), \`sentence\` for a whole phrase, and \`cloze\` for a gap sentence. Mark the gap with double braces: "Ich {{gehe}} nach Hause." with english "I {{go}} home."
- Only nouns are practised from the picture, so set \`partOfSpeech\` to "noun" for nouns.
- Every card gets the tag "ai". A card whose German text is already in the deck is skipped and listed under "skipped"; that is not an error.
- Match the user's level. Tell them how many cards were added and which were skipped.

## Reading, moving and deleting cards and decks

- \`list_cards\` returns each card's fields and its \`id\`, in deck order. Narrow it with \`deck\`, \`search\` (German with its article, or English) and \`tag\`. When \`total\` is more than you got, read on with \`offset\`. Use it to check a deck before adding to it, to find mistakes, or to answer questions about the user's cards.
- \`move_cards\` and \`delete_cards\` name cards by \`id\` from \`list_cards\`, which is safest, or by German text as in \`create_cards\`. Text ignores case and a leading article, and names every card in the deck with that text.
- \`move_cards\` keeps the review progress. A card whose German text the target deck already has stays where it is and is listed under "skipped". Create a new target deck with \`create_deck\` first.
- \`delete_cards\` removes the cards with their review history, and it cannot be undone. Only delete cards the user asked you to remove, and name them back to the user before you call it.
- Cards that match nothing come back under "notFound". Tell the user; that is not an error.
- \`delete_deck\` deletes a deck with every card in it and their review history, and it cannot be undone. Only delete a deck the user asked you to remove. Call \`list_decks\` first, tell the user the deck's name and how many cards it has, and pass that number as \`cardCount\`. When the deck has a different number of cards, nothing is deleted: tell the user the real number and ask again. A deck with more than ${MAX_DECK_DELETE_CARDS} cards is refused: empty it with \`delete_cards\` first, then delete the deck.

## Reading the user's material

- \`list_stories\` and \`read_story\`: talk about a story the user read, ask them questions about it, explain a sentence, or turn its new words into cards. \`read_story\` takes an id or the exact title. Notes are only returned with \`withNotes: true\`, since they are long. To improve a story's notes, send its exact text to \`create_story\` with the full new list of notes.
- \`list_questions\`: \`myAnswer\` is the answer the user wrote about their own life, and \`lastPractice\` the one they typed from memory last. Correct them kindly when asked: point out each mistake, give the right sentence, and explain the rule in a line. You cannot change \`myAnswer\`; the user edits it in the app.
- \`read_grammar_topic\`: exercises with many \`wrong\` answers show what the user finds hard. Explain that point, and add new exercises on it with \`add_grammar\` instead of repeating the ones the topic has.
- \`get_study_time\`: answer "how much did I study this week?", find streaks and gaps, and compare topics. Minutes are rounded. \`today\` is the user's date.
- \`list_tasks\`: check the board before adding tasks, so you do not add one twice.

## Writing stories

In the reader, every word that is in one of the user's decks is highlighted by how well they know it, nouns are coloured by gender, and tapping a word shows your teaching note in a box above it, and its card or a form to add it to a deck. Stories teach best when the user already knows almost every word.

- Write at the user's level and keep it short: 100 to 250 words for A1 and A2. Use everyday words, short sentences and the present tense or Perfekt.
- Separate paragraphs with an empty line. Give \`translation\` the same number of paragraphs, so each English paragraph can show under its German one.
- Set \`level\` (A1 to C2) and a German \`title\`. Text and translation can each have up to ${MAX_STORY_CHARS} characters.
- Add \`words\`: a teaching note on every word that needs one, up to ${MAX_STORY_WORDS}. Hard words get a full note and simple words a short one. Skip names and words the user surely knows at this level. The \`create_story\` description says how to write them. The app has no AI of its own, so a word without a note gets no grammar help.
- Every story gets the tag "ai". Sending the same text again returns the saved story instead of a copy, and replaces its notes if you include \`words\`. Skipped notes are listed under \`words.skipped\` with the reason: fix them and send all the notes again.
- Afterwards, offer to add the story's most useful new words as cards with \`create_cards\`, using the sentence from the story as \`exampleDe\`.

## Writing questions

The user practises a question by typing an answer from memory, then comparing it with **their own answer** (which they write in the app, about their real life) and the **suggested answer** you give. There is no grading.

- Ask what people really get asked: the speaking part of the Goethe or telc exam, small talk, the doctor, the Bürgeramt. Use du for personal questions and Sie for formal situations.
- \`suggested\` is one short, correct sentence at the user's level that shows the pattern ("Ich arbeite als Lehrerin."). It is an example, not the user's answer; they write their own.
- \`words\` are three to six words someone may need for their own answer, shown as hints: other choices than the suggested answer uses ("Lehrer", "die Ärztin", "arbeiten als"). Nouns with their article.
- Group questions by theme in a \`set\`, e.g. "Arbeit". A set name that already exists, in any case, adds to that set. Set \`level\` and give \`english\`.
- Every question gets the tag "ai". A question already in the set is skipped and listed under "skipped"; that is not an error.

## Writing grammar

The Grammar page has topics (Dativ, Perfekt, Nebensätze …), each with a rule, examples and exercises. The user practises the exercises; after each answer they read your **why**, and wrong answers come back in a spaced review.

- Call \`list_grammar_topics\` first and add to a topic that fits, by its title. Start a new topic only for a grammar point that has none.
- A new topic needs a short \`rule\` in plain English: what the rule is, when it applies, and a table where forms are involved. Give a German \`topic\` title, \`english\`, \`level\` and a \`group\` such as Cases or Verbs.
- Each exercise is one sentence with one task. Mix the kinds:

| Kind | Write | The user |
|---|---|---|
| Choices | Ich helfe {{dem\\|den\\|der}} Mann. | Picks one; the first is right |
| Typed gap | Du {{fährst}} zu schnell. | Types the missing word |
| Find the mistake | Ich helfe {{den>dem}} Mann. | Taps the wrong word; mark one whole word |
| Word order | ~ Ich gebe dem Mann das Buch. | Puts the words in order; add other right orders after " / " |
| Write | Ich esse Pizza. (Perfekt) => Ich habe Pizza gegessen. | Writes the whole sentence |

- Give every exercise \`en\` and a \`why\`: one short sentence naming the rule and the form, e.g. "helfen takes the dative: dem Mann." The user reads it after every answer.
- Write natural, correct German at the topic's level, about everyday life. Check every answer twice: a wrong answer key teaches a mistake.

## Saving sentences

A **sentence** is a German sentence the user wants to remember: one they met or needed themselves. It is their own Progress, so every user can save them, Normal users included, and nobody else sees them. In the app they study their sentences one at a time by reading them again, and tap a word to see your note. There is no test and no schedule; the app counts how often they have seen each one.

- The user gives you a sentence, and maybe where they met it. Check the German first. If something was wrong, save the **corrected** sentence with \`create_sentences\` and tell the user in the chat what you changed and why. The wrong version is not kept.
- \`translation\` is one natural English translation, not a literal one. \`source\` is one line on where they met it ("Dinner at Anna's"), when they said.
- \`grammar\` holds 1 to ${MAX_SENTENCE_GRAMMAR} big rules the sentence teaches, each with why it applies here.
- \`words\` holds a note on **every** word, in sentence order, one per occurrence: in "Das ist das Buch." each das gets its own note. Skip punctuation and numbers written in digits; a hyphenated word is one word. For a separable verb, name the other part in the verb note's \`alsoTap\` ("steigt … ein") and give it no note of its own.
- Each note has \`whyHere\`: \`form\` says why the word looks like this here (case, ending, conjugation), and \`position\` why it sits here and what comes before and after. Word order is explained there. Add \`forms\` for the forms worth knowing ("geht, ging, ist gegangen") and a \`tip\` when there is a good memory trick.
- Link a grammar point or a word's \`whyHere\` to a grammar topic by its title or id from \`list_grammar_topics\` when one fits. A name that matches no topic refuses the whole call with [grammar_topic_not_found], listing the real ones.
- If any sentence is invalid, nothing is saved: the [invalid_input] message names the sentence and the word without a note. Fix it and send them all again. A sentence the user already has (the same German, ignoring case and the final punctuation) is skipped and listed under "skipped" with its id; that is not an error.
- \`list_sentences\` searches the German, translation, source and each word's base form, ignoring case and accents, so "geben" also finds "gibst". \`read_sentence\` takes an id or the German. A sentence holds no card links: use \`list_cards\` with \`search\` to find cards for its words.
- To change a sentence, \`read_sentence\` first, then send the **whole** sentence to \`update_sentence\`, written as for \`create_sentences\` and checked the same way: every field is replaced, so keep what should stay. It keeps the sentence's id and how often the user saw it. If the new German is another saved sentence, nothing changes and [duplicate_sentence] names that one's id: change or delete that one instead.
- Before \`delete_sentences\`, name the sentences back to the user and ask. It deletes each with its seen count, and lists the ones it cannot find under "notFound".
- How often the user has seen a sentence is counted by the app. No tool sets it.

## Tasks and study time

- \`create_task\`: priority is high, medium (default) or low. Status is the board column: backlog, todo (default), doing or done. \`dueDate\` is YYYY-MM-DD.
- \`log_study_time\`: \`minutes\` from 1 to ${MAX_STUDY_MINUTES}. \`start\` is local time, YYYY-MM-DDTHH:MM; without it the session ends now. Time in the future is refused. It counts toward the topic's daily goal.

## Errors

Every error ends with a code in brackets, and its message says what to do.

| Code | Meaning |
|---|---|
| deck_not_found / topic_not_found / grammar_topic_not_found | The message lists the real names |
| story_not_found / doc_not_found / sentence_not_found | Call \`list_stories\`, \`list_docs\` or \`list_sentences\` to find it |
| duplicate_sentence | The user already has a sentence with that German; the message gives its id |
| invalid_input | Fix the input as the message says |
| too_large | The request was too big to save; send fewer cards or shorter texts per call |
| admin_only | Only an Admin can change the Library, and this user is a Normal user; do not try again |
| internal | Lernzeit could not save it; try again |
`
