import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canRecord, createRecorder } from './recorder'

class FakeTrack {
  live = true
  stop() {
    this.live = false
  }
}

const tracks: FakeTrack[] = []
const openUrls = new Set<string>()
let recorders: FakeMediaRecorder[] = []

/** Like the browser's: the data and the stop event come a moment after stop(). */
class FakeMediaRecorder {
  state = 'inactive'
  mimeType = 'audio/webm'
  ondataavailable?: (e: { data: Blob }) => void
  onstop?: () => void
  constructor() {
    recorders.push(this)
  }
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
    setTimeout(() => {
      this.ondataavailable?.({ data: new Blob(['voice']) })
      this.onstop?.()
    })
  }
}

const getUserMedia = vi.fn<() => Promise<MediaStream>>()
const newStream = () => {
  const track = new FakeTrack()
  tracks.push(track)
  return { getTracks: () => [track] } as unknown as MediaStream
}
const liveTracks = () => tracks.filter((t) => t.live).length

beforeEach(() => {
  tracks.length = 0
  recorders = []
  openUrls.clear()
  getUserMedia.mockReset().mockImplementation(async () => newStream())
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  let n = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    const url = `blob:${++n}`
    openUrls.add(url)
    return url
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => void openUrls.delete(url))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('createRecorder', () => {
  it('asks for the microphone only on start, and lets go of it when the take ends', async () => {
    const recorder = createRecorder()
    expect(getUserMedia).not.toHaveBeenCalled()
    expect(await recorder.start()).toBe('recording')
    expect(liveTracks()).toBe(1)
    const url = recorder.stop()
    expect(liveTracks()).toBe(0)
    expect(await url).toBe('blob:1')
  })

  it('frees every recording and the microphone on release', async () => {
    const recorder = createRecorder()
    await recorder.start()
    await recorder.stop()
    await recorder.start()
    await recorder.stop()
    await recorder.start()
    expect(openUrls.size).toBe(2)
    recorder.release()
    expect(openUrls.size).toBe(0)
    expect(liveTracks()).toBe(0)
  })

  it('keeps finished recordings when a take is cancelled', async () => {
    const recorder = createRecorder()
    await recorder.start()
    await recorder.stop()
    await recorder.start()
    recorder.cancel()
    expect(liveTracks()).toBe(0)
    expect([...openUrls]).toEqual(['blob:1'])
    expect(await recorder.stop()).toBeUndefined()
  })

  it('lets go of a microphone allowed after the page was left', async () => {
    let allow!: (stream: MediaStream) => void
    getUserMedia.mockReturnValue(new Promise((resolve) => (allow = resolve)))
    const recorder = createRecorder()
    const started = recorder.start()
    recorder.release()
    allow(newStream())
    expect(await started).toBe('stopped')
    expect(liveTracks()).toBe(0)
    expect(recorders).toHaveLength(0)
  })

  it('leaves no recording behind when it is released while a take ends', async () => {
    const recorder = createRecorder()
    await recorder.start()
    const url = recorder.stop()
    recorder.release()
    expect(await url).toBeUndefined()
    expect(openUrls.size).toBe(0)
  })

  it('says so when the microphone is refused', async () => {
    getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'))
    const recorder = createRecorder()
    expect(await recorder.start()).toBe('no-microphone')
    expect(await recorder.stop()).toBeUndefined()
  })

  it('lets go of the microphone when the browser cannot record it', async () => {
    vi.stubGlobal('MediaRecorder', class {
      constructor() {
        throw new DOMException('no', 'NotSupportedError')
      }
    })
    expect(await createRecorder().start()).toBe('no-microphone')
    expect(liveTracks()).toBe(0)
  })

  it('keeps what was said when the microphone is unplugged', async () => {
    const recorder = createRecorder()
    await recorder.start()
    recorders[0].stop()
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(await recorder.stop()).toBe('blob:1')
  })

  it('works without MediaRecorder', async () => {
    vi.stubGlobal('MediaRecorder', undefined)
    expect(canRecord()).toBe(false)
    expect(await createRecorder().start()).toBe('no-microphone')
    expect(getUserMedia).not.toHaveBeenCalled()
  })
})
