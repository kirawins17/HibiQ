import { usePlayback } from '@/state/playback'
import { useSettings } from '@/state/settings'
import { BackupError, backupFileName, buildBackup, importBackup } from '@/state/backup'
import { getShellPrefs, openJsonFile, saveTextFile, setShellPrefs } from './shellPrefs'
import { lrcFileName, toLrc } from './lyrics/lrcWrite'

/* File actions shared by the menu and the command palette. Each resolves to a short message for
   a toast, or '' when the user cancelled. */

export async function exportSettings(): Promise<string> {
  const text = JSON.stringify(buildBackup(useSettings.getState(), await getShellPrefs()), null, 2)
  const r = await saveTextFile(backupFileName(), text, 'json')
  return r.ok ? 'Settings exported' : r.canceled ? '' : (r.error ?? 'Could not export settings')
}

export async function importSettings(): Promise<string> {
  const r = await openJsonFile()
  if (!r.ok || r.text === undefined) return r.canceled ? '' : (r.error ?? 'Could not read that file')
  try {
    const { backup, summary } = importBackup(r.text)
    if (backup.shell) await setShellPrefs(backup.shell)
    return summary
  } catch (err) {
    return err instanceof BackupError ? err.message : 'Could not import that file'
  }
}

/** true when there are lyrics on screen to save */
export const canSaveLrc = () => {
  const { track, lyrics } = usePlayback.getState()
  return !!track && lyrics.status === 'ready'
}

/** The lyrics on screen as an .lrc, with this song's saved offset applied. */
export async function saveCurrentLrc(): Promise<string> {
  const { track, lyrics } = usePlayback.getState()
  if (!track || lyrics.status !== 'ready') return 'No lyrics to save yet'
  const offset = useSettings.getState().offsets[track.id] ?? 0
  const r = await saveTextFile(lrcFileName(track), toLrc(lyrics.lyrics, track, offset), 'lrc')
  return r.ok ? `Saved ${r.name ?? 'lyrics'}` : r.canceled ? '' : (r.error ?? 'Could not save')
}
