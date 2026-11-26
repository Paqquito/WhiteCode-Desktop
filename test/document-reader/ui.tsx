import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { FilesPanel } from '../../src/renderer/panels/FilesPanel'
import { SessionStateProvider } from '../../src/renderer/state/useSessionState'

const root = new URLSearchParams(location.search).get('project')!
createRoot(document.getElementById('root')!).render(
  <SessionStateProvider><FilesPanel sessionId="reader" root={root} target={null} onClose={() => {}} /></SessionStateProvider>,
)
