import { join } from 'node:path'

export const officeVersion = '26.2.4'

export function officeDirectory(appRoot: string) {
  return join(appRoot, 'vendor', 'office-reader', officeVersion)
}

export function libreOfficeExecutable(appRoot: string) {
  if (process.platform === 'win32') return join(officeDirectory(appRoot), 'program', 'soffice.com')
  return process.env.LIBREOFFICE_PATH || (process.platform === 'darwin'
    ? '/Applications/LibreOffice.app/Contents/MacOS/soffice' : 'libreoffice')
}
