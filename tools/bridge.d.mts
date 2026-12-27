export function sanitizeCommand(c: unknown): Record<string, unknown> | null
export function createBridge(opts?: { app?: string; idleStopMs?: number }): {
  supported: boolean
  subscribe(fn: (line: string) => void): () => void
  command(raw: unknown): boolean
  stop(): void
}
