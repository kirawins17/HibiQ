import { factsOf } from './songFacts'

/** the listening is a tenth of a second of solid work: off the main thread, so the picture never stops */
self.onmessage = (e: MessageEvent<{ x: Float32Array; rate: number }>) => {
  self.postMessage(factsOf(e.data.x, e.data.rate))
}
