/**
 * Ce qu'une distribution ajoute à une conversation affichée (service
 * `cell-extensions`). L'application de base n'ajoute rien.
 */

import type * as React from 'react'
import type { ConnectionRequest } from '#desktop/session-extensions'
import type { useProvider } from '#desktop/provider-state'
import type { Tab as SettingsTab } from '#desktop/settings-dialog'
import type { Attachment } from '../../main/preload.js'
import type { EngineController, SendOptions } from '../state/useEngine.js'

export type Conversation = {
  engine: EngineController
  provider: ReturnType<typeof useProvider>
  /** Modèle en service. */
  model: string | null
  /** Vrai pour la conversation active quand plusieurs sont affichées. */
  focused: boolean
}

/** Vrai quand la distribution fait lire les images elle-même, quel que soit le modèle choisi. */
export const READS_IMAGES: boolean = false

/** Complète un message avant son envoi. `options` rejoint les arguments ajoutés à `window.engine.send`. */
export function outgoingMessage(_items: readonly Attachment[], _text: string, content: string | unknown[]): { content: string | unknown[]; options: SendOptions } {
  return { content, options: [] }
}

/** Entoure la conversation, par exemple pour fournir un contexte à son fil. */
export function ConversationScope({ children }: Conversation & { children: React.ReactNode }): React.ReactNode {
  return children
}

/** Avertissement affiché au-dessus de la saisie. */
export function ConversationNotice(_props: Conversation & { onOpenSettings: (tab: SettingsTab) => void }): React.ReactNode {
  return null
}

/** Remplace la saisie pendant qu'un outil ouvre une connexion (`EngineManager.setConnection`). */
export function ConnectionCard(_props: { request: ConnectionRequest; engine: EngineController }): React.ReactNode {
  return null
}

/** État du tour affiché pendant cette connexion. */
export function connectionLabel(request: ConnectionRequest): string {
  return request.kind === 'connecting' ? 'Connexion en cours…' : 'Connexion : votre réponse est requise'
}
