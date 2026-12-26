import { useEffect, useEffectEvent, useState, type RefObject } from 'react'

export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))
export const lerp = (from: number, to: number, t: number) => from + (to - from) * t

export function smoothstep(from: number, to: number, value: number) {
  const t = clamp((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/** Moves towards the target by the same share each second, whatever the frame rate. */
export const damp = (value: number, target: number, rate: number, dt: number) => lerp(value, target, 1 - Math.exp(-rate * dt))

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** How far a tall section with a sticky child is scrolled, from 0 to 1. */
export function scrolled(section: HTMLElement) {
  const { top, height } = section.getBoundingClientRect()
  return clamp(-top / Math.max(1, height - window.innerHeight))
}

/** Calls back on every animation frame while the element is on screen. `dt` is in seconds, 0 on the first frame. */
export function useFrame(ref: RefObject<HTMLElement | null>, onFrame: (dt: number, now: number) => void) {
  const frame = useEffectEvent(onFrame)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    let request = 0
    let last = 0
    const loop = (now: number) => {
      frame(last ? Math.min((now - last) / 1000, 0.1) : 0, now / 1000)
      last = now
      request = requestAnimationFrame(loop)
    }
    const observer = new IntersectionObserver((entries) => {
      cancelAnimationFrame(request)
      last = 0
      if (entries.at(-1)?.isIntersecting) request = requestAnimationFrame(loop)
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(request)
    }
  }, [ref])
}

/** Whether the element is on screen; with `once` it stays true after the first time. */
export function useInView(ref: RefObject<HTMLElement | null>, { once = false, rootMargin = '0px 0px -12% 0px' } = {}) {
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.at(-1)?.isIntersecting ?? false
        setInView(visible)
        if (visible && once) observer.disconnect()
      },
      { rootMargin },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, once, rootMargin])
  return inView
}

/** How many characters of a text to show, typed out while `running`. A new `text` starts again. */
export function useTyped(text: string, running: boolean) {
  const [typed, setTyped] = useState({ text, count: 0 })
  const count = typed.text === text ? typed.count : 0
  useEffect(() => {
    if (!running) return
    if (reducedMotion()) {
      const frame = requestAnimationFrame(() => setTyped({ text, count: text.length }))
      return () => cancelAnimationFrame(frame)
    }
    const timer = setInterval(() => {
      setTyped((now) => {
        const next = Math.min(text.length, (now.text === text ? now.count : 0) + 2)
        if (next === text.length) clearInterval(timer)
        return now.text === text && next === now.count ? now : { text, count: next }
      })
    }, 24)
    return () => clearInterval(timer)
  }, [text, running])
  return count
}

/** The share of the view's height the open laptop takes: 72%, but never more than 87% of the width. */
export function laptopShare(width: number, height: number) {
  return Math.min((0.87 * width) / height, Math.max(0.717, 630 / height))
}

/** 0 on a wide screen to 1 on a phone held upright, where the laptop is limited by the width. */
export const narrowness = (width: number, height: number) => clamp((0.717 - laptopShare(width, height)) / 0.315)
