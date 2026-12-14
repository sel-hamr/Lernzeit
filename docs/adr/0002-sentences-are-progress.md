# Sentences are each User's own Progress

A **Sentence** is a German sentence a User saves to remember, with its meaning and notes on its words and grammar. We keep Sentences in each User's **Progress**, not in the shared **Library**, so a Normal user can have Claude save and change their own, delete them in the app or through Claude, and nobody else sees them. Claude writes every Sentence in full, so the app never adds or edits one by hand. This is a second exception to ADR 0001's "no private additions", after Private topics, and we made it because the sentences worth remembering are the ones a learner met or needed themselves.

## Considered Options

- **Sentences in the Library, added by Admins.** This keeps ADR 0001 whole, but a Normal user could not save the sentence they just met, which is the whole point.
- **Sentences as cards with a long German side.** Cards live in Library Decks and hold no notes on each word, so they fit neither the ownership nor the content.
