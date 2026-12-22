import * as React from 'react'
import type { PermissionMode } from '#desktop/session-protocol'
import { FULL_ACCESS_NOTE } from '#desktop/composer-extensions'
import { PERMISSION_MODES } from '../state/useSettings.js'
import { Dialog } from '../ui/Dialog.js'
import { Icon } from '../ui/Icon.js'
import { Menu } from '../ui/Menu.js'

export function PermissionMenu({ mode, workspace, chat, onChange }: {
  mode: PermissionMode
  workspace: string
  chat?: boolean
  onChange: (mode: PermissionMode, confirmedFullAccess?: true) => void
}) {
  const [review, setReview] = React.useState(false)
  const root = React.useRef<HTMLDivElement>(null)
  const current = PERMISSION_MODES.find(option => option.id === mode)!
  const full = mode === 'bypassPermissions'
  function returnFocus() {
    requestAnimationFrame(() => root.current?.querySelector<HTMLButtonElement>('.menu-trigger')?.focus())
  }
  function close() {
    setReview(false)
    returnFocus()
  }
  return <div ref={root} className={'wc-permission-menu' + (full ? ' unrestricted' : '')}
    onKeyDown={event => { if (event.key === 'Escape' && !review) returnFocus() }}>
    <Menu title="Mode d’autorisation" label={full ? 'Accès complet' : current.label} value={mode}
      icon={full ? 'lightning' : undefined} options={PERMISSION_MODES}
      onChange={next => {
        if (next === 'bypassPermissions' && !full) { setReview(true); return }
        if (mode !== next) onChange(next)
        returnFocus()
      }} />
    {review && <Dialog size="sm" role="alertdialog" className="wc-access-review" onClose={close}
      title="Changer les permissions de cette conversation ?"
      footer={<>
        <button type="button" onClick={close}>Annuler</button>
        <button type="button" className="danger" onClick={() => { close(); onChange('bypassPermissions', true) }}>Activer l’accès complet</button>
      </>}>
      <div className="wc-access-context">
        <Icon name={chat ? 'chat' : 'folder'} size={16} />
        <span>{chat ? 'Conversation en mode Chat' : 'Dossier de départ'}</span>
        {!chat && <code>{workspace}</code>}
      </div>
      <dl className="wc-access-diff">
        <div><dt><span aria-hidden="true">−</span> Mode actuel</dt><dd>{current.label}</dd></div>
        <div><dt><span aria-hidden="true">+</span> Après activation</dt><dd>Accès complet</dd></div>
      </dl>
      <p>L’agent pourra lancer des commandes, modifier ou supprimer des fichiers accessibles à votre compte et transmettre des données aux services connectés sans vous demander à chaque étape.</p>
      {FULL_ACCESS_NOTE && <p className="wc-access-note">{FULL_ACCESS_NOTE}</p>}
      <p className="wc-access-note">Une consigne malveillante dans un fichier peut provoquer une perte ou une divulgation de données. Vous pouvez revenir au mode {current.label} depuis le chat.</p>
    </Dialog>}
  </div>
}
