/**
 * Ce qu'une distribution ajoute aux conversations (service
 * `session-extensions`). L'application de base n'ajoute rien.
 *
 * Le processus principal et le rendu lisent tous deux ce module : son
 * remplaçant n'importe donc ni `node:` ni `electron`.
 */

/** Données jointes à un message de l'utilisateur ; elles le suivent dans le fil et dans le transcript relu. */
export type UserMessageExtras = {}

/**
 * Connexion qu'un outil ouvre pendant un tour. `connecting` : elle
 * s'établit. Toute autre valeur de `kind` attend l'utilisateur.
 */
export type ConnectionRequest = { id: string; kind: string }

/** Commandes « / » de la distribution, proposées avant celles du moteur. */
export const EXTRA_COMMANDS: readonly string[] = []

/** Fichiers à joindre de nouveau quand l'utilisateur reprend un message envoyé. */
export function attachedPaths(_extras: UserMessageExtras): string[] {
  return []
}

/** Libellés des outils de la distribution, par nom technique. */
export const EXTRA_TOOL_LABELS: Readonly<Record<string, string>> = {}

/** Vrai quand un outil a rendu la main avant la fin : son issue reste inconnue jusqu'à sa relance. */
export function toolNeedsResume(_tool: { name: string; result?: string }): boolean {
  return false
}

/**
 * Relit un message enregistré que la distribution avait complété.
 *
 * `undefined` : message ordinaire. Sinon, le texte saisi est le dernier bloc
 * de texte, `extras` rend les données jointes et `answer` le texte que
 * l'application avait affiché avant la réponse du modèle.
 */
export function recordedMessage(_content: unknown): { extras?: UserMessageExtras; answer?: string } | undefined {
  return undefined
}
