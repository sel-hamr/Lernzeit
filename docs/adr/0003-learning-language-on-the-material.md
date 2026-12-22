# The Learning language is on the material, not the Topic

Lernzeit will hold several **Learning languages** in one **Library**. Every Deck, story, Question, grammar topic and Sentence stores its own Learning language, fixed once it is created, and a card takes its Deck's. A record with no language is German, so nothing saved before this has to be rewritten. **Topics** have no language, not even one named "German": they belong to the whole app, for study time, Goals and Tasks, and show in every language.

## Considered Options

- **A language on the Topic, which its Decks inherit.** Questions, grammar topics and Sentences have no Topic, and neither do some Decks, so they would need a language of their own anyway.
- **One Topic per Learning language, next to a language on the material.** Study time would always go to the right language, but it ties Topics to languages, and a Topic is the app's.
- **Renaming the fields `german` and `english` to neutral names.** It would rewrite every card and break apps that are not updated and old backups. The names stay: `german` holds the Learning language and `english` the Meaning language.

## Consequences

- An English card has its Arabic meaning in the field `english`.
- Study time for Questions, grammar and Sentences still goes to the Topic of the first Deck that has one, whatever the language, so French Questions may count toward "German".
- Something made in the wrong language is deleted and made again. Cards move only between Decks of the same language, so Progress never crosses languages.
- A practice run stores its language too, because its Decks may be deleted later.
