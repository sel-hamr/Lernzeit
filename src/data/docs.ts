import { db, newId, type LernzeitDB } from '@/db/db'
import type { Doc, DocFolder, DocReading, DocStatus, DocWithReading, StoredImage } from '@lernzeit/core/types'
import { docReadingWith, withDocReading, withDocReadings } from '@lernzeit/core/personal'
import { DOC_ROOT, docImageIds, folderSubtree, normalizeDoc, unusedImages } from '@lernzeit/core/docs'
import { foldText } from '@lernzeit/core/text'

export type DocInput = Pick<Doc, 'title' | 'body' | 'folderId' | 'tags'>

async function assertFolder(database: LernzeitDB, id: string) {
  if (id !== DOC_ROOT && !(await database.docFolders.get(id))) throw new Error('This folder does not exist any more')
}

/** Deletes the images nothing uses any more. Docs and cards can share one (see `unusedImages`). */
export async function removeUnusedDocImages(ids: Iterable<string>, database: LernzeitDB = db) {
  const candidates = [...ids]
  if (!candidates.length) return
  await database.transaction('rw', database.docs, database.cards, database.images, async () => {
    const [docs, cards] = await Promise.all([database.docs.toArray(), database.cards.toArray()])
    await database.images.bulkDelete(unusedImages(candidates, cards, docs))
  })
}

export async function saveDoc(input: DocInput, existingId?: string, database: LernzeitDB = db): Promise<Doc> {
  const { title, body, tags } = normalizeDoc(input)
  if (!body.trim()) throw new Error('A doc needs some text')
  await assertFolder(database, input.folderId)
  const previous = existingId ? await database.docs.get(existingId) : undefined
  const now = Date.now()
  const doc: Doc = {
    createdAt: now,
    ...previous,
    id: previous?.id ?? newId(),
    folderId: input.folderId,
    title,
    body,
    tags,
    updatedAt: now,
  }
  await database.docs.put(doc)
  if (previous) await removeUnusedDocImages(docImageIds(previous.body), database)
  return doc
}

/** Every doc with the signed-in User's reading state, last opened first. */
export async function readDocs(database: LernzeitDB = db): Promise<DocWithReading[]> {
  const [docs, readings] = await Promise.all([database.docs.toArray(), database.docReading.toArray()])
  return withDocReadings(docs, readings).sort((a, b) => (b.openedAt ?? b.updatedAt) - (a.openedAt ?? a.updatedAt))
}

/** The doc with the User's reading state, null when there is no such doc. */
export async function readDoc(id: string, database: LernzeitDB = db): Promise<DocWithReading | null> {
  const [doc, reading] = await Promise.all([database.docs.get(id), database.docReading.get(id)])
  return doc ? withDocReading(doc, reading) : null
}

/** Opening, the status, the pin and the reading position are the User's own (Progress), not edits of the doc. */
async function patchReading(id: string, patch: Partial<Omit<DocReading, 'id' | 'updatedAt'>>, database: LernzeitDB) {
  await database.transaction('rw', database.docReading, async () => {
    await database.docReading.put(docReadingWith(id, await database.docReading.get(id), patch, Date.now()))
  })
}

export async function markDocOpened(id: string, database: LernzeitDB = db) {
  await patchReading(id, { openedAt: Date.now() }, database)
}

export async function setDocStatus(id: string, status: DocStatus, database: LernzeitDB = db) {
  await patchReading(id, { status }, database)
}

export async function setDocPinned(id: string, pinned: boolean, database: LernzeitDB = db) {
  await patchReading(id, { pinned }, database)
}

export async function setDocPosition(id: string, position: number, database: LernzeitDB = db) {
  await patchReading(id, { position }, database)
}

export async function moveDoc(id: string, folderId: string, database: LernzeitDB = db) {
  await assertFolder(database, folderId)
  await database.docs.update(id, { folderId })
}

export async function deleteDoc(id: string, database: LernzeitDB = db) {
  const doc = await database.docs.get(id)
  if (!doc) return
  await database.transaction('rw', database.docs, database.docReading, async () => {
    await database.docs.delete(id)
    await database.docReading.delete(id)
  })
  await removeUnusedDocImages(docImageIds(doc.body), database)
}

export async function addDocImage(image: Omit<StoredImage, 'id'>, database: LernzeitDB = db): Promise<string> {
  const id = newId()
  await database.images.add({ id, ...image })
  return id
}

export async function createDocFolder(name: string, parentId: string = DOC_ROOT, database: LernzeitDB = db): Promise<DocFolder> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('A folder needs a name')
  await assertFolder(database, parentId)
  const now = Date.now()
  const folder: DocFolder = { id: newId(), name: trimmed, parentId, createdAt: now, updatedAt: now }
  await database.docFolders.add(folder)
  return folder
}

export async function renameDocFolder(id: string, name: string, database: LernzeitDB = db) {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('A folder needs a name')
  await database.docFolders.update(id, { name: trimmed, updatedAt: Date.now() })
}

/** A folder cannot move into itself or into one of its own subfolders. */
export async function moveDocFolder(id: string, parentId: string, database: LernzeitDB = db) {
  await assertFolder(database, parentId)
  if (folderSubtree(await database.docFolders.toArray(), id).has(parentId)) throw new Error('A folder cannot move into itself')
  await database.docFolders.update(id, { parentId, updatedAt: Date.now() })
}

/** How much deleting a folder removes, counting the folder itself. */
export async function countDocFolder(id: string, database: LernzeitDB = db): Promise<{ folders: number; docs: number }> {
  const ids = folderSubtree(await database.docFolders.toArray(), id)
  return { folders: ids.size, docs: await database.docs.where('folderId').anyOf([...ids]).count() }
}

/** Deletes a folder with everything inside it. */
export async function deleteDocFolder(id: string, database: LernzeitDB = db) {
  const ids = [...folderSubtree(await database.docFolders.toArray(), id)]
  const docs = await database.docs.where('folderId').anyOf(ids).toArray()
  await database.transaction('rw', [database.docFolders, database.docs, database.docReading], async () => {
    await database.docs.bulkDelete(docs.map((d) => d.id))
    await database.docReading.bulkDelete(docs.map((d) => d.id))
    await database.docFolders.bulkDelete(ids)
  })
  await removeUnusedDocImages(docs.flatMap((d) => docImageIds(d.body)), database)
}

/** The folder at a path like "Recipes/Italian", or undefined. Names ignore case. */
export async function findDocFolder(path: string, database: LernzeitDB = db): Promise<DocFolder | undefined> {
  const folders = await database.docFolders.toArray()
  let parentId = DOC_ROOT
  let found: DocFolder | undefined
  for (const name of splitPath(path)) {
    found = folders.find((f) => f.parentId === parentId && foldText(f.name) === foldText(name))
    if (!found) return undefined
    parentId = found.id
  }
  return found
}

/** The folder at a path like "Recipes/Italian", made if it is missing. An empty path is the top level. */
export async function ensureDocFolder(path: string, database: LernzeitDB = db): Promise<string> {
  let parentId = DOC_ROOT
  for (const name of splitPath(path)) {
    const folders = await database.docFolders.where('parentId').equals(parentId).toArray()
    const existing = folders.find((f) => foldText(f.name) === foldText(name))
    parentId = (existing ?? (await createDocFolder(name, parentId, database))).id
  }
  return parentId
}

function splitPath(path: string): string[] {
  return path.split('/').map((name) => name.trim()).filter(Boolean)
}
