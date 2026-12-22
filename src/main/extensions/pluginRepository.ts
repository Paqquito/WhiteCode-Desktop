/** Fetches inert Git snapshots. Validation is delegated to the shipped engine. */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, mkdtemp, realpath, rm, readFile, readdir, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, dirname, basename } from 'node:path'

const run = promisify(execFile)
const MAX_JSON = 2 * 1024 * 1024
export function repositoryAddress(input: string, local = true): string {
  if (typeof input !== 'string' || !input.trim() || input.length > 2048) throw new Error('Adresse du dépôt invalide.')
  const value = input.trim()
  if (local && isAbsolute(value)) return resolve(value)
  if (/^[\w.-]+\/[\w.-]+$/.test(value)) return `https://github.com/${value.replace(/\.git$/, '')}.git`
  if (/^git@[a-zA-Z0-9.-]+:[\w./-]+$/.test(value) && !value.includes('..')) return value
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) return url.toString()
  } catch { /* Report a single actionable error. */ }
  throw new Error('Utilisez un dépôt HTTPS sans identifiants, git@hôte:dépôt, owner/repo ou un dépôt Git local.')
}
/**
 * Lien copié depuis un navigateur : dépôt, et parfois branche et dossier.
 * `tree` les garde ensemble, car une branche peut contenir des « / ».
 */
