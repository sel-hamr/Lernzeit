# Practice UX pass (2026-11-27)

What changed on the phone's Practice screen after the owner's test, and why.

## 1. Rating captions say when the card comes back

- The tiles no longer show an FSRS interval ("10m", "1d"). They say what the web says: when the card
  comes back in this round, counted in cards.
- Deck and picked-card rounds: Again "in 3 cards", Hard "in 8 cards", Good "in 15 cards", Easy "done".
  When fewer cards are left than the gap, the card goes last and the label gives the real count
  ("in 4 cards"), or "next" when it is the only card left.
- Due and practice rounds (no requeue): "later" when the rating keeps the card in learning and due
  within the learn-ahead window (it comes back this round), otherwise "done".
- The logic lives in core (`deckReturn`, `comesBackSoon`, `returnLabel` in `queue.ts`). The phone and
  the web both use it. The web's tiles now give the real count too. `grade()` uses `comesBackSoon` for
  the learning requeue, so the caption and what happens come from the same rule.
- Accessibility labels follow the captions: "Again, in 3 cards".
- Tests: core checks that a rated card comes back after exactly the promised number of cards (for
  several round sizes). A screen test rates Again and checks the card comes back as the third card after it.

## 2. No blank card between cards

Root cause: the card was keyed by `review.id + reviewed` and remounted after the fly-off. While it
flew, the ghost behind it grew to full size with no content. Then the JS thread saved the rating and
re-rendered, and the new card mounted at 75% opacity, its picture loading and fading in (Android
`Image` fades in over 300 ms). Also, `revealed` was reset in an effect, so the new card was drawn
turned over for a frame, showing its answer, before it flipped back. And when the same card came
straight back (the last card rated Again), the effect did not run at all, so the card stayed turned
over and `rating` stayed locked.

Fix:
- `CardStack` draws the next card under the top one with its real prompt, picture and colours,
  mounted with the key it keeps when it becomes the top card. When the top card flies off, the card
  underneath (already drawn, its picture already decoded) becomes the top card: no remount and no
  empty frame. The plain ghost behind it is only a tinted shape.
- The next card grows into place as the top card goes (`liftFor`: drag, fling, fade), then the stack
  settles back.
- Answer state resets during render, keyed on the card's turn in the round (`id:reviewed`), so a new
  card never shows its answer, and a card that comes straight back resets as well.
- `CardPicture` sets `fadeDuration={0}`: a local file shows at once.
- The next card's answer field is a static shape, so it never takes focus. The top card's field
  mounts (and autofocuses) when it becomes the top card.

## 3. Polish

- Top bar: "12 done · 8 left", as on the web, instead of "12 / 40", which grew when a card was
  requeued. Undo moved to the top bar beside More, so the hint row needs no room for it.
- Hint row: one short line. Before the flip it shows the deck name; after it, "Swipe → Good · ← Again · ↑ Easy".
  The old sentence was cut off on 360 dp phones.
- Haptics: the flip ticks, and Check gives success or warning by the verdict.
- Tapping a rating flies the card off faster (`TAP_FLY_SPEED`, under 200 ms instead of 260 ms), so
  tapping through a deck feels instant.
- Small phones: picture heights follow the screen (`pictureHeights`): 173 dp on a 640 dp phone
  instead of 220, and smaller again in typing mode with the keyboard up. The prompt fits without
  scrolling, which keeps the up-swipe for Easy available.
- End screen: the line is the web's ("12 reviews in 4 min · 83% correct"). The button says
  "Practise again" for deck and picked rounds and "Practise more" otherwise, as on the web.

Not changed: scheduling, saving, sync and the requeue gaps. Reduce motion is respected throughout:
the card cross-fades and the stack settles without animation.
