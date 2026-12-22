/**
 * Panneau Plan.
 *
 * Deux choses distinctes, souvent confondues :
 *
 *  - le **plan**, texte que le modèle soumet avant d'agir quand il travaille
 *    en mode Plan (`ExitPlanMode`) ;
 *  - les **tâches**, liste vivante que le modèle tient pendant l'exécution
 *    (`TodoWrite`), et qui dit où il en est.
 *
 * Les deux sont reconstitués depuis le fil, comme les modifications de
 * session : le fil est déjà la source de vérité, et un état parallèle
 * finirait par diverger.
 *
 * L'intérêt du panneau tient à la position : ces informations existent déjà
 * dans la conversation, mais elles y défilent et se perdent. Épinglées à
 * droite, elles restent lisibles pendant que le modèle travaille — c'est
 * exactement le moment où l'on veut savoir ce qu'il reste à faire.
 */

import * as React from 'react'
import type { ThreadEntry } from '#desktop/session-protocol'
import { reviewedPlan, type PlanExecutionMode } from '../../shared/reviewedPlan.js'
import { Markdown } from '../thread/Markdown.js'
import { Icon } from '../ui/Icon.js'
import { Panel, PanelEmpty } from '../ui/Panel.js'

type TodoStatus = 'pending' | 'in_progress' | 'completed'

type Todo = {
  content: string
  status: TodoStatus
  /** Formulation au présent, affichée pendant l'exécution. */
  activeForm?: string
}

/**
 * Dernier état des tâches et dernier plan soumis.
 *
 * `TodoWrite` réécrit la liste entière à chaque appel : seule la dernière
 * compte, les précédentes sont des états dépassés.
 */
function collectTodos(entries: ThreadEntry[]): Todo[] {
  let todos: Todo[] = []

  for (const entry of entries) {
    if (entry.kind !== 'tool') continue
    const input = entry.input as Record<string, unknown> | null
    if (!input || typeof input !== 'object') continue

    if (entry.name === 'update_todo_list' && Array.isArray(input.items)) {
      todos = input.items.filter(isTodo).map(item => ({ ...item, activeForm: (item as Todo & { progress_label?: string }).progress_label }))
    } else if (entry.name === 'TodoWrite' && Array.isArray(input.todos)) {
      todos = (input.todos as unknown[]).filter(isTodo)
    }
  }

  return todos
}

function isTodo(value: unknown): value is Todo {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    typeof record.content === 'string' &&
    (record.status === 'pending' ||
      record.status === 'in_progress' ||
      record.status === 'completed')
  )
}

export function PlanPanel({
  entries,
  sessionId,
  busy,
  onClose,
}: {
  entries: ThreadEntry[]
  sessionId?: string | null
  busy?: boolean
  onClose: () => void
}): React.ReactNode {
  const todos = React.useMemo(() => collectTodos(entries), [entries])
  const plan = React.useMemo(() => reviewedPlan(entries), [entries])
  const [mode, setMode] = React.useState<PlanExecutionMode>('default')
  const [sending, setSending] = React.useState(false)
  const [error, setError] = React.useState('')
  const submit = async () => {
    if (!sessionId || !plan?.executable || busy || sending) return
    setSending(true); setError('')
    try { await window.engine.executePlan(sessionId, plan.id, plan.text, mode) }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
    finally { setSending(false) }
  }

  const done = todos.filter(t => t.status === 'completed').length
  const empty = todos.length === 0 && !plan

  return (
    <Panel
      title="Plan"
      icon="list"
      onClose={onClose}
      padded={false}
      actions={
        todos.length > 0 ? (
          <span className="panel-badge">
            {done} / {todos.length}
          </span>
        ) : null
      }
    >
      {empty ? (
        <div className="panel-pad">
          <PanelEmpty icon="list">
            Le plan et la liste de tâches apparaîtront ici dès que le modèle en
            produit.
          </PanelEmpty>
        </div>
      ) : (
        <div className="plan">
          {todos.length > 0 && (
            <>
              <div className="plan-progress" aria-hidden="true">
                <span
                  className="plan-progress-fill"
                  style={{ width: `${(done / todos.length) * 100}%` }}
                />
              </div>
              <ol className="todos">
                {todos.map((todo, index) => (
                  <TodoRow key={index} todo={todo} />
                ))}
              </ol>
            </>
          )}

          {plan && (
            <section className="plan-text">
              <h3>{plan.approved ? 'Plan approuvé' : 'Plan proposé'}</h3>
              <Markdown text={plan.text} />
              {sessionId && plan.executable && !busy && <div className="plan-execute">
                <label>Mode d’exécution <select value={mode} onChange={event => setMode(event.target.value as PlanExecutionMode)}>
                  <option value="default">Manuel</option><option value="acceptEdits">Accepter les modifications</option>
                </select></label>
                <button type="button" disabled={sending} onClick={() => void submit()}>Approuver et exécuter ce plan</button>
              </div>}
              {error && <p role="alert">{error}</p>}
            </section>
          )}
        </div>
      )}
    </Panel>
  )
}

function TodoRow({ todo }: { todo: Todo }): React.ReactNode {
  // La tâche en cours s'annonce au présent : c'est la formulation que le
  // modèle a écrite pour ce moment précis, elle décrit mieux l'instant que
  // l'intitulé à l'infinitif.
  const label =
    todo.status === 'in_progress' && todo.activeForm
      ? todo.activeForm
      : todo.content

  return (
    <li className={`todo ${todo.status}`}>
      <span className="todo-mark" aria-hidden="true">
        {todo.status === 'completed' && <Icon name="check" size={11} />}
        {todo.status === 'in_progress' && <span className="todo-spinner" />}
      </span>
      <span className="todo-label">{label}</span>
    </li>
  )
}
