
/**
 * Message effects, chosen by what a lyric line says (a homage to how chat apps celebrate words,
 * drawn here from scratch). A keyword lexicon sorts each line into a category; each category
 * carries a pool of fitting emoji reactions plus the screen and bubble effects that suit it.
 * `planFx` walks the whole song once and picks, deterministically per line index, so a theme
 * never repeats itself: no screen effect twice in a row, at most one per few lines, emoji pools
 * rotate, and a line with no keyword gets nothing.
 */
export type ScreenFx =
  | 'hearts' | 'confetti' | 'balloons' | 'fireworks' | 'lasers' | 'spotlight' | 'neon'
  | 'meteors' | 'galaxy' | 'rain' | 'snow' | 'lightning' | 'money' | 'petals' | 'bubbles' | 'glitter' | 'shockwave'

/** how many distinct looks (layout x palette) each screen effect has; the planner rotates through them */
export const VARIANTS: Record<ScreenFx, number> = {
  hearts: 12, confetti: 16, balloons: 12, fireworks: 16, lasers: 16, spotlight: 8, neon: 16,
  meteors: 12, galaxy: 16, rain: 12, snow: 8, lightning: 12, money: 8, petals: 12, bubbles: 8, glitter: 12, shockwave: 16,
}
type BubbleFx = 'slam' | 'loud' | 'gentle' | 'ink'

export type Cat =
  | 'love' | 'joy' | 'sad' | 'angry' | 'fear' | 'hype' | 'lonely' | 'missing'
  | 'lit' | 'vibe' | 'flex' | 'laugh' | 'fire' | 'secret' | 'sleep'
  | 'money' | 'car' | 'phone' | 'ring' | 'diamond' | 'rose' | 'drink'
  | 'city' | 'beach' | 'club' | 'home' | 'heaven' | 'moon' | 'ocean' | 'party' | 'stars'
  | 'dance' | 'run' | 'fly' | 'cry' | 'kiss' | 'call' | 'ride' | 'fall' | 'jump'
  | 'electric' | 'cheer' | 'trophy' | 'sparkle' | 'winter' | 'storm'

interface Def {
  /** space separated single words, inflections spelled out (apostrophes are dropped: lets, dont) */
  w: string
  /** comma separated multi word phrases, matched across neighbouring words */
  p?: string
  /** pool of emoji reactions, rotated */
  e: string[]
  s?: ScreenFx[]
  b?: BubbleFx
}

