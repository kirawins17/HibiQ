import { create } from 'zustand'
import { defaultHamster, isBackdrop, isHamster, type Backdrop } from './avatars'
import { save } from '@/state/save'

/**
 * Who "you" are in comments and rooms. In order:
 *  1. the name you set in Listen (it also names you in a room)
 *  2. "you"
 * YouTube and the Windows media controls don't reveal an account name, so they can't supply one.
 */
const NAME_KEY = 'hibiq.room-name'
const AVATAR_KEY = 'hibiq.avatar' // { hamster, backdrop }: your profile, kept on this PC and shared with rooms

// the Spotify account login is gone (26 December): what it kept here opens an account, so it does not stay
for (const k of ['hibiq.tokens', 'hibiq.clientId', 'hibiq.spotify-name']) localStorage.removeItem(k)

const savedAvatar = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(AVATAR_KEY) ?? 'null') as { hamster?: unknown; backdrop?: unknown } | null
    return { hamster: isHamster(v?.hamster) ? v.hamster : '', backdrop: isBackdrop(v?.backdrop) ? v.backdrop : ('sunny' as Backdrop) }
  } catch {
    return { hamster: '', backdrop: 'sunny' as Backdrop }
  }
})()

export const useIdentity = create<{ chosen: string; hamster: string; backdrop: Backdrop }>(() => ({
  chosen: localStorage.getItem(NAME_KEY) ?? '',
  ...savedAvatar,
}))

/** your hamster (a name-based default until you pick one) */
export const myHamster = (s = useIdentity.getState()) => s.hamster || defaultHamster(myName(s))
export function setMyAvatar(p: { hamster?: string; backdrop?: Backdrop }) {
  const s = useIdentity.getState()
  const next = { hamster: p.hamster ?? s.hamster, backdrop: p.backdrop ?? s.backdrop }
  save(AVATAR_KEY, JSON.stringify(next))
  useIdentity.setState(next)
}

export function setMyName(name: string) {
  const n = name.slice(0, 24)
  save(NAME_KEY, n)
  useIdentity.setState({ chosen: n })
}

/** the display name, as typed */
export const myName = (s = useIdentity.getState()) => givenName(s) || 'you'
/** the name others see: empty when none was given, and the room says Host or Guest */
export const givenName = (s = useIdentity.getState()) => s.chosen.trim()
export const useMyName = () => useIdentity((s) => myName(s))

/** comment-style handle: lower case, dots for spaces */
export const handleOf = (name: string) => name.trim().toLowerCase().replace(/\s+/g, '.').replace(/[^\p{L}\p{M}\p{N}._]/gu, '').slice(0, 24) || 'you'
