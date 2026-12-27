/**
 * Who of the group is walking in Vespera, and where. Positions travel through the room (src/core/room.ts):
 * members send theirs to the host, the host passes the newest of everyone on to the people who are in the
 * valley, about ten times a second. Nothing is sent by or to anyone who is not there.
 */
/** their own clock (ms), x, y, z, facing, flags (1 sits, 2 in the air, 4 on the ground) */
export type Walk = [number, number, number, number, number, number]
const GONE_MS = 5000
const MOST = [Number.MAX_SAFE_INTEGER, 1000, 1000, 1000, 1e6, 7]
const TURN = Math.PI * 2

/** only six sane numbers get through: they come from another person's computer */
export const cleanWalk = (p: unknown): Walk | null => {
  if (!Array.isArray(p) || p.length !== 6 || !p.every((n, i) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= MOST[i])) return null
  const [t, x, y, z, facing, flags] = p
  return [t, x, y, z, facing % TURN, flags] // the game counts on past a full turn
}

const all = new Map<string, { p: Walk; at: number }>()
let changed = false

export function setWalker(id: string, p: unknown, now = performance.now()) {
  const w = cleanWalk(p)
  if (w) all.set(id, { p: w, at: now })
  else if (!all.delete(id)) return
  changed = true
}
/** nobody heard of for a while: they lost the internet, or we did */
export const walkerList = (now = performance.now()): [string, Walk][] => [...all].filter(([, w]) => now - w.at <= GONE_MS).map(([id, w]) => [id, w.p])
/** host: the list to pass on, when it changed since the last time (people who went quiet are dropped) */
export function walkersToSend(now = performance.now()): [string, Walk][] | null {
  for (const [id, w] of all) if (now - w.at > GONE_MS) changed = all.delete(id)
  if (!changed) return null
  changed = false
  return walkerList(now)
}
/** member: the host's list replaces ours */
export function takeWalkers(list: unknown, now = performance.now()) {
  all.clear()
  if (Array.isArray(list)) for (const x of list.slice(0, 16)) if (Array.isArray(x) && typeof x[0] === 'string') setWalker(x[0], x[1], now)
}
export function clearWalkers() {
  all.clear()
  changed = false
}
