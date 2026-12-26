/*
 * Records the microphone in memory. A recording is an object URL of this page: it is never written
 * or sent anywhere, and it is gone when the page closes or the recorder is released.
 */

/** `stopped`: the take was cancelled while the browser still asked for the microphone. */
export type StartResult = 'recording' | 'no-microphone' | 'stopped'

export interface Recorder {
  /** Asks for the microphone and records. Anything it still recorded is dropped. */
  start: () => Promise<StartResult>
  /** Ends the recording and lets go of the microphone. Resolves to its object URL, or undefined when there is none. */
  stop: () => Promise<string | undefined>
  /** Drops the recording under way, or the request for the microphone, and lets go of it. Finished recordings stay. */
  cancel: () => void
  /** Cancels, and frees every recording made so far. The recorder can start again. */
  release: () => void
}

/** Whether this browser can record at all. It cannot say yet whether the User allows it. */
export function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
}

const letGo = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop())

export function createRecorder(): Recorder {
  let running: { media: MediaRecorder; stream: MediaStream; done: Promise<Blob | undefined> } | undefined
  const urls = new Set<string>()
  // Bumped by every start and cancel, so an answer that comes later than one of them is ignored.
  let turn = 0

  const cancel = () => {
    turn++
    if (!running) return
    const { media, stream } = running
    running = undefined
    if (media.state !== 'inactive') media.stop()
    letGo(stream)
  }

  return {
    async start() {
      cancel()
      const mine = turn
      if (!canRecord()) return 'no-microphone'
      let stream: MediaStream | undefined
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        if (mine !== turn) {
          letGo(stream)
          return 'stopped'
        }
        const media = new MediaRecorder(stream)
        const chunks: Blob[] = []
        const done = new Promise<Blob | undefined>((resolve) => {
          media.ondataavailable = (e) => {
            if (e.data.size) chunks.push(e.data)
          }
          // Also comes by itself, when the microphone is unplugged: what was said until then is kept.
          media.onstop = () => resolve(chunks.length ? new Blob(chunks, { type: media.mimeType || chunks[0].type }) : undefined)
        })
        media.start()
        running = { media, stream, done }
        return 'recording'
      } catch {
        // Refused, no microphone, or one the browser cannot record.
        if (stream) letGo(stream)
        return mine === turn ? 'no-microphone' : 'stopped'
      }
    },

    async stop() {
      if (!running) return undefined
      const { media, stream, done } = running
      const mine = turn
      running = undefined
      if (media.state !== 'inactive') media.stop()
      letGo(stream)
      const blob = await done
      if (!blob || mine !== turn) return undefined
      const url = URL.createObjectURL(blob)
      urls.add(url)
      return url
    },

    cancel,

    release() {
      cancel()
      for (const url of urls) URL.revokeObjectURL(url)
      urls.clear()
    },
  }
}
