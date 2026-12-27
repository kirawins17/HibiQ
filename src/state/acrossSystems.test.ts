import { describe, expect, it } from 'vitest'
import { lyricsFromLrc } from '@/core/lyrics/lrc'
import { lrcFileName, toLrc } from '@/core/lyrics/lrcWrite'
import { nameParts } from '@/core/session'
import { buildBackup, parseBackup } from './backup'
import { exportPreset, parsePreset, useSettings } from './settings'

// a file saved on Windows opens on a Mac and the other way round
const track = { title: 'Quibbory: Lantérnook?', artist: 'Nobbin/Tweezle', album: '', durationMs: 60_000 }
const words = '[ti:Quibbory]\n[ar:Nobbin]\n\n[00:01.00]<00:01.00>Lantérns <00:02.00>drift\n[00:05.00]over the yard\n'

describe('files between Windows and a Mac', () => {
  it('reads an .lrc the same with either line ending', () => {
    const one = lyricsFromLrc(words, 'local', 60_000)
    expect(one.lines.map((l) => l.text)).toEqual(['Lantérns drift', 'over the yard'])
    expect(lyricsFromLrc(words.replaceAll('\n', '\r\n'), 'local', 60_000)).toEqual(one)
  })
  it('reads back what the other one saved', () => {
    const one = lyricsFromLrc(words, 'local', 60_000)
    const again = lyricsFromLrc(toLrc(one, track).replaceAll('\n', '\r\n'), 'local', 60_000)
    expect(again.lines.filter((l) => l.text).map((l) => [l.text, l.start])).toEqual(one.lines.map((l) => [l.text, l.start]))
  })
  it('names a file so that both take it', () => {
    expect(lrcFileName(track)).toBe('Nobbin Tweezle - Quibbory Lantérnook.lrc')
  })
  it("reads a Mac's split accents as the same name", () => {
    const name = 'Nobbín - Lantérnook.mp3'
    expect(nameParts({ name: name.normalize('NFD') })).toEqual(nameParts({ name }))
  })
  it('takes a preset over, on its own and among the saved ones', () => {
    const one = exportPreset(), text = JSON.stringify(one, null, 2)
    expect(parsePreset(text.replaceAll('\n', '\r\n'))).toEqual(one)
    const file = JSON.stringify(buildBackup({ ...useSettings.getState(), saved: [{ name: 'Lantérn', preset: one }] }))
    expect(parseBackup(file).settings.saved).toEqual([{ name: 'Lantérn', preset: one }])
  })
  it('takes settings over whole: the file names no system, no path and no version of the app', () => {
    const text = JSON.stringify(buildBackup(undefined, { hotkeys: true, mini: { size: 'small', opacity: 0.8, snap: false } }), null, 2)
    expect(text).not.toMatch(/darwin|win32|macos|windows|[A-Z]:\\\\|\/Users\//i)
    expect(parseBackup(text.replaceAll('\n', '\r\n'))).toEqual(JSON.parse(text))
  })
})
