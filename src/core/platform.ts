/**
 * The one place in the page that knows which system HibiQ runs on. Everything else asks for what it needs: a word, a
 * key's name, a way to pick a folder. In a browser it goes by the browser's own answer.
 */
const said = typeof window === 'undefined' ? undefined : window.hibiq?.platform
export const MAC: boolean = said ? said === 'darwin' : typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** the Mac app itself, not a browser on a Mac */
export const MAC_APP: boolean = said === 'darwin'

/** the computer in a sentence: "Follow this Mac" */
export const COMPUTER = MAC ? 'Mac' : 'PC'
export const SYSTEM = MAC ? 'macOS' : 'Windows'
/** where the small HibiQ icon sits */
export const TRAY = MAC ? 'menu bar' : 'tray'
export const BLUETOOTH = MAC ? 'x-apple.systempreferences:com.apple.BluetoothSettings' : 'ms-settings:bluetooth'

/** "Ctrl Alt L" as this system writes it (system-wide ones stay on Control: Finder has Cmd Option L) */
export const keys = (s: string): string => (MAC ? s.replace(/\bCtrl Alt\b/g, 'Control Option').replace(/\bCtrl\b/g, 'Cmd').replace(/\bAlt\b/g, 'Option') : s)

/** glass can bend what is behind it: only Chromium takes an SVG filter in `backdrop-filter`. WebKit says it does and then draws none */
export const BENDS: boolean = typeof navigator !== 'undefined' && /Chrom(e|ium)\//.test(navigator.userAgent)
