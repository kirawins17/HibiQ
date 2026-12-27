/**
 * Who HibiQ's styles and pieces are owed to, as the menu's Credits shows it: one entry per style, then the rest.
 * Every name and link here comes from docs/credits.md (the full record, with licences and file lists).
 * The credits test checks that every style in the registry has an entry.
 */
import { CLIPS, clipUrl } from '@/core/djSounds'
import type { StyleId } from '@/state/settings'

interface Person { name: string; href?: string }
export interface Credit {
  /** the people or projects, shown as names (links where they give one) */
  who: Person[]
  /** one or two plain sentences: what of theirs is here, and on what terms */
  note: string
}

const HIBIQ: Credit = { who: [], note: 'Drawn by HibiQ in its own code. No outside art, footage or code.' }
const REACT_BITS: Person = { name: 'David Haz, React Bits', href: 'https://reactbits.dev' }
const AMBIENTCG: Person = { name: 'ambientCG', href: 'https://ambientcg.com' }

export const STYLE_CREDITS: Record<StyleId, Credit> = {
  reel: { who: [], note: 'The message effects are drawn on one canvas by HibiQ\'s own code.' },
  notify: HIBIQ,
  lock: HIBIQ,
  drive: {
    who: [
      { name: 'Erkam Şeker, Drive & Listen', href: 'https://driveandlisten.app' },
      { name: 'Foot to Pedal' }, { name: 'Bola Bala' }, { name: 'Mathieu Bernier' }, { name: 'Altair78' }, { name: 'Edvvc' }, { name: 'Tyler Riddle' }, { name: 'LowFps' },
    ],
    note: 'The cities, drive videos and radio are Drive & Listen\'s, used with its owner\'s permission. Night drives play in YouTube\'s own player, credited on screen to the creators who filmed them. Engine sounds are Wikimedia Commons recordings under CC BY and CC BY-SA.',
  },
  pass: { who: [{ name: 'JetBrains Mono, by JetBrains' }], note: 'Drawn by HibiQ in code. Type under the SIL Open Font License.' },
  ladder: {
    who: [{ name: 'Vybora', href: 'https://www.instagram.com/vybora.lyrics/' }],
    note: 'The look follows Vybora\'s kinetic lyric edits. Inspiration only: none of their footage or frames are used.',
  },
  karaoke: HIBIQ,
  editorial: HIBIQ,
  kinetic: {
    who: [{ name: 'OpenMoji', href: 'https://openmoji.org' }],
    note: 'The stickers are 487 OpenMoji emoji (CC BY-SA 4.0), recoloured to five print tones.',
  },
  neon: HIBIQ,
  aurora: {
    who: [{ name: 'Bill Bjornstad, National Park Service' }, REACT_BITS],
    note: 'The sky is "Night Sky" over Grand Teton National Park, public domain. The cursor ribbon is adapted from React Bits.',
  },
  constellation: {
    who: [{ name: 'needlemac', href: 'https://www.instagram.com/reel/Dgv7RoERUvP/' }, { name: 'needledesktop', href: 'https://www.instagram.com/reel/DhENgRDz-HT/' }, { name: 'vybora.lyrics', href: 'https://www.instagram.com/reel/Dg45G4-ozwk/' }],
    note: 'The cover under clear water and the web of stars take after three reels these creators posted. Inspiration only: none of their footage or code is used. The sky, the stars and the water are drawn by HibiQ.',
  },
  branches: { who: [AMBIENTCG], note: 'The bark is Bark007 from ambientCG, CC0.' },
  typegarden: {
    who: [{ name: 'Akshat Agarwal, Type Garden', href: 'https://x.com/art_akshat' }, { name: 'FewTone UI', href: 'https://ui.fewtone.com' }],
    note: 'Made after Akshat Agarwal\'s Type Garden; the drawing and code are our own. The colour change follows FewTone\'s ink theme toggle (MIT).',
  },
  code: HIBIQ,
  ascii: HIBIQ,
  paint: {
    who: [{ name: 'Tyler Hobbs', href: 'https://www.tylerxhobbs.com' }, { name: 'Curtis, Anderson, Seims, Fleischer and Salesin' }],
    note: 'The watercolour follows Tyler Hobbs\' essay on simulated watercolour and the 1997 paper "Computer-Generated Watercolor". Ideas only.',
  },
  particles: HIBIQ,
  depth: { who: [{ name: 'Bricolage Grotesque, by Atelier Triay' }], note: 'Drawn by HibiQ in code. Type under the SIL Open Font License.' },
  vinyl: {
    who: [{ name: 'Rico Cilliers, Charlotte Baglioni, Dimitrios Savva and Jenelle, walnut veneer' }, REACT_BITS],
    note: 'The walnut veneer is CC0 and the can photo is public domain (Diet Coke is The Coca-Cola Company\'s trademark, shown as a prop). The room\'s models are our own. The cursor ribbon is adapted from React Bits.',
  },
  koi: { who: [AMBIENTCG], note: 'The water and fish are drawn in code. The stones are Rock030 from ambientCG, CC0.' },
  caredit: {
    who: [{ name: '87 YouTube channels' }, { name: 'Wikimedia Commons photographers' }, { name: 'Grant Custer, Sift', href: 'https://github.com/constraint-systems/sift' }],
    note: 'Edits play creators\' videos in YouTube\'s own player and tag each one with its creator. Stills are free-licence photos, credited on screen. The depth split follows Sift (MIT).',
  },
  stretch: {
    who: [{ name: 'A lyric edit on Instagram', href: 'https://www.instagram.com/reel/DhA62XTSZxD/' }],
    note: 'The look follows a music-video lyric edit the owner shared. Inspiration only: none of its frames are used.',
  },
  scrawl: {
    who: [{ name: 'Covered By Your Grace, by Kimberly Geswein' }, { name: 'Bill Bjornstad, National Park Service' }, { name: 'Wikimedia Commons photographers' }],
    note: 'The handwriting type is under the SIL Open Font License. The photos are the public domain "Night Sky" over Grand Teton National Park and the free-licence Car edit stills.',
  },
  ipod: {
    who: [{ name: 'Poly Haven', href: 'https://polyhaven.com' }, { name: 'Rob Tuytel and Rico Cilliers, Fern 02' }, AMBIENTCG, { name: 'three.js', href: 'https://threejs.org' }],
    note: 'The player is an original design. Vespera, the world inside it, is the HibiQ owner\'s own game, made with three.js (MIT). It uses CC0 models and textures from Poly Haven and ambientCG: trees, ferns, rocks, bark, roof tiles, lanterns and the things around the camp.',
  },
  'classic-reel': HIBIQ,
  'classic-kinetic': HIBIQ,
  'classic-depth': { who: [{ name: 'Bricolage Grotesque, by Atelier Triay' }], note: 'Drawn by HibiQ in code. Type under the SIL Open Font License.' },
  punch: HIBIQ,
}

