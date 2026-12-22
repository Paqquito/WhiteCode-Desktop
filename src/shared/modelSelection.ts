import type { GatewayModel, OllamaModel, ProviderKind } from '#desktop/model-provider'
import type { InstalledModel } from '../main/models/index.js'
import type { EffortLevel } from '#desktop/session-protocol'

export const LEGACY_MODEL = /^(claude[-.]|(?:sonnet|opus|haiku)(?:\[.*\])?$|opusplan$)/i

/** Old Claude aliases are not model selections in this application. */
export function savedModel(value: unknown): string | null {
  return typeof value === 'string' && value.trim() && !LEGACY_MODEL.test(value.trim())
    ? value.trim()
    : null
}

/** Models of a server catalogue that the active provider offers. */
export function catalogModels(models: GatewayModel[], _kind: ProviderKind): GatewayModel[] {
  return models.filter(model => !LEGACY_MODEL.test(model.id))
}

/** Shared by the selector and the process that sends the request. */
export function selectedGatewayModel(models: GatewayModel[], selected: string | null): GatewayModel | null {
  return models.find(model => model.id === savedModel(selected))
    ?? models.find(model => model.isDefault)
    ?? models[0]
    ?? null
}

/** Réglage de la réflexion que le composeur propose pour un modèle. */
export type EffortControls = {
  /** Niveaux que le modèle accepte, en plus de son réglage par défaut. */
  levels: EffortLevel[]
  /** La réflexion se coupe avec `low`, et s'impose avec `high` s'il figure dans `levels`. */
  toggle?: boolean
  /** « Maximum » choisit le workflow adapté à la demande. */
  workflow?: boolean
}

/**
 * L'effort n'a de sens que là où il agit : sur un modèle que la passerelle
 * annonce capable de réflexion étendue, ou sur un modèle local
 * `llama-server`, où `low` coupe la réflexion au lancement du serveur (voir
 * `ReasoningMode`). Le pont Ollama n'en transmet aucun.
 */
export function effortControls(kind: ProviderKind, model?: GatewayModel | OllamaModel | InstalledModel): EffortControls {
  if (kind === 'llamacpp') return { levels: ['low'], toggle: true, workflow: true }
  const graded = kind === 'compatible' && model && 'supportsEffort' in model && model.supportsEffort
  return { levels: graded ? ['low', 'medium', 'high'] : [], workflow: true }
}
