# Lernzeit

A German-learning app where a small group of people study from the same library of material, each with their own practice.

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

**Deck**:
A named set of flashcards in the **Library**.
_Avoid_: Desk

**Direction**:
One way a card is asked, such as picture→German or English→German. A **Deck** in the **Library** says which directions its cards have, and a **User** ticks which of them to practise when starting a **Practice round**.

**Practice round**:
One pass through every card of a **Deck** in the ticked **Directions**, with no daily limit. Each rating sends the card back later in the round or takes it out, and the round ends when every card is out. The ratings are the **User's** **Progress**.
_Avoid_: Session, review session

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

**Topic**:
A subject that **Study sessions**, **Goals** and **Tasks** count toward, such as "Deutsch". A **Topic** in the **Library** is made by an **Admin** and can hold **Decks**.
_Avoid_: Subject, category

**Private topic**:
A **Topic** that one **User** made for themselves. It is part of their **Progress**, only they see it, and it holds no **Decks**. Besides **Sentences**, it is the only thing a **Normal user** can create.

**Task**:
An item on a **User's** own task board. Every **User** has their own board.

**Sentence**:
A German sentence a **User** saved for themselves, with its meaning and notes on its words and grammar, to study until they remember it. Claude writes it in full from the sentence the **User** gives, including a note on every word; in the app the **User** studies and deletes it. Studying is reading, not a test: there is no rating, and only how often the **User** has seen it is kept. It is part of their **Progress**, only they see it, and it is not a card.
_Avoid_: Phrase, example, sentence card
