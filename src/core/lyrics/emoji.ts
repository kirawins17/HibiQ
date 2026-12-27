/**
 * Lyric keyword to emoji, for the Messages style: one emoji per bubble at most, picked from the
 * first word in the line that clearly names something. Covers common lyric words, their plurals,
 * slang and spellings (luv, gonna-free forms are matched after stripping punctuation).
 */
const GROUPS: [string, string][] = [
  ['❤️', 'love loving loved lover lovers luv heart hearts darling sweetheart'],
  ['💔', 'heartbreak heartbroken broken breakup goodbye goodbyes'],
  ['🔥', 'fire burn burning burned flame flames lit hot heat blaze'],
  ['💸', 'money cash paid rich dollar dollars bands racks bills bank'],
  ['🌙', 'night nights moon midnight moonlight tonight'],
  ['⭐', 'star stars shooting starlight'],
  ['☀️', 'sun sunshine summer sunny daylight sunrise sunset'],
  ['🌧️', 'rain raining rainy storm storms thunder'],
  ['❄️', 'snow cold winter freezing frozen'],
  ['😢', 'cry crying cried tears tear sad sorrow'],
  ['💃', 'dance dancing dancer dancefloor'],
  ['🚗', 'car cars drive driving ride riding highway road roads'],
  ['🏎️', 'fast speed racing race lambo ferrari porsche'],
  ['📱', 'phone call calling called text texting texts facetime'],
  ['💎', 'diamond diamonds ice jewelry'],
  ['👑', 'crown king queen royal throne'],
  ['🌊', 'ocean sea waves wave water beach'],
  ['🌳', 'tree trees wood woods forest'],
  ['🌹', 'flower flowers rose roses petals'],
  ['🕊️', 'fly flying wings sky skies free freedom'],
  ['🥂', 'party drunk drinks drink champagne cheers toast'],
  ['👻', 'ghost ghosts haunt haunted'],
  ['💀', 'dead die dying death kill killing'],
  ['🎵', 'music song songs radio beat melody sing singing'],
  ['🎤', 'mic microphone rap rapper verse'],
  ['🌍', 'world earth globe planet'],
  ['⏳', 'time clock forever waiting wait hours minutes'],
  ['💋', 'kiss kissing kisses lips'],
  ['👀', 'eyes see seen watch watching look looking stare'],
  ['😈', 'devil demon demons sin sinner wicked'],
  ['😇', 'angel angels heaven halo'],
  ['🙏', 'pray praying prayer god lord blessed bless'],
  ['🌈', 'rainbow colors colour colours'],
  ['🌌', 'universe galaxy space stardust cosmic'],
  ['🎉', 'celebrate celebration birthday'],
  ['🏠', 'home house'],
  ['🛏️', 'bed sleep sleeping dream dreams dreaming'],
  ['☕', 'coffee morning'],
  ['🍷', 'wine'],
  ['🚬', 'smoke smoking'],
  ['✈️', 'plane airplane flight jet'],
  ['🏃', 'run running ran runaway'],
  ['🔒', 'lock locked key keys chains'],
  ['🧊', 'cool'],
  ['⚡', 'electric lightning shock energy'],
  ['💯', 'real hundred'],
  ['😂', 'laugh laughing joke funny'],
  ['😍', 'beautiful pretty gorgeous'],
  ['😎', 'shades swag'],
  ['🤝', 'friend friends homie homies'],
  ['🥀', 'lonely alone loneliness'],
  ['😡', 'angry mad hate'],
  ['🎮', 'game games play playing'],
  ['📸', 'photo photos picture pictures camera'],
  ['🗺️', 'map lost'],
  ['🌆', 'city cities town streets street downtown'],
  ['🏆', 'win winning winner champion trophy'],
  ['🎲', 'luck lucky gamble'],
  ['🌪️', 'tornado chaos crazy'],
  ['🍒', 'cherry cherries'],
  ['🍑', 'peach'],
  ['🍯', 'honey sugar sweet'],
  ['🐍', 'snake snakes'],
  ['🦋', 'butterfly butterflies'],
  ['🐺', 'wolf wolves'],
  ['🌺', 'paradise'],
  ['🎸', 'guitar rock'],
  ['🥶', 'chill'],
  ['🫶', 'hug hold holding'],
  ['💍', 'ring marry married wedding'],
  ['📝', 'letter letters write writing'],
  ['🕶️', 'blind'],
  ['🌅', 'tomorrow'],
  ['🧠', 'mind thinking think thoughts'],
]
const MAP = new Map<string, string>()
for (const [e, words] of GROUPS) for (const w of words.split(' ')) if (w) MAP.set(w, e)


/** the emoji for the first keyword in a line, or null */
export function lineEmoji(words: { text: string }[]): string | null {
  for (const w of words) {
    const b = w.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
    const e = MAP.get(b) ?? (b.endsWith('s') ? MAP.get(b.slice(0, -1)) : undefined) ?? (b.endsWith('in') ? MAP.get(b + 'g') : undefined)
    if (e) return e
  }
  return null
}
