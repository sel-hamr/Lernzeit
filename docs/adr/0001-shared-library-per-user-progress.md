# One shared Library, Progress per User

Lernzeit moves from a single account to several **Users**, each either an **Admin** or a **Normal user**. We split the data into one shared **Library** that only Admins change (Topics, Decks, cards, images, stories, Questions, grammar topics, docs) and one **Progress** per User that only that User changes (ratings, answers, exercise scores, Study sessions, Goals, Tasks, doc and story reading state, settings and Private topics). A small group studies from the same material, Admins curate it, and everyone's practice stays their own. The server, not the app, enforces who may write what, because every device syncs an offline copy and could otherwise push Library edits from any role.

## Considered Options

- **A library per User, with Admins adding into a chosen User's library.** This is closer to today's code, where every record is already keyed by owner, but an Admin's fix or new Deck would have to be copied into every library, and a Normal user would not really be read-only.
- **Normal users with private additions (their own cards or docs).** We rejected this to keep the Library one thing. The only exception is Private topics, which live in Progress and hold no Decks.

## Consequences

- Personal fields that today sit on Library records move into Progress: a Question's own answer (`myAnswer`), a doc's status, pin and reading position, and a story's read count and when it was last opened.
- Topics are split. A Library Topic's name and colour are shared, and each User's Goal for it is Progress.
- Deleting a Library card also deletes every User's Progress on it. Editing a card keeps everyone's Progress.
- A Deck's directions and daily limits stay on the Deck, so they are set by Admins for everyone. Users tick which directions to practise when they start a Practice round.
- The existing owner becomes the first Admin. Their library becomes the shared Library and their reviews and history stay as their Progress. The starter material is in the Library from the start and belongs to no User.
- Admins cannot see other Users' Progress. Removing a User deletes their Progress.
