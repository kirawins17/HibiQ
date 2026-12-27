import { describe, expect, it } from 'vitest'
import { effective, useSettings } from './settings'

describe('the Code camera', () => {
  it('is Regular until someone picks Zoom, whatever else they changed', () => {
    expect(effective('code', {}).codeZoom).toBe(false)
    expect(effective('code', { code: { size: 1.2 } }).codeZoom).toBe(false)
  })
  it('keeps what was picked', () => {
    const st = useSettings.getState()
    st.setStyle('code')
    for (const on of [true, false]) {
      st.update({ codeZoom: on })
      expect(effective('code', useSettings.getState().overrides).codeZoom).toBe(on)
    }
  })
})
