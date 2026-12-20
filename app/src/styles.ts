/**
 * The style library: the styles this browser knows. The built-in ones, plus the ones people
 * imported (kept for every deck). An imported style with a built-in's name takes its place.
 * One style is described in theme.ts; this is about the collection.
 */
import { BUILT_IN, DEFAULT_THEME, findTheme, validTheme, type Theme } from './theme'

export interface Shelf {
  /** The imported styles as last kept (anything: it is checked). */
  read(): unknown
  write(styles: Theme[]): void
}

/** Turns a written style guide (Markdown, text) into a style, through the model. */
export type GuideReader = (text: string) => Promise<unknown>

/** The style as the deck keeps it: the default look without a voice is no style at all. */
export const deckTheme = (t: Theme): Theme | undefined => (t.name === DEFAULT_THEME.name && !t.voice ? undefined : t)

/** A style file's name. */
export const styleFileName = (t: Theme): string => `${t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'style'}.style.json`

export class StyleLibrary {
  private imported: Theme[]

  constructor(
    private shelf: Shelf,
    private readGuide: GuideReader,
    /** Styles kept on this computer only (`styles.local/`), offered like built-in ones. */
    private local: Theme[] = [],
  ) {
    const raw = shelf.read()
    this.imported = Array.isArray(raw) ? raw.map(validTheme).filter((t): t is Theme => !!t) : []
  }

  /** Built-in styles first (unless an imported one replaced them), then the imported ones. */
  all(): Theme[] {
    const ready = [...BUILT_IN, ...this.local.filter((l) => !BUILT_IN.some((b) => b.name === l.name))]
    return [...ready.filter((b) => !this.imported.some((t) => t.name === b.name)), ...this.imported]
  }

  byName(name: string): Theme | undefined {
    return this.all().find((t) => t.name === name)
  }

  /** The style someone named out loud. */
  find(said: string): Theme | undefined {
    return findTheme(this.all(), said)
  }

  /**
   * A style from a file: a style file (.json) as it is, anything else read as a style guide by
   * the model. Kept in the library. Throws with a message for people when there's no usable style.
   */
  async import(fileName: string, text: string, note: (msg: string) => void = () => {}): Promise<Theme> {
    let t: Theme | null = null
    if (/\.json$/i.test(fileName)) {
      try {
        t = validTheme(JSON.parse(text))
      } catch {
        /* reported below */
      }
      if (!t) throw new Error(`${fileName} is not a Rambleboard style file`)
    } else {
      note(`reading ${fileName} for colours, fonts and voice…`)
      try {
        t = validTheme(await this.readGuide(text))
      } catch (err) {
        throw new Error(`could not read the style guide: ${(err as Error).message}`)
      }
      if (!t) throw new Error('the style guide gave no usable style')
    }
    this.keep(t)
    return t
  }

  /** The style with a new brand voice (empty: none). An imported style keeps it for next time. */
  withVoice(t: Theme, voice: string): Theme {
    const next = validTheme({ ...t, voice: voice.trim() }) ?? t
    if (this.imported.some((x) => x.name === t.name)) this.keep(next)
    return next
  }

  private keep(t: Theme): void {
    this.imported = [...this.imported.filter((x) => x.name !== t.name), t]
    this.shelf.write(this.imported)
  }
}