export interface Group { id: string; title: string; credit: Credit }

const clean = (t: string) => t.replace(/[\u2013\u2014]/g, ',')
const videos = [...new Map(CLIPS.map((c) => [c.video, { name: clean(c.by), href: clipUrl(c) }])).values()]

/** everything that is not one style */
export const OTHER_CREDITS: Group[] = [
  {
    id: 'wanna', title: 'Do I Wanna Know? moment',
    credit: { who: [{ name: 'hamza.isht', href: 'https://www.instagram.com/reel/DgnhiRGhkFk/' }, { name: 'HibiQ (the other pictures)' }], note: 'The red and black pictures in the choruses follow hamza.isht\'s edit, used with their permission. The ones round them are drawn by HibiQ in the same style. The words are the song\'s own synced lyrics.' },
  },
  {
    id: 'dooron', title: 'Dooron Dooron moment',
    credit: { who: [{ name: 'HibiQ (film)' }, { name: 'Naveen G and other Pexels creators (footage)', href: 'https://www.pexels.com/license/' }], note: 'The people are from free Pexels clips. HibiQ turned one person\'s outline into light and graded the rest in night blue. The look is inspired by a lyric video by aansh.ai and a collage reel by shefilmatic; nothing of theirs is in HibiQ. The song is by Paresh Pahuja, and nothing of its recording or video is in HibiQ. The words are the song\'s own synced lyrics.' },
  },
  {
    id: 'kulosa', title: 'Ku Lo Sa moment',
    credit: { who: [{ name: 'ARXEZ (night edit)' }, { name: 'Tite Kubo, Bleach (the character)' }, { name: 'the HibiQ owner (lyric edit)' }, { name: 'Playfair Display Italic (SIL Open Font License)' }], note: 'The night edit at 1:30 is ARXEZ\'s, recut around its own cuts and shown with its mark. The lyric look and the choice of stills follow the HibiQ owner\'s own edit. The character in the stills is Ryuken Ishida from Bleach; he and the pictures of him belong to their rights holders, and HibiQ is not connected with them. The words are the song\'s own synced lyrics.' },
  },
  {
    id: 'look-pictures', title: 'Look pictures',
    credit: { who: [{ name: 'Rick Astley, "Never Gonna Give You Up"' }], note: 'The pictures in Look show each style with this song: its name, its title as the sung line, and the cover of the album Whenever You Need Somebody. The song and the cover belong to their rights holders. Every other line in them is HibiQ\'s own.' },
  },
  {
    id: 'fonts', title: 'Type',
    credit: {
      who: [{ name: 'Instrument Sans and Serif' }, { name: 'Inter' }, { name: 'Bricolage Grotesque' }, { name: 'Fraunces' }, { name: 'Playfair Display' }, { name: 'Archivo' }, { name: 'Unbounded' }, { name: 'Geist' }, { name: 'JetBrains Mono' }, { name: 'Covered By Your Grace' }, { name: 'Permanent Marker' }, { name: 'Chillax, Indian Type Foundry' }, { name: 'Michroma' }, { name: 'Pirata One, by Rodrigo Fuenzalida and Nicolas Massi, in Vespera' }, { name: 'Jersey 10 and DM Mono, in F-67 Sim' }, { name: 'Sail, by LatinoType, in Vespera' }],
      note: 'All under the SIL Open Font License, except Permanent Marker (Apache 2.0) and Chillax (its foundry\'s free licence).',
    },
  },
  {
    id: 'djmiz-sounds', title: 'DJMIZ sounds',
    credit: { who: videos, note: 'The scratches, rewinds, risers and hits are short crops from these uploaders\' YouTube videos. They have not been asked yet: a sound goes as soon as its owner wants it gone.' },
  },
  {
    id: 'nature', title: 'Vespera sounds',
    credit: {
      who: [{ name: 'DRIESSENS, birds by the Gardon', href: 'https://www.youtube.com/watch?v=Scr49nCzjVo' }, { name: 'Víťa Malina, wind', href: 'https://www.youtube.com/watch?v=YTiHfr6xJQQ' }, { name: 'Justin, stream', href: 'https://www.youtube.com/watch?v=s6nyFArmues' }, { name: 'Virtual Ambiance, waterfall in Kuldīga', href: 'https://www.youtube.com/watch?v=_iEfr0Zxw_M' }, { name: 'Audio Wind, crickets', href: 'https://www.youtube.com/watch?v=Am7YlqM6WCc' }, { name: 'Marnix Roels, tawny owl', href: 'https://www.youtube.com/watch?v=pYb1b3GKAm0' }, { name: 'Victor Sound Effects, campfire', href: 'https://www.youtube.com/watch?v=RuS65OdbzyY' }, { name: 'Soundspace, cave drips', href: 'https://www.youtube.com/watch?v=BVZPSouztE0' }, { name: 'Soundspace, steps on grass', href: 'https://www.youtube.com/watch?v=hhwKKIq0fWE' }, { name: 'Free Sounds Library, steps on snow', href: 'https://www.youtube.com/watch?v=usV5Q-JLvLQ' }, { name: 'Free Sounds Library, steps on wood', href: 'https://www.youtube.com/watch?v=5-L6LszJ5fQ' }],
      note: 'Recordings under Creative Commons Attribution, cut and looped by HibiQ. The name Vespera is set in Sail by LatinoType, SIL Open Font License.',
    },
  },
  {
    id: 'intro-sound', title: 'Startup sound',
    credit: {
      who: [{ name: 'FOXITOGO, whoosh', href: 'https://www.youtube.com/watch?v=IOc4Ik7-LW0' }, { name: 'Free SFX, boom', href: 'https://www.youtube.com/watch?v=YrSfMU45YvU' }, { name: 'Simple Music, piano', href: 'https://www.youtube.com/watch?v=fuxGcEVeM6k' }],
      note: 'Recordings under Creative Commons Attribution, cut to the film by HibiQ.',
    },
  },
  {
    id: 'sound', title: 'Sound',
    credit: { who: [], note: 'Every other sound is made live by HibiQ.' },
  },
  {
    id: 'own', title: 'HibiQ\'s own art',
    credit: { who: [{ name: 'the HibiQ owner' }], note: 'The HibiQ wordmark and its red Q, the 48 hamsters, and the two games, Vespera and F-67 Sim.' },
  },
  {
    id: 'interface', title: 'Interface pieces',
    credit: {
      who: [{ name: 'Paper Design shaders', href: 'https://github.com/paper-design/shaders' }, { name: 'Guglielmo Giannattasio, Waterline', href: 'https://guglielmogiannattasio.it' }, { name: 'shadcn/ui and cmdk' }],
      note: 'The liquid metal is Paper Design\'s shader (Apache 2.0). The water in the bars is adapted from Waterline, whose licence is not confirmed yet. The command palette follows shadcn\'s Command, built on cmdk (both MIT). The + menu, the light behind the album and the style wheel were rebuilt from components the owner supplied; their authors are not on record.',
    },
  },
  {
    id: 'services', title: 'Services HibiQ asks',
    credit: {
      who: [{ name: 'LRCLIB', href: 'https://lrclib.net' }, { name: 'MusicBrainz and Cover Art Archive', href: 'https://musicbrainz.org' }, { name: 'ListenBrainz', href: 'https://listenbrainz.org' }, { name: 'iTunes Search' }, { name: 'Deezer' }, { name: 'YouTube and YouTube Music' }, { name: 'MyMemory', href: 'https://mymemory.translated.net' }, { name: 'Open-Meteo', href: 'https://open-meteo.com' }, { name: 'PeerJS', href: 'https://peerjs.com' }, { name: 'Google Cast' }, { name: 'Supabase', href: 'https://supabase.com' }],
      note: 'Asked only when they are needed, never bundled. Synced lyrics come from LRCLIB. MyMemory is asked only for English lines you turn on, Open-Meteo (CC BY 4.0 data) only for the weather. PeerJS introduces the people in a room and Supabase keeps the Pest control reports you send.',
    },
  },
  {
    id: 'ideas', title: 'Ideas from others',
    credit: { who: [{ name: 'grapedjuice, ytm-rs', href: 'https://github.com/grapedjuice/ytm-rs' }, { name: 'nukeop, Nuclear', href: 'https://github.com/nukeop/nuclear' }, { name: 'the maker of a "Spotify like the Moon" reel' }, { name: 'VoxelVerse' }, { name: '21st.dev' }, { name: 'MotionSites' }], note: 'The command palette, shortcuts and a few more came from studying the players ytm-rs and Nuclear. The circle player is modelled on the reel, whose maker is not on record. VoxelVerse, 21st.dev and MotionSites were looked at for ideas. None of their code is used.' },
  },
  {
    id: 'code', title: 'Code it stands on',
    credit: { who: [{ name: 'React' }, { name: 'Motion' }, { name: 'three.js' }, { name: 'React Three Fiber, drei and postprocessing' }, { name: 'Radix UI' }, { name: 'Zustand' }, { name: 'Tailwind CSS' }, { name: 'Phosphor Icons' }, { name: 'PeerJS' }, { name: 'idb-keyval' }, { name: 'cmdk' }, { name: 'Vite' }, { name: 'Tauri and its plugins' }, { name: 'Tokio, reqwest and the windows crates' }], note: 'Open-source libraries under the MIT, ISC, Apache 2.0 and Zlib licences.' },
  },
]
