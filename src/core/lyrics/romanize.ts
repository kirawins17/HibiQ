/**
 * Romanisation: write a lyric in English letters so people who speak a language but cannot read
 * its script can sing along. Built in and offline:
 *  - Hindi (Devanagari) and Punjabi (Gurmukhi) in casual "Hinglish" spelling (dil, pyaar, zindagi),
 *    with Hindi schwa deletion so sapna is not "sapana"
 *  - Korean Hangul, Revised Romanization with liaison (있어 -> isseo)
 *  - Japanese kana, Hepburn (kanji needs a dictionary, so lines with kanji are left alone)
 *  - Cyrillic and Greek
 * Returns null when there is nothing to romanise (already Latin, or a script we cannot do well).
 */

/* ---------------- Indic (Devanagari, Gurmukhi) ---------------- */

interface Indic {
  cons: Record<string, string>
  vowels: Record<string, string>
  matras: Record<string, string>
  virama: string
  nukta?: string
  nasal: string[] // anusvara / bindi / tippi / chandrabindu
  addak?: string // gurmukhi gemination mark
  nuktaMap?: Record<string, string>
}

const DEVA: Indic = {
  cons: {
    क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n', ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
    त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh', ष: 'sh',
    स: 's', ह: 'h', क़: 'q', ख़: 'kh', ग़: 'gh', ज़: 'z', ड़: 'r', ढ़: 'rh', फ़: 'f', य़: 'y',
  },
  vowels: { अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऍ: 'e' },
  matras: { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॅ': 'e', 'ॉ': 'o' },
  virama: '्',
  nukta: '़',
  nasal: ['ं', 'ँ'],
  nuktaMap: { क: 'q', ख: 'kh', ग: 'gh', ज: 'z', ड: 'r', ढ: 'rh', फ: 'f', य: 'y' },
}

const GURU: Indic = {
  cons: {
    ਕ: 'k', ਖ: 'kh', ਗ: 'g', ਘ: 'gh', ਙ: 'n', ਚ: 'ch', ਛ: 'chh', ਜ: 'j', ਝ: 'jh', ਞ: 'n', ਟ: 't', ਠ: 'th', ਡ: 'd', ਢ: 'dh', ਣ: 'n',
    ਤ: 't', ਥ: 'th', ਦ: 'd', ਧ: 'dh', ਨ: 'n', ਪ: 'p', ਫ: 'ph', ਬ: 'b', ਭ: 'bh', ਮ: 'm', ਯ: 'y', ਰ: 'r', ਲ: 'l', ਵ: 'v', ੜ: 'r',
    ਸ: 's', ਹ: 'h', ਸ਼: 'sh', ਖ਼: 'kh', ਗ਼: 'gh', ਜ਼: 'z', ਫ਼: 'f', ਲ਼: 'l',
  },
  vowels: { ਅ: 'a', ਆ: 'aa', ਇ: 'i', ਈ: 'ee', ਉ: 'u', ਊ: 'oo', ਏ: 'e', ਐ: 'ai', ਓ: 'o', ਔ: 'au' },
  matras: { 'ਾ': 'aa', 'ਿ': 'i', 'ੀ': 'ee', 'ੁ': 'u', 'ੂ': 'oo', 'ੇ': 'e', 'ੈ': 'ai', 'ੋ': 'o', 'ੌ': 'au' },
  virama: '੍',
  nukta: '਼',
  nasal: ['ੰ', 'ਂ'],
  addak: 'ੱ',
  nuktaMap: { ਸ: 'sh', ਖ: 'kh', ਗ: 'g', ਜ: 'z', ਫ: 'f', ਲ: 'l' },
}

interface Syl {
  c: string // consonant letters ('' for an independent vowel)
  v: string // vowel ('' = none, null-ish handled via inherent)
  inherent: boolean // carries the inherent schwa
  nasal: boolean
  double?: boolean
}

function indicWord(word: string, S: Indic): string {
  const chars = Array.from(word.normalize('NFC'))
  const syl: Syl[] = []
  let out = ''
  for (let i = 0; i < chars.length; i++) {
    let ch = chars[i]
    if (S.nukta && chars[i + 1] === S.nukta) {
      if (S.nuktaMap?.[ch]) ch = `\u0000${S.nuktaMap[ch]}`
      i++
    }
    const cons = ch.startsWith('\u0000') ? ch.slice(1) : S.cons[ch]
    if (cons !== undefined) {
      syl.push({ c: cons, v: '', inherent: true, nasal: false })
      continue
    }
    const last = syl.at(-1)
    if (S.matras[ch] !== undefined && last) {
      last.v = S.matras[ch]
      last.inherent = false
      continue
    }
    if (ch === S.virama && last) {
      last.inherent = false
      continue
    }
    if (S.nasal.includes(ch) && last) {
      last.nasal = true
      continue
    }
    if (S.addak && ch === S.addak) {
      syl.push({ c: '', v: '', inherent: false, nasal: false, double: true })
      continue
    }
    if (S.vowels[ch] !== undefined) {
      syl.push({ c: '', v: S.vowels[ch], inherent: false, nasal: false })
      continue
    }
    if (ch === 'ः') {
      if (last) last.v += 'h'
      continue
    }
    if (ch === 'ॐ') {
      syl.push({ c: '', v: 'om', inherent: false, nasal: false })
      continue
    }
    // anything else (digits, Latin, punctuation) passes through as its own token
    syl.push({ c: ch, v: '', inherent: false, nasal: false })
  }
  // schwa deletion (Hindi rule of thumb): drop the final inherent a, and a medial one in V C [a] C V
  const hasVowel = (s?: Syl) => !!s && (s.inherent || s.v !== '')
  for (let k = syl.length - 1; k >= 0; k--) {
    const s = syl[k]
    if (!s.inherent || !s.c) continue
    if (k === syl.length - 1 && syl.length > 1) s.inherent = false
    else if (k > 0 && k < syl.length - 1 && hasVowel(syl[k - 1]) && syl[k - 1].c !== '' && !syl[k - 1].nasal && syl[k + 1].c && hasVowel(syl[k + 1])) s.inherent = false
  }
  syl.forEach((s, k) => {
    if (s.double) {
      // gurmukhi addak doubles the next consonant
      const n = syl[k + 1]
      if (n?.c) out += n.c[0]
      return
    }
    let v = s.inherent ? 'a' : s.v
    // casual spelling at the end of a word: tera not teraa, meri not meree
    if (k === syl.length - 1) v = v === 'aa' ? 'a' : v === 'ee' ? 'i' : v === 'oo' ? 'u' : v
    out += s.c + v
    if (s.nasal) {
      const next = syl[k + 1]?.c ?? ''
      out += /^[pbm]/.test(next) ? 'm' : 'n'
    }
  })
  return out
}

/* ---------------- Hangul ---------------- */

const KO_INI = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h']
const KO_MED = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i']
const KO_FIN = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't']
// a final consonant read as the next syllable's initial (liaison before ㅇ)
const KO_LIAISON = ['', 'g', 'kk', 'ks', 'n', 'nj', 'n', 'd', 'r', 'lg', 'lm', 'lb', 'ls', 'lt', 'lp', 'r', 'm', 'b', 'ps', 's', 'ss', 'ng', 'j', 'ch', 'k', 't', 'p', '']