// Order matters only as a tie breaker (earlier wins when scores are equal and the line index is even).
export const LEX: Record<Cat, Def> = {
  // ---------- emotions ----------
  love: {
    w: 'love loves loved loving lover lovers luv luvs lovin adore adores adored adoring heart hearts heartbeat darling sweetheart babe baby babies honey sweetie angel soulmate soulmates forever devotion devoted romance romantic crush crushing cherish cherished affection passion desire beloved valentine valentines mine yours ily',
    p: 'i love you, love you, in love, fall for you, falling for you, be mine, my girl, my boy, my baby, all i want is you, hold me, hold you, only you, i need you, need you, want you, with you',
    e: ['❤️', '😍', '🥰', '💕', '💘'],
    s: ['hearts', 'petals'],
    b: 'gentle',
  },
  joy: {
    w: 'happy happier happiest happiness joy joyful joyous smile smiles smiled smiling grin grinning laughing sunshine sunny bright brighter glad cheerful cheer cheers cheering delight delighted bliss blissful wonderful beautiful amazing awesome fantastic grateful thankful blessed blessing blessings alive free freedom celebrate celebrates celebrated celebrating celebration victory winning wins winner win won champion champions',
    p: 'good times, good day, good vibes only, feel good, feeling good, feels so good, best day, living my best life, on top of the world, over the moon, so happy, thank you',
    e: ['😊', '😄', '🥳', '🙌', '✨'],
    s: ['balloons', 'confetti', 'bubbles'],
  },
  sad: {
    w: 'sad sadly sadness sorrow sorrows grief grieving heartbreak heartbroken broken breaking broke hurt hurts hurting pain painful ache aching achin blue gloom gloomy misery miserable depressed depression numb tired exhausted empty hollow lost regret regrets sorry apologize apology goodbye goodbyes farewell gone leaving left abandoned betrayed betrayal lies liar lied rain raining rainy tears tear teardrop teardrops',
    p: 'let me go, let go, break my heart, broke my heart, broken heart, falling apart, fell apart, cant breathe, hurts so bad, no more, over you, its over, goodbye my love',
    e: ['😢', '🥺', '💔', '😞', '🌧️'],
    s: ['rain'],
    b: 'gentle',
  },
  angry: {
    w: 'angry anger mad furious rage raging fury hate hates hated hating hatred enemy enemies fight fights fighting fought war battle revenge scream screams screaming screamed shout shouts shouting shouted yell yells yelling yelled loud louder loudest crazy insane wild bitter jealous jealousy envy mean cruel evil furiously smash smashed smashing crash crashed crashing slam slammed slamming punch punched punching knock knocked',
    p: 'shut up, back off, step back, get out, leave me alone, fed up, sick of, had enough, cant stand',
    e: ['😡', '🤬', '😤', '💢', '🙄'],
    s: ['shockwave', 'lightning'],
    b: 'slam',
  },
  fear: {
    w: 'afraid scared scary fear fears feared frightened fright terror terrified terrifying panic panicking anxious anxiety nervous worry worried worries nightmare nightmares dark darkness shadow shadows ghost ghosts haunt haunted haunting creep creeping creepy monster monsters danger dangerous trembling shaking shiver shivering trapped doubt doubts alone nobody silence silent',
    p: 'cold sweat, hold my breath, heart racing, heart pounding, run away, hide away, in the dark, cant sleep, wide awake',
    e: ['😨', '😱', '👀', '🫣', '👻'],
    s: ['lightning'],
    b: 'ink',
  },
  hype: {
    w: 'hype hyped hyping energy energetic pump pumped pumping jump jumping turn turnt up uproar crowd crowds anthem riot rage wild crazy loud louder louder stage encore applause scream champion legend legends legendary unstoppable undefeated victory fight boom bang blast blasting explosion explode explodes exploded exploding thunder roar roaring rise rising rising rocket launch ready',
    p: 'lets go, lets get it, turn it up, make some noise, hands up, put your hands up, here we go, one more time, all night, we on, we up, go crazy, go wild, go harder, cant stop, wont stop, dont stop, get up, stand up',
    e: ['🔥', '🙌', '💯', '⚡', '🤩'],
    s: ['fireworks', 'confetti', 'lasers', 'shockwave'],
    b: 'loud',
  },
  lonely: {
    w: 'lonely loneliness alone solitude solo isolated isolation empty hollow quiet silence silent shadows nobody nothing waiting wait waits waited waiting wondering wonder wonders wondered wishing wish wished wishes insomnia midnight',
    p: 'all alone, by myself, on my own, nobody knows, no one, nobody home, empty room, empty bed, empty house, staring at the ceiling, waiting for you, still waiting, cant sleep, up all night',
    e: ['🥺', '😔', '🌙', '🫂', '💭'],
    s: ['rain'],
    b: 'ink',
  },
  missing: {
    w: 'miss misses missed missing yearn yearning longing long longed memories memory remember remembered remembering remind reminds reminded nostalgia nostalgic distance distant apart away faraway',
    p: 'miss you, missing you, missed you, miss me, miss us, wish you were here, come back, come home, bring you back, take me back, think of you, thinking of you, thinking about you, think about you, still love you, cant forget, dont forget, far away, so far, long distance, without you, need you here',
    e: ['🥺', '💭', '🫶', '😢', '📞'],
    s: ['rain', 'meteors'],
    b: 'gentle',
  },
  // ---------- slang ----------
  lit: {
    w: 'lit litty bussin bussing slaps slapping banger bangers heater fire hard go goes crazy fye straight sheesh sheeshh yessir yessirr woo whoo ayy ayye skrrt brrr yeet bet',
    p: 'on fire, too lit, so lit, goes hard, go hard, hits different, hit different, hard knock, turn up, no cap, on god, on my mama, on my life, for real, for real though, deadass, fr fr, bet bet, lets get it, we outside, outside',
    e: ['🔥', '💯', '😤', '🤯', '🙌'],
    s: ['lasers', 'fireworks', 'neon', 'shockwave'],
    b: 'loud',
  },
  vibe: {
    w: 'vibe vibes vibing vibin mood moods chill chilling chillin relax relaxed relaxing smooth mellow groove grooving groovy lowkey highkey lowkey lowkey aesthetic energy atmosphere feeling feelings feels feel fr frfr ngl tbh fam bro bruh sis bestie besties periodt period slay slays slayed slaying slayin',
    p: 'good vibes, bad vibes, big mood, same energy, vibe check, vibes only, no cap, lowkey love, highkey love, i feel it, feel it, feel the, feel like, thats the vibe, thats it, say less',
    e: ['✨', '😌', '😎', '🫶', '💅'],
    s: ['spotlight', 'neon', 'galaxy'],
  },
  flex: {
    w: 'drip dripping drippy swag swagger fresh clean fly icy ice goat goated king queen boss bosses legend royal royalty crown throne iconic star stardom famous fame spotlight stunt stunting flex flexing flexin shine shining shines shiny glow glowing glowin ahead top number winning exclusive designer luxury luxurious expensive priceless elite finest fit fits outfit',
    p: 'on top, at the top, number one, no 1, greatest of all time, king of, queen of, in my bag, bag secured, secure the bag, big dog, main character, main character energy, ate that, ate and left no crumbs, slay queen, drip too hard, watch me, look at me, i did that, run it, run the game, runs the game, in charge',
    e: ['👑', '😎', '💅', '🐐', '💯'],
    s: ['spotlight', 'glitter', 'money'],
  },
  laugh: {
    w: 'laugh laughs laughed laughing laughter lol lmao lmfao haha hahaha funny hilarious joke jokes joking jokin giggle giggles giggling silly goofy ridiculous clown clowning hysterical dead dying cracking',
    p: 'cant stop laughing, im dead, im crying, crying laughing, cracking up, rolling on the floor, just kidding, jk',
    e: ['😂', '🤣', '💀', '😭', '😆'],
  },
  fire: {
    w: 'fire fires burn burns burned burning flame flames blaze blazing blazin hot hotter heat heated spark sparks sparkle sparkling ignite ignited inferno smoke smoking ash ashes torch candle candles',
    p: 'set it on fire, playing with fire, light it up, lighting up, light my fire, burn it down, burning up, on fire',
    e: ['🔥', '🌋', '🧯', '⚡', '💥'],
    s: ['fireworks', 'shockwave'],
  },
  secret: {
    w: 'secret secrets secretly whisper whispers whispered whispering hush shh shhh hidden hide hides hiding hid mystery mysterious unknown unseen invisible disappear disappears disappeared vanish vanished vanishing ghost shadow shadows confess confession confessions private',
    p: 'between us, our secret, keep it secret, keep a secret, dont tell, dont tell anyone, nobody knows, behind closed doors, under the covers, in the shadows, hide and seek, read between the lines, off the record',
    e: ['🤫', '👀', '🫣', '🕵️', '🌑'],
    b: 'ink',
  },
  sleep: {
    w: 'sleep sleeps slept sleeping sleepy asleep dream dreams dreamed dreaming dreamer dreamin lullaby lullabies pillow pillows blanket blankets bed bedroom cozy cosy rest resting softly soft gentle gently slow slowly calm calming peace peaceful tender quiet quietly serenity drift drifting',
    p: 'good night, goodnight, sweet dreams, fall asleep, falling asleep, close your eyes, close my eyes, lay down, lie down, wake me up, wake up, in my dreams, dream of you, dreaming of you',
    e: ['😴', '🌙', '💤', '☁️', '🛌'],
    s: ['galaxy', 'snow'],
    b: 'gentle',
  },
  // ---------- objects ----------
  money: {
    w: 'money cash dollar dollars buck bucks bread cheddar paid pay pays paying rich richer richest wealth wealthy bank banks banking bands band racks rack stacks stack bills bill grand million millions millionaire billion billions billionaire fortune gold golden coin coins check checks bag bags purse wallet profit paper paperwork cheque hustle hustling hustler grind grinding grindin broke poor cheap expensive worth price prices',
    p: 'get paid, getting paid, make money, making money, money on my mind, cash out, count it up, counting money, in the bank, bag secured, cheques, cha ching, ca ching, make it rain, made it rain, rolling in it',
    e: ['💸', '💰', '🤑', '💵', '🏦'],
    s: ['money'],
  },
  car: {
    w: 'car cars truck trucks van vans jeep suv coupe sedan convertible limo limousine lambo lamborghini ferrari porsche mercedes benz bmw tesla chevy cadillac bentley rolls royce maserati mustang camaro corvette motorcycle motorbike bike bikes engine engines wheels wheel tires tire gas gasoline highway freeway road roads street streets lane lanes speed speeding fast faster fastest race racing racer turbo horsepower dashboard windshield backseat passenger seatbelt cruise cruising cruisin',
    p: 'step on the gas, pedal to the metal, top down, windows down, in the passenger seat, back seat, in my car, in the car, on the road, down the road, hit the road, hit the gas, drive all night, out of gas',
    e: ['🚗', '🏎️', '🛣️', '💨', '🚙'],
    s: ['lasers'],
  },
  phone: {
    w: 'phone phones phoning cellphone iphone android text texts texted texting dm dms message messages messaged messaging inbox notification notifications ping pinged pinging ring rings rang ringing voicemail facetime snap snapchat instagram insta tiktok tweet tweets tweeted selfie selfies screen screens wifi online offline signal battery charger airplane delete deleted unread seen left read emoji emojis',
    p: 'left on read, on read, read receipts, blow up my phone, blowing up my phone, text me, text back, call me, ring my phone, hit my phone, pick up the phone, phone call, phone rings, no service, low battery, hang up, hung up, dial tone',
    e: ['📱', '💬', '👀', '📵', '🔔'],
  },
  ring: {
    w: 'ring rings wedding weddings marry married marrying marriage bride brides groom husband wife fiance fiancee engaged engagement proposal propose proposed vow vows altar aisle honeymoon bouquet veil tux gown bands forever togetherness',
    p: 'put a ring on it, put a ring on, tie the knot, get married, getting married, walk down the aisle, till death, until death, death do us part, will you marry me, marry me, say i do, i do, my wife, my husband, my fiance, wedding ring, wedding bells, happily ever after, ever after',
    e: ['💍', '💒', '🤵', '👰', '❤️'],
    s: ['hearts', 'fireworks', 'glitter'],
  },
  diamond: {
    w: 'diamond diamonds ice icy icebox jewel jewels jewelry jewellery gem gems gemstone gemstones crystal crystals pearl pearls platinum silver gold golden chain chains necklace pendant bracelet earring earrings emerald ruby sapphire glitter glittering glitz glamour glamorous sparkle sparkling sparkles shimmer shimmering gleam gleaming bling blinging shine shining shiny',
    p: 'diamonds in the sky, diamond in the rough, ice on my wrist, ice on my neck, all that glitters, gold chain, cuban link, rock on my finger, drip like',
    e: ['💎', '✨', '💍', '🤩', '👑'],
    s: ['glitter', 'spotlight'],
  },
  rose: {
    w: 'rose roses petal petals flower flowers flowery bloom blooms bloomed blooming blossom blossoms garden gardens daisy daisies tulip tulips lily lilies lavender bouquet bouquets thorn thorns perfume fragrance scent scented sweet sweetness honey',
    p: 'red roses, bed of roses, pick a flower, wild flowers, wildflowers, smell the roses, picking petals, loves me loves me not, roses are red, violets are blue, bouquet of flowers',
    e: ['🌹', '🌸', '💐', '🌷', '🥀'],
    s: ['petals', 'hearts'],
  },
  drink: {
    w: 'champagne wine beer beers brew margarita cocktail cocktails martini shots shot bottle bottles bar bartender cheers toast toasts toasting sip sips sipping sippin pour pours pouring poured cup cups glass glasses coffee tea espresso latte soda juice lemonade sober ',
    p: 'pop champagne, pop a bottle, pop bottles, bottle service, one more drink, another round, last call, two shots, take a shot, drink up, drinking again, pour it up, pour me, pour one out, cheers to, raise a glass, raise your glass, bottoms up, on the rocks',
    e: ['🥂', '🍾', '🍸', '🍻', '🥃'],
    s: ['bubbles', 'confetti', 'fireworks'],
  },
  // ---------- places ----------
  city: {
    w: 'city cities downtown uptown skyline skyscraper skyscrapers streetlight streetlights lights neon traffic taxi cab subway metro train trains station boulevard avenue block blocks alley alleys rooftop rooftops penthouse apartment apartments tower towers bridge bridges york angeles vegas paris london tokyo miami chicago brooklyn manhattan harlem hollywood compton',
    p: 'new york, los angeles, las vegas, big city, city lights, city of angels, bright lights, on the block, in the streets, on the streets, rooftop view, concrete jungle, empire state, times square, central park, sunset boulevard, in the city',
    e: ['🌃', '🏙️', '🌆', '🚕', '🌉'],
    s: ['lasers', 'fireworks', 'neon'],
  },
  beach: {
    w: 'beach beaches sand sandy shore shoreline coast coastline island islands tropical paradise palm palms coconut sunshine sunset sunsets sunrise sunburn tan tanned tanning summer summers surf surfing surfer swim swimming swam pool pools poolside bikini vacation holiday getaway breeze seashell seashells sunscreen flipflops hammock',
    p: 'on the beach, at the beach, by the pool, in paradise, summer time, summertime, summer love, summer nights, spring break, sun is shining, sun goes down, salt water, toes in the sand, feet in the sand, island time, sunset on the beach',
    e: ['🏖️', '🌴', '☀️', '😎', '🌅'],
    s: ['balloons', 'bubbles'],
  },
  club: {
    w: 'club clubs clubbing nightclub nightlife disco discotheque dj djs bass bassline speaker speakers subwoofer strobe strobes strobing laser lasers rave raves raving dancefloor floor vip bouncer bouncers tonight saturday friday weekend lights neon techno house edm remix drop dropped drops mix',
    p: 'in the club, at the club, on the floor, on the dance floor, dance floor, drop the bass, bass drop, turn the music up, play that song, play my song, dj play, dj spin, saturday night, friday night, all night long, night out, night life, after party, afterparty',
    e: ['🪩', '🎧', '🔊', '💃', '🎶'],
    s: ['lasers', 'spotlight', 'neon'],
  },
  home: {
    w: 'home homes house houses homesick porch kitchen living room bedroom doorstep doorway door doors window windows roof rooftop yard backyard garden fence mailbox hometown neighborhood neighbor neighbors family families mama mom mother mommy dad father daddy grandma grandpa sister brother cousin cousins childhood roots belong belonging hearth fireplace couch sofa table dinner breakfast roots',
    p: 'take me home, going home, goin home, coming home, come home, back home, home sweet home, welcome home, feels like home, at home, back in my hometown, my hometown, where i belong, where i come from, my mama, my momma, my family, kitchen table, front porch, front door, back door',
    e: ['🏡', '🏠', '🫶', '🛋️', '❤️'],
    b: 'gentle',
  },
  heaven: {
    w: 'heaven heavens heavenly paradise angel angels angelic halo halos holy sacred divine blessed blessing blessings pray prays prayed praying prayer prayers pray god gods goddess lord jesus faith faithful hallelujah amen church choir gospel spirit spiritual soul souls eternal eternity afterlife cloud clouds cloudy sky skies sunlit pearly gates salvation grace miracle miracles',
    p: 'oh my god, my god, thank god, thank the lord, dear god, dear lord, heaven sent, sent from heaven, in heaven, gates of heaven, stairway to heaven, pearly gates, angel in disguise, hallelujah, hear my prayer, say a prayer, down on my knees, on my knees, rest in peace, rest in power, holy ground',
    e: ['🙏', '😇', '☁️', '✨', '🕊️'],
    s: ['balloons', 'spotlight', 'galaxy'],
    b: 'gentle',
  },
  moon: {
    w: 'moon moons moonlight moonlit moonshine moonbeam lunar crescent eclipse midnight night nights nighttime nightfall dusk twilight evening tonight darkness starry starlight starlit starlight cosmos',
    p: 'full moon, harvest moon, blue moon, fly me to the moon, moon and back, to the moon, over the moon, under the moon, in the moonlight, in the middle of the night, middle of the night, late night, late at night, all night, tonight tonight, midnight sky, dark side of the moon',
    e: ['🌙', '🌕', '🌌', '🌛', '✨'],
    s: ['meteors', 'galaxy', 'spotlight'],
    b: 'gentle',
  },
  ocean: {
    w: 'ocean oceans sea seas seashore tide tides wave waves surf splash splashing drown drowning drowned drown deep deeper deepest depths current currents river rivers stream streams lake lakes rain raining downpour flood flooding floods storm storms thunder lightning water waters waterfall waterfalls swim swimming sail sailing sailor ship ships boat boats anchor anchors harbor harbour lighthouse mermaid',
    p: 'in the ocean, in too deep, deep end, over my head, ocean floor, blue ocean, sea of love, tidal wave, rolling waves, crashing waves, waves crash, drowning in you, sink or swim, message in a bottle, rock the boat, ocean eyes, calm before the storm, set sail',
    e: ['🌊', '🐚', '🌧️', '⚓', '🐬'],
    s: ['bubbles', 'rain'],
  },
  party: {
    w: 'party parties partying partied bash birthday birthdays celebrate celebration festival festivals fest carnival fiesta fiestas confetti balloons balloon cake candles gifts presents surprise surprises guests guest invite invited invitation invitations ticket tickets headliner concert concerts show shows tour tours crowd crowds lets rager function bangin',
    p: 'throw a party, throwing a party, party all night, party like, lets party, lets celebrate, happy birthday, birthday girl, birthday boy, after party, house party, pool party, block party, make some noise, hands in the air, hands up, welcome to the party, party in the usa, party people, hit the stage',
    e: ['🥳', '🎉', '🎊', '🪩', '🎈'],
    s: ['confetti', 'balloons', 'lasers'],
    b: 'loud',
  },
  stars: {
    w: 'star stars starry starlight starlit stardust galaxy galaxies cosmos cosmic universe orbit orbits planet planets space astronaut rocket rockets comet comets meteor meteors constellation constellations skyline sky skies shooting wish wishes wishing magic magical wonder wonders wonderful miracle miracles universe infinity infinite',
    p: 'shooting star, falling star, wish upon a star, make a wish, written in the stars, in the stars, out of this world, space and time, across the universe, to infinity, light years, light year, milky way, star in the sky, stars align',
    e: ['⭐', '🌠', '✨', '🪐', '🚀'],
    s: ['meteors', 'galaxy', 'fireworks'],
  },
  // ---------- actions ----------
  dance: {
    w: 'dance dances danced dancing dancer dancers danced groove grooving move moves moved moving moving boogie twirl twirling spin spinning spun sway swaying swing swinging shake shaking shakes shook wiggle wiggling bounce bouncing step steps stepping salsa tango waltz ballet rhythm rhythms',
    p: 'dance with me, dance all night, dance floor, dance the night away, shake it off, shake it, move your body, move your feet, move it, last dance, first dance, dancing in the dark, dancing queen, lets dance, on the floor, cant stop dancing, slow dance, slow dancing',
    e: ['💃', '🕺', '🪩', '🎶', '🔥'],
    s: ['confetti', 'lasers', 'neon'],
  },
  run: {
    w: 'run runs ran running runnin runner runaway sprint sprinting sprinted race racing raced chase chases chased chasing escape escapes escaped escaping flee fled fleeing hurry hurried rush rushing rushed dash dashing bolt bolting leave leaves leaving left walk walked walking wander wandering wandered roam roaming roamed travel travelling traveling journey',
    p: 'run away, running away, ran away, run from, running from, run to you, running to you, run for your life, running out of time, out of time, keep running, never look back, dont look back, on the run, run run, on my way, way out, get away, getaway',
    e: ['🏃', '💨', '🏁', '👟', '🚪'],
    b: 'loud',
  },
  fly: {
    w: 'fly flies flew flown flying flyin wing wings feather feathers soar soars soared soaring float floats floated floating glide gliding drift drifting hover hovering high higher highest sky skies airplane plane planes jet jets airport flight flights takeoff landing bird birds eagle eagles dove doves butterfly butterflies kite kites parachute cloud clouds above up',
    p: 'take flight, taking flight, fly away, flying away, fly high, flying high, fly me, up in the sky, in the sky, above the clouds, on cloud nine, cloud nine, head in the clouds, spread your wings, spread my wings, learn to fly, i believe i can fly, off the ground, touch the sky, reach the sky, sky high, sky is the limit',
    e: ['🕊️', '🦋', '☁️', '✈️', '🪽'],
    s: ['balloons', 'bubbles'],
  },
  cry: {
    w: 'cry cries cried crying cryin sob sobs sobbed sobbing weep weeps wept weeping tear tears teardrop teardrops tearful bawling bawl wail wailing mourn mourning grieve grieving sniffle sniffling eyes',
    p: 'cry me a river, cry myself to sleep, cried all night, crying in the club, crying in the rain, dont cry, cant stop crying, tears fall, tears falling, tears on my pillow, eyes full of tears, lump in my throat, cry for help, shed a tear, shed tears, tears in my eyes, wipe your tears',
    e: ['😭', '🥺', '😢', '💧', '🫂'],
    s: ['rain'],
    b: 'gentle',
  },
  kiss: {
    w: 'kiss kisses kissed kissing smooch lips lip mouth embrace embraced embracing hug hugs hugged hugging cuddle cuddles cuddling snuggle snuggled snuggling touch touches touched touching tender caress caressing sweetheart xoxo mwah romance romantic flirt flirting flirty seduce seduction lovers',
    p: 'kiss me, kiss you, kissed you, first kiss, last kiss, goodnight kiss, kiss goodbye, kiss and tell, kiss me thru the phone, kiss on the lips, lips on mine, your lips, hold me close, hold me tight, hold you close, hold you tight, in your arms, in my arms, close to me, closer to you, come closer, get closer, take me in your arms',
    e: ['😘', '💋', '❤️', '🥰', '😍'],
    s: ['hearts', 'petals'],
    b: 'gentle',
  },
  call: {
    w: 'call calls called calling callin dial dials dialed dialing hotline hello hi hey yo ring rings rang ringing answer answers answered answering pick voicemail operator number numbers phone telephone hang hung conversation conversations speak speaks spoke speaking talk talks talked talking chat chatting chatted convo shout holler hollering',
    p: 'call me, call you, called you, call me maybe, call me up, call my name, calling your name, calling all, call it off, call it quits, hit me up, hit my line, ring me, give me a call, give you a call, pick up, pick up the phone, answer the phone, answer me, answer my call, call back, call me back, hello hello, hey you, hey there, can you hear me, cant hear you',
    e: ['📞', '☎️', '📱', '👋', '🗣️'],
  },
  ride: {
    w: 'ride rides rode ridden riding ridin rider riders drive drives drove driven driving drivin driver cruise cruising cruisin cruiser roll rolls rolled rolling rollin wheels wheel steer steering steered passenger passengers journey roadtrip ticket tickets hitchhike hitchhiking carpool uber taxi cab cabs train trains bus buses subway metro tram trolley',
    p: 'ride or die, ride with me, ride it, ride the wave, take a ride, take me for a ride, along for the ride, ride out, ride on, drive me crazy, drive me home, drive all night, drive away, driving me crazy, drive by, drive thru, roll with me, rolling down, rolling deep, in the driver seat, in the drivers seat, road trip, hit the road, hop in, get in the car, down the highway, back roads, country roads',
    e: ['🚗', '🛣️', '🏍️', '🚙', '😎'],
    s: ['lasers'],
  },
  fall: {
    w: 'fall falls fell fallen falling fallin drop drops dropped dropping tumble tumbles tumbled tumbling plunge plunging plunged sink sinks sank sinking slip slips slipped slipping trip tripped stumble stumbled stumbling crash crashed collapse collapsed collapsing descend descending autumn leaves',
    p: 'fall for you, fall in love, falling in love, fall for me, falling for you, fell in love, fell for you, fall apart, falling apart, falling down, fall down, free fall, freefall, falling again, falling slowly, fall from grace, fall to my knees, fall on my knees, fall asleep, falling asleep, rise and fall, rise and shine, here i fall, here i go again',
    e: ['🍂', '💔', '😵', '🫠', '🥀'],
    s: ['petals'],
    b: 'slam',
  },
  jump: {
    w: 'jump jumps jumped jumping jumpin leap leaps leapt leaping hop hops hopped hopping bounce bounces bounced bouncing spring springing vault skip skipping skipped dive dives dove diving dived plunge launch launched launching pogo trampoline',
    p: 'jump around, jump up, jump in, jump on it, jump for joy, jump off, jump high, jump in the air, jump jump, jump into, jump out, jump over, leap of faith, take the leap, take the plunge, dive in, dive right in, hands in the air, hop on, hop in, get up and jump, bounce with me, bounce back',
    e: ['🤸', '🦘', '⬆️', '🎉', '💥'],
    s: ['confetti', 'shockwave'],
    b: 'loud',
  },
  // ---------- light, cheer and glory ----------
  electric: {
    w: 'electric electricity electrify electrifying electrified shock shocked shocking static voltage current charge charged lightning thunderbolt bolt buzz buzzing wired neon laser lasers volt volts power powered circuit surge amp amped spark sparks glowing neons',
    p: 'light it up, lights out, high voltage, electric feel, electric love, lightning strikes, lightning in a bottle, turn on the lights, neon lights, neon sign, neon glow, wired up, power up, powered up, full charge, feel the surge',
    e: ['⚡', '💡', '🤩', '🔌', '🌩️'],
    s: ['lightning', 'neon', 'lasers'],
    b: 'loud',
  },
  cheer: {
    w: 'cheer cheered cheers cheering applause clap claps clapped clapping bravo hooray hurray yay woohoo yippee congrats congratulations salute salutes hallelujah encore ovation standing proud pride',
    p: 'give it up, hip hip hooray, hip hip, well done, good job, nice work, way to go, thats my girl, thats my boy, standing ovation, hands together, put your hands together, big round of applause, we did it, you did it, i did it',
    e: ['👏', '🎉', '🙌', '🥳', '📣'],
    s: ['confetti', 'balloons', 'fireworks'],
  },
  trophy: {
    w: 'trophy trophies medal medals prize prizes award awards champ champion champions title titles finals podium glory triumph triumphant victorious victory winner winners winning won undefeated unbeaten gold silver bronze',
    p: 'first place, number one, hall of fame, world champion, never lose, we won, i won, you won, take the crown, on the podium, gold medal, the champion, the winner, winner winner, all time, for the win, take it all, the best ever',
    e: ['🏆', '🥇', '👑', '💪', '🙌'],
    s: ['confetti', 'fireworks', 'spotlight', 'glitter'],
  },
  sparkle: {
    w: 'sparkle sparkles sparkled shimmer shimmers shimmering shimmered glitter glittering glitz glimmer glimmering glimmered twinkle twinkles twinkling twinkled shine shines shining shone gleam gleams gleaming radiant dazzle dazzling brilliant magic magical enchanted wonderland fairytale fairy stardust',
    p: 'sparkle and shine, shine bright, shine so bright, shining bright, shine like, twinkle twinkle, once upon a time, happily ever after, make it sparkle, glitter and gold, pure magic, a little magic, fairy tale, sprinkle of magic',
    e: ['✨', '🌟', '💫', '🪄', '⭐'],
    s: ['glitter', 'spotlight', 'neon'],
  },
  // ---------- weather ----------
  winter: {
    w: 'snow snows snowing snowy snowflake snowflakes snowfall snowman winter winters wintertime freezing frozen freeze frost frosty blizzard december icicle icicles sleigh mittens cold colder coldest',
    p: 'let it snow, winter wonderland, cold as ice, white christmas, below zero, frozen heart, cold outside, baby its cold outside, snow day',
    e: ['❄️', '⛄', '🥶', '🌨️', '🧣'],
    s: ['snow'],
    b: 'gentle',
  },
  storm: {
    w: 'storm storms stormy thunder thunderstorm thunderbolt lightning hurricane tornado downpour monsoon tempest',
    p: 'eye of the storm, thunder and lightning, struck by lightning, lightning strikes, weather the storm, after the storm, perfect storm, rolling thunder',
    e: ['⛈️', '🌩️', '⚡', '🌪️', '🌧️'],
    s: ['lightning', 'rain'],
    b: 'slam',
  },
}

