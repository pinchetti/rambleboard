/**
 * Styles kept on this computer only: every `*.style.json` in `app/styles.local/` (git-ignored),
 * offered next to the built-in ones. For a brand style that shouldn't go in the public repo.
 */
import { validTheme, type Theme } from './theme'

const files = import.meta.glob('../styles.local/*.style.json', { eager: true, import: 'default' })

export const LOCAL_STYLES: Theme[] = Object.keys(files)
  .sort()
  .map((k) => validTheme(files[k]))
  .filter((t): t is Theme => !!t)
