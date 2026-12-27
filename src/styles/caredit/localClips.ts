import { useEffect, useMemo } from 'react'
import { createFolder } from '@/core/folder'
import type { Edit } from './pool'

/** An optional folder of your own clips: its videos join the Edits deck. Only landscape files at 1080p or better play. */
const VIDEO = /\.(mp4|m4v|webm|mov|mkv)$/i
const useFolder = createFolder('dir', 'glow-clips', VIDEO)

export function useLocalClips() {
  const f = useFolder()
  useEffect(() => void useFolder.getState().load(), [])
  const clips = useMemo<Edit[]>(() => f.files.map((file) => ({ id: `local:${file.name}`, creator: 'Your clips', event: 'Your clips', car: file.name.replace(VIDEO, '').replace(/[-_]+/g, ' '), aspect: 16 / 9, file })), [f.files])
  return { ...f, clips }
}
