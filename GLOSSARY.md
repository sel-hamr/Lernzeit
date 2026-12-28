# Lernzeit

An app for learning German, French and English where a small group of people study from the same library of material, each with their own practice.

## People

**User**:
Anyone with an account. Every User is either an **Admin** or a **Normal user**.
_Avoid_: Account, member, owner

**Admin**:
A **User** who can read and change the **Library** and manage the other **Users**.

**Normal user**:
A **User** who can read the **Library** but not change it.
_Avoid_: Learner, student, reader

## Library

**Library**:
The study material that every **User** shares, such as **Topics**, **Decks**, cards, stories, **Questions**, grammar topics and docs. Only **Admins** change it.
_Avoid_: Content, collection

**Learning language**:
The language a **User** is studying at the moment. A **User** can study several but sees the material of one at a time, and switching keeps their **Progress** in every other one. Every **Deck**, story, **Question**, grammar topic and **Sentence** is in exactly one, for good; a **Topic** is in none.
_Avoid_: Language (on its own), target language, course

**Meaning language**:
The language that meanings, translations and explanations are written in. Each **Learning language** has exactly one, the same for every **User**: English for German and French, Modern Standard Arabic for English.
_Avoid_: Native language, own language, translation language

**Starter**:
The ready-made material of one **Learning language** that the **Library** begins with. Once there it is ordinary **Library** material: **Admins** can change or delete it, and it belongs to no **User**.
_Avoid_: Pack, seed, sample

**Deck**:
A named set of flashcards in the **Library**.
_Avoid_: Desk

**Kind**:
What sort of word a word card teaches: noun, verb, adjective or other. Together with the **Learning language** it decides what the card can hold, such as a gender or verb forms.
_Avoid_: Part of speech, word type, category

**Direction**:
One way a card is asked, such as picture→German or English→German. Its label names the card's two languages, so an English card has Arabic→English. A **Deck** in the **Library** says which directions its cards have, and a **User** ticks which of them to practise when starting a **Practice round**.

**Practice round**:
One pass through every card of a **Deck** in the ticked **Directions**, with no daily limit. Each rating sends the card back later in the round or takes it out, and the round ends when every card is out. The ratings are the **User's** **Progress**.
_Avoid_: Session, review session

**Slip**:
A typed answer that counts as right although its spelling is not exact, such as a missing accent. The **User** is told what differs. What counts as one depends on the **Learning language**.
_Avoid_: Typo, close answer, almost right

**Question**:
A practice question in the **Library** that a **User** answers.

## Progress

**Progress**:
Everything one **User** has done while studying. It belongs to that **User** alone, and only they change it. Each **User** starts with none.
_Avoid_: Stats, history, user data

**Practice day**:
A day on which a **User** practised flashcards, with each card they rated that day once, whatever the **Direction**. It is read from their **Progress**, keeps only the cards that still exist, and its cards can be practised again together.

**Study session**:
A stretch of time a **User** studied, as recorded by the timer. It counts as **Progress** whether the studying happened in the app or elsewhere, for example on paper.
_Avoid_: Timer run, pomodoro

**Goal**:
How many minutes a **User** wants to study each day. Each **User** sets their own.
_Avoid_: Target, quota

**Streak**:
How many days in a row a **User** reached a **Topic's** **Goal**. A day with no **Goal** neither breaks nor adds to it. It belongs to the **Topic**, not to a **Learning language**.

**Topic**:
A subject that **Study sessions**, **Goals** and **Tasks** count toward, such as "Deutsch". A **Topic** in the **Library** is made by an **Admin** and can hold **Decks** of any **Learning language**. Every **Topic** shows whichever language is being studied.
_Avoid_: Subject, category

**Private topic**:
A **Topic** that one **User** made for themselves. It is part of their **Progress**, only they see it, and it holds no **Decks**. Besides **Sentences**, it is the only thing a **Normal user** can create.

**Task**:
An item on a **User's** own task board. Every **User** has their own board.

**Sentence**:
A sentence in a **Learning language** that a **User** saved for themselves, with its meaning and notes on its words and grammar, to study until they remember it. Claude writes it in full from the sentence the **User** gives, including a note on every word; in the app the **User** studies and deletes it. Studying is reading, not a test: there is no rating, and only how often the **User** has seen it is kept. It is part of their **Progress**, only they see it, and it is not a card.
_Avoid_: Phrase, example, sentence card
