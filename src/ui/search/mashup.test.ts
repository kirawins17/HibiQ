// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { answerMashup, usePlayer } from './player'
import { useSettings } from '@/state/settings'

const song = (id: string) => ({ videoId: id, title: id, artist: 'A', thumb: '', qid: id }) as never
const ask = { for: 'a', key: 'a|a', mashup: song('m'), partner: song('p') }

describe('the mashup question follows the DJ mix switch', () => {
  beforeEach(() => {
    useSettings.setState({ djMix: true, autoTransitions: true })
    usePlayer.setState({ queue: [song('a')], index: 0, mashAsk: ask, lock: false } as never)
  })
  it('goes away when DJ mix is switched off', () => {
    useSettings.setState({ djMix: false })
    expect(usePlayer.getState().mashAsk).toBeNull()
  })
  it('goes away when mashups are switched off', () => {
    useSettings.setState({ autoTransitions: false })
    expect(usePlayer.getState().mashAsk).toBeNull()
  })
  it('adds nothing on Yes when the mix is off', () => {
    useSettings.setState({ djMix: false })
    usePlayer.setState({ mashAsk: ask } as never)
    answerMashup(true)
    expect(usePlayer.getState().queue).toHaveLength(1)
    expect(usePlayer.getState().mashAsk).toBeNull()
  })
})