function hangul(text: string): string {
  const cs = Array.from(text)
  let out = ''
  for (let i = 0; i < cs.length; i++) {
    const code = cs[i].codePointAt(0)! - 0xac00
    if (code < 0 || code > 11171) {
      out += cs[i]
      continue
    }
    const ini = Math.floor(code / 588), med = Math.floor((code % 588) / 28), fin = code % 28
    let lead = KO_INI[ini]
    // liaison: the previous syllable's final slid into this silent initial
    if (ini === 11 && out.endsWith('\u0001')) lead = ''
    out = out.replace(/\u0001([a-z]*)$/, '$1')
    const nextCode = (cs[i + 1]?.codePointAt(0) ?? 0) - 0xac00
    const nextSilent = nextCode >= 0 && nextCode <= 11171 && Math.floor(nextCode / 588) === 11
    if (fin && nextSilent && KO_LIAISON[fin] !== 'ng') out += lead + KO_MED[med] + '\u0001' + KO_LIAISON[fin]
    else out += lead + KO_MED[med] + KO_FIN[fin]
  }
  return out.replace(/\u0001/g, '')
}

/* ---------------- Kana ---------------- */

const KANA: Record<string, string> = {}
;(() => {
  const rows: [string, string[]][] = [
    ['あいうえお', ['a', 'i', 'u', 'e', 'o']], ['かきくけこ', ['ka', 'ki', 'ku', 'ke', 'ko']], ['さしすせそ', ['sa', 'shi', 'su', 'se', 'so']],
    ['たちつてと', ['ta', 'chi', 'tsu', 'te', 'to']], ['なにぬねの', ['na', 'ni', 'nu', 'ne', 'no']], ['はひふへほ', ['ha', 'hi', 'fu', 'he', 'ho']],
    ['まみむめも', ['ma', 'mi', 'mu', 'me', 'mo']], ['やゆよ', ['ya', 'yu', 'yo']], ['らりるれろ', ['ra', 'ri', 'ru', 're', 'ro']],
    ['わをん', ['wa', 'o', 'n']], ['がぎぐげご', ['ga', 'gi', 'gu', 'ge', 'go']], ['ざじずぜぞ', ['za', 'ji', 'zu', 'ze', 'zo']],
    ['だぢづでど', ['da', 'ji', 'zu', 'de', 'do']], ['ばびぶべぼ', ['ba', 'bi', 'bu', 'be', 'bo']], ['ぱぴぷぺぽ', ['pa', 'pi', 'pu', 'pe', 'po']],
    ['ぁぃぅぇぉ', ['a', 'i', 'u', 'e', 'o']], ['ゔ', ['vu']],
  ]
  for (const [ks, rs] of rows)
    Array.from(ks).forEach((k, i) => {
      KANA[k] = rs[i]
      KANA[String.fromCodePoint(k.codePointAt(0)! + 0x60)] = rs[i] // katakana twin
    })
})()
const SMALL_Y: Record<string, string> = { ゃ: 'a', ゅ: 'u', ょ: 'o', ャ: 'a', ュ: 'u', ョ: 'o' }

