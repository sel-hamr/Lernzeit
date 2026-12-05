/*
 * Docs and their folders over the local library, with the web's rules (src/data/docs.ts): a doc
 * needs some text, its title comes from the first heading when left blank, images nothing uses
 * any more go with it, and deleting a folder deletes everything inside it. Opening, pinning,
 * the status and the reading position are not edits of the doc: they are the User's own reading
 * state (Progress, `docReading`; see core's personal.ts), joined onto the doc for the screens.
 */
import { DOC_ROOT, docImageIds, folderSubtree, normalizeDoc, unusedImages } from '@lernzeit/core/docs'
import { docReadingWith, withDocReading, withDocReadings } from '@lernzeit/core/personal'
import type { Card, Doc, DocFolder, DocReading, DocStatus, DocWithReading } from '@lernzeit/core/types'
import { newId } from '../data/ids'
import type { LocalLibrary } from '../store/library'
import { useLiveQuery } from '../store/live'

export type DocInput = Pick<Doc, 'title' | 'body' | 'folderId' | 'tags'>

/** Every doc with the signed-in User's reading state. */
export const readDocs = (library: LocalLibrary): DocWithReading[] => withDocReadings(library.list<Doc>('docs'), library.list<DocReading>('docReading'))

/** The doc with the User's reading state, undefined when there is no such doc. */
export function readDoc(library: LocalLibrary, id: string): DocWithReading | undefined {
  const doc = library.get<Doc>('docs', id)
  return doc ? withDocReading(doc, library.get<DocReading>('docReading', id)) : undefined
}

export const useDocs = (): DocWithReading[] => useLiveQuery(['docs', 'docReading'], readDocs, [])
export const useDoc = (id: string): DocWithReading | undefined => useLiveQuery(['docs', 'docReading'], (l) => readDoc(l, id), [id])
export const useDocFolders = (): DocFolder[] => useLiveQuery(['docFolders'], (l) => l.list<DocFolder>('docFolders').sort((a, b) => a.name.localeCompare(b.name)), [])

function assertFolder(library: LocalLibrary, id: string) {
  if (id !== DOC_ROOT && !library.get('docFolders', id)) throw new Error('This folder does not exist any more')
}

function removeUnusedImages(library: LocalLibrary, ids: string[]) {
  if (!ids.length) return
  for (const id of unusedImages(ids, library.list<Card>('cards'), library.list<Doc>('docs'))) library.remove('images', id)
}

export function saveDoc(library: LocalLibrary, input: DocInput, existingId?: string): Doc {
  const { title, body, tags } = normalizeDoc(input)
  if (!body.trim()) throw new Error('A doc needs some text')
  return library.write(() => {
    assertFolder(library, input.folderId)
    const previous = existingId ? library.get<Doc>('docs', existingId) : undefined
    const now = Date.now()
    const doc: Doc = { createdAt: now, ...previous, id: previous?.id ?? newId(), folderId: input.folderId, title, body, tags, updatedAt: now }
    library.put('docs', doc)
    if (previous) removeUnusedImages(library, docImageIds(previous.body))
    return doc
  })
}

function patchDoc(library: LocalLibrary, id: string, patch: Partial<Doc>) {
  library.write(() => {
    const doc = library.get<Doc>('docs', id)
    if (doc) library.put('docs', { ...doc, ...patch })
  })
}

function patchReading(library: LocalLibrary, id: string, patch: Partial<Omit<DocReading, 'id' | 'updatedAt'>>) {
  library.write(() => {
    if (library.get('docs', id)) library.put('docReading', docReadingWith(id, library.get<DocReading>('docReading', id), patch, Date.now()))
  })
}

export const markDocOpened = (library: LocalLibrary, id: string, now = Date.now()) => patchReading(library, id, { openedAt: now })
export const setDocStatus = (library: LocalLibrary, id: string, status: DocStatus) => patchReading(library, id, { status })
export const setDocPinned = (library: LocalLibrary, id: string, pinned: boolean) => patchReading(library, id, { pinned })
export const setDocPosition = (library: LocalLibrary, id: string, position: number) => patchReading(library, id, { position: Math.max(0, Math.min(1, position)) })

export function moveDoc(library: LocalLibrary, id: string, folderId: string): void {
  library.write(() => {
    assertFolder(library, folderId)
    patchDoc(library, id, { folderId })
  })
}

export function deleteDoc(library: LocalLibrary, id: string): void {
  library.write(() => {
    const doc = library.get<Doc>('docs', id)
    if (!doc) return
    library.remove('docs', id)
    if (library.get('docReading', id)) library.remove('docReading', id)
    removeUnusedImages(library, docImageIds(doc.body))
  })
}

export function createDocFolder(library: LocalLibrary, name: string, parentId: string = DOC_ROOT): DocFolder {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('A folder needs a name')
  return library.write(() => {
    assertFolder(library, parentId)
    const now = Date.now()
    const folder: DocFolder = { id: newId(), name: trimmed, parentId, createdAt: now, updatedAt: now }
    library.put('docFolders', folder)
    return folder
  })
}

export function renameDocFolder(library: LocalLibrary, id: string, name: string): void {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('A folder needs a name')
  library.write(() => {
    const folder = library.get<DocFolder>('docFolders', id)
    if (folder) library.put('docFolders', { ...folder, name: trimmed, updatedAt: Date.now() })
  })
}

/** A folder cannot move into itself or into one of its own subfolders. */
export function moveDocFolder(library: LocalLibrary, id: string, parentId: string): void {
  library.write(() => {
    assertFolder(library, parentId)
    if (folderSubtree(library.list<DocFolder>('docFolders'), id).has(parentId)) throw new Error('A folder cannot move into itself')
    const folder = library.get<DocFolder>('docFolders', id)
    if (folder) library.put('docFolders', { ...folder, parentId, updatedAt: Date.now() })
  })
}

/** How much deleting a folder removes, counting the folder itself. */
export function countDocFolder(library: LocalLibrary, id: string): { folders: number; docs: number } {
  const ids = folderSubtree(library.list<DocFolder>('docFolders'), id)
  return { folders: ids.size, docs: library.list<Doc>('docs').filter((d) => ids.has(d.folderId)).length }
}

export function deleteDocFolder(library: LocalLibrary, id: string): void {
  library.write(() => {
    const ids = folderSubtree(library.list<DocFolder>('docFolders'), id)
    const docs = library.list<Doc>('docs').filter((d) => ids.has(d.folderId))
    for (const d of docs) {
      library.remove('docs', d.id)
      if (library.get('docReading', d.id)) library.remove('docReading', d.id)
    }
    for (const f of ids) library.remove('docFolders', f)
    removeUnusedImages(library, docs.flatMap((d) => docImageIds(d.body)))
  })
}
