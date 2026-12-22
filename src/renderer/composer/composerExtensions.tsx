/**
 * Ce qu'une distribution ajoute à la zone de saisie (service
 * `composer-extensions`). L'application de base n'ajoute rien.
 */

import type * as React from 'react'
import type { Attachment } from '../../main/preload.js'

/** Précision ajoutée à la demande d'accès complet, par exemple les validations qui restent obligatoires. */
export const FULL_ACCESS_NOTE: string = ''

/** Libellé d'une pièce jointe ; `undefined` garde celui de l'application. */
export function attachmentLabel(_item: Attachment): string | undefined {
  return undefined
}

/** Consigne des pièces jointes qui peuvent partir sans texte, et invite affichée dans la saisie vide. */
export function impliedPrompt(_items: readonly Attachment[]): { text: string; placeholder?: string } | undefined {
  return undefined
}

/**
 * Commandes placées avant le bouton d'envoi. Elles sont retirées quand on
 * change de conversation ou qu'une autorisation remplace la saisie.
 *
 * `insert` écrit à la place de la sélection. `onBusy` suspend l'envoi : à
 * rétablir avant d'être retiré. `onError` affiche une erreur au-dessus de la
 * saisie ; une chaîne vide l'efface.
 */
export function ComposerActions(_props: {
  insert: (text: string) => void
  onBusy: (busy: boolean) => void
  onError: (message: string) => void
}): React.ReactNode {
  return null
}