function kana(text: string): string {
  const cs = Array.from(text)
  let out = ''
  let double = false
  for (let i = 0; i < cs.length; i++) {
    const ch = cs[i]
    if (ch === 'っ' || ch === 'ッ') {
      double = true
      continue
    }
    if (ch === 'ー') {
      out += out.at(-1) ?? ''
      continue
    }
    let r = KANA[ch]
    if (r === undefined) {
      out += ch === '　' ? ' ' : ch === '、' ? ',' : ch === '。' ? '.' : ch
      continue
    }
    const y = SMALL_Y[cs[i + 1]]
    if (y) {
      // きゃ -> kya, しゃ -> sha, ちゃ -> cha, じゃ -> ja
      r = /^(shi|chi|ji)$/.test(r) ? r.slice(0, -1) + y : r.slice(0, -1) + 'y' + y
      i++
    }
    if (double) {
      out += r.startsWith('ch') ? 't' : r[0]
      double = false
    }
    out += r
  }
  return out
}

/* ---------------- Cyrillic, Greek ---------------- */

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
  р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  і: 'i', ї: 'yi', є: 'ye', ґ: 'g', ў: 'w',
}
const GRK: Record<string, string> = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r',
  σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o', ά: 'a', έ: 'e', ή: 'i', ί: 'i', ό: 'o', ύ: 'y', ώ: 'o', ϊ: 'i', ϋ: 'y',
}
function table(text: string, t: Record<string, string>) {
  return Array.from(text)
    .map((c) => {
      const lo = c.toLowerCase()
      const r = t[lo]
      if (r === undefined) return c
      return c !== lo && r ? r[0].toUpperCase() + r.slice(1) : r
    })
    .join('')
}

/* ---------------- entry ---------------- */

const RE = {
  deva: /[ऀ-ॿ]/,
  guru: /[਀-੿]/,
  hangul: /[가-힣]/,
  kana: /[぀-ヿ]/,
  kanji: /[一-鿿]/,
  cyr: /[Ѐ-ӿ]/,
  greek: /[Ͱ-Ͽ]/,
}

export function romanize(text: string): string | null {
  if (!text) return null
  let out: string
  if (RE.deva.test(text)) out = text.split(/(\s+)/).map((w) => (RE.deva.test(w) ? indicWord(w, DEVA) : w)).join('').replace(/।/g, '.').replace(/॥/g, '.')
  else if (RE.guru.test(text)) out = text.split(/(\s+)/).map((w) => (RE.guru.test(w) ? indicWord(w, GURU) : w)).join('')
  else if (RE.hangul.test(text)) out = hangul(text)
  else if (RE.kana.test(text) && !RE.kanji.test(text)) out = kana(text)
  else if (RE.cyr.test(text)) out = table(text, CYR)
  else if (RE.greek.test(text)) out = table(text, GRK)
  else return null
  out = out.replace(/\s+/g, ' ').trim()
  return out && out !== text ? out : null
}
