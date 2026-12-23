/*
 * The offline Thorsten voice is gone (docs/android-voice.md). This deletes what it left on a phone:
 * its model in <documents>/voices, its clips in <cache>/voice-clips, and its settings. A User who
 * had it on gets the phone voice. Safe to run on every start.
 */
import { withoutThorsten } from '@lernzeit/core/voices'
import { Directory, Paths } from 'expo-file-system'
import type { LocalLibrary } from './store/library'

export function removeThorsten(library: LocalLibrary): void {
  for (const dir of [new Directory(Paths.document, 'voices'), new Directory(Paths.cache, 'voice-clips')]) {
    try {
      if (dir.exists) dir.delete()
    } catch {
      // Already gone, or the OS cleared the cache.
    }
  }
  const cleaned = withoutThorsten(library.get<{ value?: unknown }>('kv', 'deviceSettings')?.value)
  if (cleaned) library.write(() => library.put('kv', { key: 'deviceSettings', value: cleaned }))
}
