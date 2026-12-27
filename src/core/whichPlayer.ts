import type { Mode } from '@/state/playback'

/** What a press of the player tag found, read fresh. */
export interface PlayerLook {
  mode: Mode
  /** HibiQ's own source is sounding: its YouTube player, a file, the demo; in desktop mode, the one HibiQ left */
  own: boolean
  /** the app the Windows media controls follow, when it is playing */
  outside: { appId: string; name: string } | null
  /** how many outside apps play now */
  playing: number
  /** the speaker a cast is on */
  castTo: string | null
}

export type PlayerMove =
  | { do: 'follow' | 'next' | 'back'; say: string }
  | { do: 'stay'; say: string; nothing?: true }

const OWN: Partial<Record<Mode, string>> = { mix: 'YouTube', local: 'your file', demo: 'the demo' }

/** What the tag has room for beside its tick: the player's name. The whole sentence goes to screen readers and the tooltip. */
export const tagWords = (say: string) =>
  say.replace(/^Now following /, '').replace(/^Only (.+) is playing$/, '$1').replace(/^Nothing is playing$/, 'All quiet').replace(/^Playing on /, '').replace(/^Back to HibiQ's player$/, 'HibiQ')

/** Which player HibiQ should follow. It never starts, stops or changes an outside app. */
export function decidePlayer(l: PlayerLook): PlayerMove {
  if (l.castTo) return { do: 'stay', say: `Playing on ${l.castTo}` }
  const out = l.outside
  if (l.mode === 'desktop') {
    if (out && l.playing >= 2) return { do: 'next', say: `Only ${out.name} is playing` }
    if (out) return { do: 'stay', say: `Only ${out.name} is playing` }
    if (l.own) return { do: 'back', say: "Back to HibiQ's player" }
    return { do: 'stay', say: 'Nothing is playing', nothing: true }
  }
  if (out) return { do: 'follow', say: `Now following ${out.name}` }
  if (l.own) return { do: 'stay', say: `Only ${OWN[l.mode] ?? 'HibiQ'} is playing` }
  return { do: 'stay', say: 'Nothing is playing', nothing: true }
}
