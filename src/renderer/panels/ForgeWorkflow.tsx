import type * as React from 'react'
import type { GitWorkflowState, Remote } from '#desktop/repository-workflow'

export type ForgeWorkflowProps = {
  cwd: string
  state: GitWorkflowState
  /** Le dépôt choisi ; son `forgeProject` est renseigné. */
  remote: Remote
  locked: boolean
  onChange: () => Promise<void>
  onPending: (pending: boolean) => void
}

/**
 * Formulaire d'une forge ajoutée par une distribution (service
 * `repository-forge`). Il remplace celui des pull requests quand le dépôt
 * distant porte un `forgeProject`, ce qui n'arrive pas dans l'application de base.
 */
export function ForgeWorkflow(_props: ForgeWorkflowProps): React.ReactNode {
  return null
}