export function repositoryLink(input: string): { repository: string; tree?: string } {
  let url: URL
  try { url = new URL(typeof input === 'string' ? input.trim() : '') } catch { return { repository: repositoryAddress(input) } }
  if (url.protocol !== 'https:') return { repository: repositoryAddress(input) }
  url.hash = ''
  for (const key of ['tab', 'ref_type', 'plain']) url.searchParams.delete(key)
  const path = url.pathname.replace(/\/+$/, '')
  // GitLab : /groupe/projet/-/tree/branche/dossier ; GitHub : /compte/depot/tree/branche/dossier.
  const page = /^(\/.+?)\/-\/(tree|blob)\/(.+)$/.exec(path) ?? /^(\/[^/]+\/[^/]+)\/(tree|blob)\/(.+)$/.exec(path)
  if (!page && (path.includes('/-/') || (url.hostname === 'github.com' && path.split('/').length !== 3))) {
    throw new Error('Ce lien n’ouvre pas un dépôt. Ouvrez le dépôt ou le dossier voulu, puis copiez son adresse.')
  }
  url.pathname = page ? page[1]! : path
  const repository = repositoryAddress(url.toString(), false)
  if (!page) return { repository }
  // Un fichier, souvent SKILL.md, désigne le dossier qui le contient.
  const tree = decodeURIComponent(page[3]!)
  return { repository, tree: page[2] === 'blob' ? tree.split('/').slice(0, -1).join('/') || tree : tree }
}
/** Sépare la branche du dossier en interrogeant le dépôt : la plus longue branche ou étiquette connue l'emporte. */
export async function linkedFolder(store: string, repository: string, tree: string): Promise<{ ref: string; path?: string }> {
  const segments = tree.split('/').filter(Boolean)
  let size = 1
  if (segments.length > 1) {
    await mkdir(store, { recursive: true })
    const listed = await gitRead(store, ['ls-remote', '--heads', '--tags', repository])
    const names = new Set(listed.split('\n').map(line => line.split('\t')[1]?.trim().replace(/^refs\/(?:heads|tags)\//, '')))
    for (let count = segments.length; count > 1; count--) if (names.has(segments.slice(0, count).join('/'))) { size = count; break }
  }
  return { ref: gitReference(segments.slice(0, size).join('/')), path: segments.slice(size).join('/') || undefined }
}
export function gitReference(value = 'HEAD'): string {
  if (typeof value !== 'string' || !/^[\w][\w./-]{0,199}$/.test(value) || value.includes('..')) throw new Error('Référence Git invalide : indiquez une branche, un tag ou un commit.')
  return value
}
export async function gitRead(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await run('git', ['-c', `core.hooksPath=${join(cwd, '.git', 'disabled-hooks')}`, '-C', cwd, ...args], {
    timeout: 120000, maxBuffer: 8 * 1024 * 1024, windowsHide: true,
    // Messages de Git en anglais : gitFailure les reconnaît quelle que soit la langue du poste.
    env: { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' },
  }).catch(error => { throw gitFailure(error) })
  return stdout.trim()
}
/** Dit quoi faire ; la réponse de Git suit, pour le diagnostic. */
export function gitFailure(error: unknown): Error {
  const failure = error as { code?: unknown; killed?: boolean; stderr?: string; message?: string }
  const detail = (failure.stderr || failure.message || String(error)).trim().slice(-600)
  const reason = failure.code === 'ENOENT' ? 'Git est introuvable sur ce poste. Installez Git, puis réessayez.'
    : /could not read (?:Username|Password)|Authentication failed|Access denied|Permission denied|returned error: 40[134]|repository .*not found|does not appear to be a git repository/i.test(detail)
      ? 'Ce dépôt est privé ou n’existe pas. Vérifiez l’adresse, ou demandez l’accès à son propriétaire.'
    : /UNTRUSTED_ROOT|CERT_|certificate|local issuer/i.test(detail)
      ? 'Ce poste ne reconnaît pas le certificat du serveur Git. Demandez au service informatique d’installer son autorité de certification.'
    : /couldn't find remote ref|not our ref|invalid refspec/i.test(detail) ? 'Branche, tag ou commit introuvable dans ce dépôt.'
    : failure.killed || /resolve host|Failed to connect|Could not connect|timed out|Connection (?:refused|reset|was reset)|proxy/i.test(detail)
      ? 'Serveur Git injoignable. Vérifiez le réseau ou le proxy, puis réessayez.'
    : 'Git n’a pas pu lire ce dépôt.'
  return new Error(`${reason}\n${detail}`, { cause: error })
}
export async function contained(root: string, path: string): Promise<string> {
  const base = await realpath(root), target = await realpath(path), rel = relative(base, target)
  if (!rel || rel === '..' || rel.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || isAbsolute(rel)) throw new Error('Chemin hors du stockage des extensions.')
  return target
}
export async function removeManaged(root: string, path: string) {
  try { await contained(root, path) }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error }
  await rm(path, { recursive: true, force: true })
}
export async function jsonFile(path: string): Promise<Record<string, any>> {
  if ((await stat(path)).size > MAX_JSON) throw new Error('Manifeste trop volumineux.')
  const value = JSON.parse(await readFile(path, 'utf8'))
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Manifeste JSON invalide.')
  return value
}
/**
 * Télécharge une révision sans rien exécuter. Les liens symboliques et les
 * sous-modules ne sont jamais créés sur le disque : `skipped` les nomme.
 */
export async function snapshot(store: string, repository: string, ref: string): Promise<{ path: string; commit: string; skipped: string[] }> {
  await mkdir(store, { recursive: true })
  const path = await mkdtemp(join(store, '.download-'))
  try {
    await gitRead(path, ['init', '--template='])
    await gitRead(path, ['remote', 'add', 'origin', repositoryAddress(repository)])
    await gitRead(path, ['fetch', '--depth=1', '--no-tags', 'origin', gitReference(ref)])
    const commit = await gitRead(path, ['rev-parse', 'FETCH_HEAD'])
    const tree = (await gitRead(path, ['ls-tree', '-r', '-l', '-z', 'FETCH_HEAD'])).split('\0').filter(Boolean)
    if (tree.length > 30000) throw new Error('Dépôt trop volumineux : limite de 30 000 fichiers.')
    let size = 0
    const skipped: string[] = []
    for (const entry of tree) {
      const separator = entry.indexOf('\t'), [mode, , , bytes] = entry.slice(0, separator).trim().split(/\s+/)
      if (mode === '120000' || mode === '160000') skipped.push(entry.slice(separator + 1))
      size += Number(bytes) || 0
    }
    if (size > 256 * 1024 * 1024) throw new Error('Dépôt trop volumineux : limite de 256 Mo décompressés.')
    // Sans core.symlinks, Git écrit un lien comme un petit fichier texte ; il est ensuite retiré.
    await gitRead(path, ['-c', 'core.symlinks=false', '-c', 'core.longpaths=true', 'checkout', '--detach', 'FETCH_HEAD'])
    for (const link of skipped) await rm(await contained(path, join(path, link)), { recursive: true, force: true })
    return { path, commit, skipped }
  } catch (error) { await removeManaged(store, path); throw error }
}
/** Checks an existing tree too (legacy installs can contain untracked symlinks). */
export async function inventory(root: string): Promise<{ skills: string[]; commands: number; agents: number }> {
  const skills: string[] = []; let files = 0, commands = 0, agents = 0
  const walk = async (directory: string, depth: number) => {
    if (depth > 20) throw new Error('Arborescence d’extension trop profonde.')
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.name === '.git') continue
      if (++files > 30000) throw new Error('Extension trop volumineuse.')
      if (entry.isSymbolicLink()) throw new Error('Lien symbolique dans l’extension : diagnostic requis.')
      const path = join(directory, entry.name), rel = relative(root, path).replace(/\\/g, '/')
      if (entry.isDirectory()) await walk(path, depth + 1)
      else if (entry.name === 'SKILL.md' || entry.name === 'definition.md') skills.push(rel)
      else if (entry.name.endsWith('.md') && rel.startsWith('commands/')) commands++
      else if (entry.name.endsWith('.md') && rel.startsWith('agents/')) agents++
    }
  }
  await walk(root, 0)
  return { skills, commands, agents }
}
export function engineValidator(roots: import('../backend/launch.js').RuntimeRoots, configRoot: string) {
  return async (path: string): Promise<string> => {
    try {
      if (basename(path) === 'marketplace.json') {
        const manifest = await jsonFile(path)
        if (!Array.isArray(manifest.plugins) || typeof manifest.name !== 'string') throw new Error('Catalogue invalide.')
        // Discovery validates each entry and confines its paths before invoking this validator.
        return 'Catalogue lu ; chaque extension est validée séparément par WhiteCode.'
      }
      const { backendCommand, backendEnvironment, distribution } = await import('../backend/launch.js')
      const { whiteCodeExtensions } = await import('../backend/extensions.js')
      const id = distribution(roots.appRoot), command = backendCommand(roots.engineRoot, id)
      const root = basename(path) === 'plugin.json' ? dirname(dirname(path)) : basename(path) === 'extension.json' ? dirname(path) : path
      const [extension] = await whiteCodeExtensions([root], configRoot)
      const { stdout } = await run(command.file, [...command.args, 'extension', 'validate', extension!], {
        cwd: roots.engineRoot, timeout: 30000, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
        env: { ...process.env, ...backendEnvironment(id, configRoot, 'http://127.0.0.1', 'unused-for-validation') },
      })
      return stdout.replace(/\x1b\[[0-9;]*m/g, '').slice(-12000)
    } catch (error) {
      const e = error as { stdout?: string; stderr?: string; message?: string }
      throw new Error(`Validation moteur refusée : ${(e.stdout || e.stderr || e.message || String(error)).replace(/\x1b\[[0-9;]*m/g, '').slice(-12000)}`)
    }
  }
}
