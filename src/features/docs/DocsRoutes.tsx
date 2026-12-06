import { Navigate, Route, Routes } from 'react-router'
import { useCanEditLibrary } from '@/app/libraryAccess'
import { DocPage } from './DocPage'
import { DocsPage } from './DocsPage'
import { NewDocPage } from './NewDocPage'

/** The docs pages. Writing a new doc is only for those who change the Library; for others its address leads back to the docs. */
export default function DocsRoutes() {
  const canEdit = useCanEditLibrary()
  return (
    <Routes>
      <Route index element={<DocsPage />} />
      <Route path="new" element={canEdit ? <NewDocPage /> : <Navigate to="/docs" replace />} />
      <Route path="folder/:folderId" element={<DocsPage />} />
      <Route path=":docId" element={<DocPage />} />
    </Routes>
  )
}