export const CATS = Object.keys(LEX) as Cat[]

const bare = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

// ----- compiled lookup tables (built once) -----
// words too common in ordinary lines to mean anything on their own
const COMMON = new Set("go hard bet up left seen read hi hey yo hello mine yours feel feels feeling feelings long away nothing turn eyes step steps move moves moved moving floor show shows lets bed table line period low high nobody".split(" "))
const WORD = new Map<string, Cat[]>()
const PHRASE = new Map<string, { cat: Cat; rest: string[] }[]>()
const phraseSet = new Set<string>()
for (const cat of CATS) {
  const d = LEX[cat]
  for (const w of d.w.split(/\s+/).filter(Boolean)) {
    const k = bare(w)
    if (COMMON.has(k)) continue
    const cur = WORD.get(k)
    if (!cur) WORD.set(k, [cat])
    else if (!cur.includes(cat)) cur.push(cat)
  }
  for (const raw of (d.p ?? '').split(',')) {
    const toks = raw.split(/\s+/).map(bare).filter(Boolean)
    if (toks.length < 2) continue
    phraseSet.add(toks.join(' '))
    const list = PHRASE.get(toks[0]) ?? []
    list.push({ cat, rest: toks.slice(1) })
    PHRASE.set(toks[0], list)
  }
}
/** how many distinct single words and phrases the lexicon knows */
export const LEXICON_SIZE = WORD.size + phraseSet.size

