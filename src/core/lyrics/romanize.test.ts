import { describe, expect, it } from 'vitest'
import { romanize } from './romanize'

describe('romanize', () => {
  it('Hindi reads like casual Hinglish', () => {
    expect(romanize('तेरी मेरी')).toBe('teri meri')
    expect(romanize('दिल')).toBe('dil')
    expect(romanize('प्यार')).toBe('pyaar')
    expect(romanize('सपना')).toBe('sapna')
    expect(romanize('कहना')).toBe('kahna')
    expect(romanize('ज़िंदगी')).toBe('zindagi')
    expect(romanize('आँखें')).toBe('aankhen')
    expect(romanize('हम तुम')).toBe('ham tum')
  })
  it('Punjabi (Gurmukhi)', () => {
    expect(romanize('ਦਿਲ')).toBe('dil')
    expect(romanize('ਪਿਆਰ')).toBe('piaar')
  })
  it('Korean with liaison', () => {
    expect(romanize('사랑해')).toBe('saranghae')
    expect(romanize('있어')).toBe('isseo')
    expect(romanize('안녕')).toBe('annyeong')
  })
  it('Japanese kana, but not kanji', () => {
    expect(romanize('ありがとう')).toBe('arigatou')
    expect(romanize('がっこう')).toBe('gakkou')
    expect(romanize('きゃ')).toBe('kya')
    expect(romanize('しゃしん')).toBe('shashin')
    expect(romanize('愛してる')).toBeNull()
  })
  it('Cyrillic and Greek', () => {
    expect(romanize('Привет')).toBe('Privet')
    expect(romanize('αγάπη')).toBe('agapi')
  })
  it('leaves Latin alone', () => {
    expect(romanize('hello there')).toBeNull()
  })
})
