/** Draws what the laptop shows: a dusk landscape with Lernzeit's Today page open on it. */

export const SCREEN = { width: 2170, height: 1400 }

const FONT = "'Geist', system-ui, sans-serif"
const CLAY = '#c98672'

export function drawScreen(canvas: HTMLCanvasElement, accent: string) {
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height
  const c = canvas.getContext('2d')
  if (!c) return
  const { width: W, height: H } = SCREEN

  const box = (x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) => {
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fillStyle = fill
    c.fill()
  }
  const text = (value: string, x: number, y: number, size: number, color: string, weight = 400) => {
    c.font = `${weight} ${size}px ${FONT}`
    c.fillStyle = color
    c.fillText(value, x, y)
    return c.measureText(value).width
  }
  const dot = (x: number, y: number, r: number, color: string) => {
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fillStyle = color
    c.fill()
  }

  // Sky, lake and hills.
  const sky = c.createLinearGradient(0, 0, 0, H * 0.62)
  sky.addColorStop(0, '#0b1f19')
  sky.addColorStop(0.5, '#174a38')
  sky.addColorStop(1, '#8a9a80')
  c.fillStyle = sky
  c.fillRect(0, 0, W, H)
  const lake = c.createLinearGradient(0, H * 0.58, 0, H)
  lake.addColorStop(0, '#1d5a45')
  lake.addColorStop(1, '#0a2a20')
  c.fillStyle = lake
  c.fillRect(0, H * 0.6, W, H * 0.4)
  const hill = (color: string, shade: string, from: number, path: () => void) => {
    const fill = c.createLinearGradient(0, from, 0, from + 480)
    fill.addColorStop(0, color)
    fill.addColorStop(1, shade)
    c.beginPath()
    path()
    c.closePath()
    c.fillStyle = fill
    c.fill()
  }
  hill('#a8665a', '#6d413c', H * 0.54, () => {
    c.moveTo(0, H * 0.545)
    c.bezierCurveTo(W * 0.14, H * 0.53, W * 0.2, H * 0.72, W * 0.42, H * 0.79)
    c.bezierCurveTo(W * 0.3, H * 0.81, W * 0.12, H * 0.81, 0, H * 0.84)
  })
  hill(CLAY, '#8a5448', H * 0.46, () => {
    c.moveTo(W, H * 0.46)
    c.bezierCurveTo(W * 0.86, H * 0.5, W * 0.78, H * 0.68, W * 0.63, H * 0.77)
    c.bezierCurveTo(W * 0.56, H * 0.83, W * 0.6, H * 0.88, W * 0.74, H * 0.88)
    c.bezierCurveTo(W * 0.86, H * 0.9, W * 0.94, H * 0.91, W, H * 0.92)
  })
  hill('#7c4a44', '#4d2f2c', H * 0.84, () => {
    c.moveTo(0, H * 0.86)
    c.bezierCurveTo(W * 0.14, H * 0.83, W * 0.3, H * 0.87, W * 0.44, H)
    c.lineTo(0, H)
  })

  // The app window.
  const x = 370
  const y = 218
  const w = 1420
  const h = 880
  c.save()
  c.shadowColor = 'rgb(0 0 0 / 0.5)'
  c.shadowBlur = 90
  c.shadowOffsetY = 30
  box(x, y, w, h, 34, '#141a18')
  c.restore()
  const glass = c.createLinearGradient(x, y, x + w, y + h)
  glass.addColorStop(0, '#1b2421')
  glass.addColorStop(1, '#241f1d')
  box(x, y, w, h, 34, glass)
  c.save()
  c.beginPath()
  c.roundRect(x, y, w, h, 34)
  c.clip()
  c.fillStyle = 'rgb(0 0 0 / 0.22)'
  c.fillRect(x, y, 108, h)
  c.restore()

  // Side bar: the logo's two eyes, then four places.
  box(x + 34, y + 36, 40, 40, 13, accent)
  box(x + 46, y + 48, 6, 14, 3, '#10201a')
  box(x + 57, y + 48, 6, 14, 3, '#10201a')
  box(x + 26, y + 150, 56, 56, 16, 'rgb(255 255 255 / 0.09)')
  for (let i = 0; i < 4; i++) {
    c.strokeStyle = i === 0 ? accent : '#87918c'
    c.lineWidth = 4
    c.beginPath()
    c.roundRect(x + 42, y + 166 + i * 80, 24, 24, i % 2 ? 12 : 6)
    c.stroke()
  }
  dot(x + 54, y + h - 58, 22, CLAY)

  const left = x + 152
  const hello = text('Good evening, ', left, y + 92, 44, '#f4f7f5', 500)
  text('Lina', left + hello, y + 92, 44, accent, 500)
  box(left, y + 116, 5, 22, 2, accent)
  text('18 cards are due today', left + 18, y + 135, 21, '#a9b2ad')

  const rows = [
    ['Today', '10 min', 'Word review', 'Due', 'Eighteen cards come back today,', 'with five new words'],
    ['Today', '8 min', 'Un week-end à la mer', 'Reading', 'A short story at A2, with your', 'own words marked in the text'],
    ['Today', '15 min', 'The past tense', 'Next', 'One rule, six examples and a', 'round of practice'],
    ['Later', '5 min', 'Speaking questions', 'Waiting', 'Two questions to answer', 'out loud'],
  ]
  rows.forEach(([day, time, title, state, one, two], i) => {
    const top = y + 196 + i * 142
    if (i === 1) box(left - 18, top - 22, 870, 134, 20, 'rgb(255 255 255 / 0.07)')
    c.globalAlpha = i === 3 ? 0.35 : 1
    text(day, left + 8, top + 26, 20, '#e8eeea', 500)
    text(time, left + 8, top + 54, 19, '#8f9994')
    dot(left + 150, top + 20, i === 1 ? 9 : 6, i === 3 ? '#56605b' : accent)
    const wide = text(title, left + 200, top + 28, 25, '#f4f7f5', 500)
    text(state, left + 216 + wide, top + 27, 18, accent, 500)
    text(one, left + 200, top + 58, 20, '#a1aba5')
    text(two, left + 200, top + 84, 20, '#a1aba5')
    c.globalAlpha = 1
  })

  box(left - 18, y + h - 100, 870, 68, 34, 'rgb(255 255 255 / 0.07)')
  text('Search your cards, stories and grammar', left + 14, y + h - 58, 21, '#9aa49f')
  dot(left + 818, y + h - 66, 24, accent)
  c.strokeStyle = '#10201a'
  c.lineWidth = 4
  c.beginPath()
  c.moveTo(left + 818, y + h - 56)
  c.lineTo(left + 818, y + h - 76)
  c.moveTo(left + 809, y + h - 68)
  c.lineTo(left + 818, y + h - 77)
  c.lineTo(left + 827, y + h - 68)
  c.stroke()

  // Three small figures on the right.
  const side = x + w - 348
  const tile = (top: number, value: string, unit: string, one: string, two: string) => {
    box(side, top, 306, 202, 24, 'rgb(255 255 255 / 0.07)')
    const wide = text(value, side + 26, top + 62, 42, '#f4f7f5', 500)
    text(unit, side + 38 + wide, top + 60, 20, '#c3ccc7')
    text(one, side + 26, top + 94, 18, '#949e99')
    text(two, side + 26, top + 118, 18, '#949e99')
  }
  tile(y + 170, '45', 'minutes', 'of practice', 'studied today')
  for (let i = 0; i < 12; i++) {
    const tall = 12 + ((i * 7) % 5) * 5 + i * 1.4
    box(side + 26 + i * 21, y + 352 - tall, 13, tall, 4, i > 8 ? 'rgb(255 255 255 / 0.18)' : accent)
  }
  tile(y + 390, '12', 'days', 'in a row with', 'the goal reached')
  c.beginPath()
  ;[0, 6, 3, 14, 10, 24, 20, 34].forEach((up, i) => c.lineTo(side + 26 + i * 36, y + 574 - up))
  c.strokeStyle = accent
  c.lineWidth = 4
  c.lineJoin = 'round'
  c.stroke()
  tile(y + 610, '3', 'languages', 'in the same', 'library')
  ;[accent, '#6fb99a', '#8fa889', '#b09a80', '#c28d78', CLAY].forEach((color, i) => dot(side + 42 + i * 27, y + 774, 17, color))

  // Task bar.
  c.fillStyle = 'rgb(14 17 16 / 0.86)'
  c.fillRect(0, H - 76, W, 76)
  text('4°', 42, H - 42, 19, '#e8eeea', 500)
  text('Clear tonight', 42, H - 18, 17, '#a1aba5')
  text('18:42', W - 100, H - 42, 19, '#e8eeea', 500)
  text('24 Dec', W - 100, H - 18, 17, '#a1aba5')
  for (let i = 0; i < 6; i++) box(W / 2 - 205 + i * 70, H - 62, 46, 46, 13, i === 3 ? accent : 'rgb(255 255 255 / 0.11)')
  box(W / 2 + 17, H - 48, 6, 16, 3, '#10201a')
  box(W / 2 + 29, H - 48, 6, 16, 3, '#10201a')
}