export interface Detected { cat: Cat; score: number; matches: string[] }

/**
 * Sort a line into its strongest category. Phrases weigh double. When categories tie, the
 * `seed` (the line index) picks between them so the same tie does not always resolve the same way.
 */
export function detect(words: { text: string }[], seed = 0): Detected | null {
  const toks = words.map((w) => bare(w.text)).filter(Boolean)
  const score = new Map<Cat, number>()
  const matches: string[] = []
  const bump = (c: Cat, n: number, m: string) => { score.set(c, (score.get(c) ?? 0) + n); matches.push(m) }
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]
    for (const { cat, rest } of PHRASE.get(t) ?? []) {
      if (rest.every((r, k) => toks[i + 1 + k] === r)) {
        bump(cat, 2 * (rest.length + 1) - 1, [t, ...rest].join(' '))
      }
    }
    for (const c of WORD.get(t) ?? []) bump(c, 1, t)
  }
  if (!score.size) return null
  let best = 0
  for (const v of score.values()) best = Math.max(best, v)
  const tied = CATS.filter((c) => score.get(c) === best)
  return { cat: tied[Math.abs(seed) % tied.length], score: best, matches }
}

const shouted = (words: { text: string }[]) =>
  words.some((w) => w.text.length > 2 && w.text === w.text.toUpperCase() && /\p{L}/u.test(w.text)) || /!$/.test(words.at(-1)?.text ?? '')

