/**
 * How tall the card's picture is on a screen `windowHeight` dp tall: the full size on a big phone,
 * smaller on a 360 x 640 one so the prompt still fits without scrolling, and smaller again when
 * the answer field and keyboard share the screen. `large` is the picture prompt ("What is this in
 * German?"), `small` the picture above a word.
 */
export function pictureHeights(windowHeight: number, typing: boolean): { large: number; small: number } {
  const fit = (share: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, windowHeight * share * (typing ? 0.7 : 1))))
  return { large: fit(0.27, 120, 220), small: fit(0.21, 96, 170) }
}
