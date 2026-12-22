import type { ThreadEntry } from '#desktop/session-protocol'

export type PlanExecutionMode = 'default' | 'acceptEdits'
const approval = 'J’approuve le plan suivant pour cette conversation. Exécute cette version.\n\n'
export const approvedPlanMessage = (text: string) => approval + text

/** Le dernier plan reste lisible. Seule une proposition du dernier tour réussi est exécutable. */
export function reviewedPlan(entries: ThreadEntry[]) {
  let plan: { id: string; text: string; executable: boolean; approved: boolean } | null = null
  let planning = false
  let structured = false
  let completed = false
  for (const entry of entries) {
    if (entry.kind === 'user') {
      if (plan) plan.executable = false
      structured = false
      planning = entry.planRequest === true
      completed = entry.outcome === 'done'
      if (entry.text.startsWith(approval)) {
        const text = entry.text.slice(approval.length)
        if (text.trim()) plan = { id: entry.id, text, approved: true, executable: false }
      }
      continue
    }
    let text: unknown
    if (entry.kind === 'assistant' && planning && !structured && !entry.streaming && completed) text = entry.text
    if (entry.kind === 'tool' && !entry.isError && entry.decision !== 'deny' && !entry.unresolved) {
      const input = entry.input as Record<string, unknown> | null
      if (entry.name === 'submit_plan') text = input?.plan_text
      if (entry.name === 'ExitPlanMode' || entry.name === 'EnterPlanMode') text = input?.plan
    }
    if (typeof text === 'string' && text.trim()) {
      structured = entry.kind === 'tool'
      plan = { id: entry.id, text, executable: completed && planning, approved: false }
    }
  }
  return plan
}