/** a small stable integer hash, so every pick is a pure function of the line index */
const hash = (n: number) => {
  let h = (n + 0x9e3779b9) | 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

export interface LineFx {
  cat: Cat | null
  screen: ScreenFx | null
  /** which look of the screen effect (layout x palette), rotated so repeats of an effect differ */
  variant: number
  bubble: BubbleFx | null
  /** an emoji reaction for the bubble, from the category pool */
  tap: string | null
  /** true when the reaction is a heart (kept for the old API) */
  heart: boolean
}
const NONE: LineFx = { cat: null, screen: null, variant: 0, bubble: null, tap: null, heart: false }

/** at least this many lines between two full-screen effects */
export const SCREEN_GAP = 3

/**
 * Plan the effects for a whole song. Pure and deterministic: the same lines always give the same
 * plan. Rules: no keyword, no effect; never the same screen effect twice in a row; at most one
 * screen effect per SCREEN_GAP lines; never the same bubble effect or emoji twice in a row; each
 * category cycles through its emoji pool.
 */
export function planFx(lines: { words: { text: string }[] }[]): LineFx[] {
  const out: LineFx[] = []
  const turn: Partial<Record<Cat, number>> = {}
  const vTurn: Partial<Record<ScreenFx, number>> = {}
  let variant = 0
  let lastScreen: ScreenFx | null = null, lastScreenAt = -SCREEN_GAP, lastBubble: BubbleFx | null = null, lastTap: string | null = null
  lines.forEach((l, i) => {
    const d = detect(l.words, i)
    const loudLine = shouted(l.words)
    if (!d && !loudLine) { out.push(NONE); lastBubble = null; return }
    let screen: ScreenFx | null = null, bubble: BubbleFx | null = null, tap: string | null = null
    if (d) {
      const def = LEX[d.cat]
      if (def.s?.length && i - lastScreenAt >= SCREEN_GAP) {
        const start = hash(i)
        for (let k = 0; k < def.s.length; k++) {
          const c = def.s[(start + k) % def.s.length]
          if (c !== lastScreen) { screen = c; break }
        }
        if (screen) {
          lastScreen = screen; lastScreenAt = i
          // stride 5 is coprime with every VARIANTS count, so each look appears once before any repeats
          const n = vTurn[screen] ?? 0
          vTurn[screen] = n + 1
          variant = (hash(screen.length * 7 + screen.charCodeAt(0)) + n * 5) % VARIANTS[screen]
        }
      }
      bubble = def.b ?? null
      // most keyword lines get a reaction, a few go without so it is not a tic
      if (hash(i * 7 + 3) % 4 !== 0) {
        const n = turn[d.cat] ?? 0
        const pool = def.e
        const off = hash(CATS.indexOf(d.cat))
        let pick = pool[(off + n) % pool.length]
        turn[d.cat] = n + 1
        if (pick === lastTap) { pick = pool[(off + n + 1) % pool.length]; turn[d.cat] = n + 2 }
        if (pick !== lastTap) { tap = pick; lastTap = pick }
      }
    }
    if (!bubble && loudLine) bubble = 'loud'
    if (bubble && bubble === lastBubble) bubble = null
    lastBubble = bubble
    out.push({ cat: d?.cat ?? null, screen, variant: screen ? variant : 0, bubble, tap, heart: tap === '❤️' })
  })
  return out
}

/** effects for a single line, with no history (use planFx for a whole song) */
export function fxFor(words: { text: string }[]): LineFx {
  return planFx([{ words }])[0]
}
