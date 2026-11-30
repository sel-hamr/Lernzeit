# Polish pass (2026-11-27)

What the earlier audits left, and what a strict review of each screen found.

| Where | Problem | Fix |
|---|---|---|
| Editors (card, story, doc, grammar topic) | Back, Android back or the swipe dropped unsaved changes without asking (pro-audit L10). | `useDiscardGuard`: "Discard your changes?" with Keep editing / Discard, a warning buzz. Save and Delete leave without asking. |
| Today, Cards, Stories | No way to sync on demand from the lists. | Pull to sync (`usePullToSync`): lime spinner, a tap when it catches, a toast when offline or failing. Not shown while signed out. |
| Cards | With no deck, the only way on was "make a deck on the web": a dead end on the phone. | "New deck" in the ⋯ menu and as the empty state's button. The new deck opens at once. |
| Cards | Empty states had no buttons where they mattered: an empty deck, no matches. | "Add a card" on an empty deck and on no cards; "Clear search and filter" on no matches. |
| Cards | The Practise pill stayed on for an empty deck and opened an empty round. | It follows the shown deck's count. |
| Quick add | Return in English did not move to German; after Add the cursor stayed in German. | Next moves on, Add buzzes and goes back to English for the next word. |
| Today | A deck with no cards was a dead tap. | It opens that deck in Cards (`/flashcards?deck=`), with a + where the play button is. |
| Today | Deck cards had a fixed 150 px height and clipped two-line names at large text. | `minHeight`. Same for the Cards deck picker. |
| Search | The top bar's Search on every tab found cards only. | Cards, stories and docs in sections, with a line around the hit; hidden features are left out. |
| Navigation bar | The system buttons followed the phone's theme, not the app's (pro-audit L8). | `expo-navigation-bar` follows the in-app theme, as the status bar does. |
| APK | 108 MB, four ABIs. | `arm64-v8a` and `x86_64` only. |
| Tokens | Ad-hoc 52, 24 and 20 px titles; `sizes.button` said 52 while buttons were 48. | `type.display`, `type.headline`, `type.pageTitle`; `sizes` matches the buttons; the last hard-coded colours use tokens. |

Still left: predictive back (needs a check on a device), the dependency duplicates from the root workspace.
