/*
 * Saved OpenRouter clips over expo-file-system: `<cache>/speech-clips/<name>`, kept under 80 MB with
 * the oldest saved dropped first. A file keeps no time it was played, so unlike the web (clips.ts) a
 * clip played often can go too; the cloud's copy of Library audio brings it back at no cost. Separate
 * from openRouterVoices.ts so its tests never load the native module.
 */
import { Directory, File, Paths } from 'expo-file-system'
import type { ClipFiles } from './openRouterVoices'

const FOLDER = 'speech-clips'
const LIMIT = 80 * 1024 * 1024

const folder = () => new Directory(Paths.cache, FOLDER)

/** Drops the oldest clips until they take three quarters of the limit. */
function prune() {
  try {
    const files = folder()
      .list()
      .filter((f): f is File => f instanceof File)
    let total = files.reduce((n, f) => n + (f.size ?? 0), 0)
    if (total <= LIMIT) return
    files.sort((x, y) => (x.modificationTime ?? 0) - (y.modificationTime ?? 0))
    for (const f of files) {
      if (total <= LIMIT * 0.75) break
      total -= f.size ?? 0
      f.delete()
    }
  } catch {
    // Pruning is housekeeping; speaking goes on.
  }
}

export const expoClipFiles: ClipFiles = {
  find(name) {
    try {
      const file = new File(folder(), name)
      return file.exists ? file.uri : undefined
    } catch {
      return undefined
    }
  },
  async save(name, bytes) {
    folder().create({ intermediates: true, idempotent: true })
    const file = new File(folder(), name)
    await file.write(bytes)
    prune()
    return file.uri
  },
}
