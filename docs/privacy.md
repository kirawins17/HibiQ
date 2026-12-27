# Privacy

Last checked: 27 December 2026

HibiQ has no account, no ads of its own, no analytics and no tracking. Your music is never recorded or uploaded. To find lyrics and covers it does send the name of the song that is playing to a few public services, and they see your IP address, as any website does.

This page lists all of it for HibiQ 0.2.7 for Windows and for this website. We wrote it from the app's code on 27 December 2026.

The Mac app (0.2, experimental) is built from the same code and asks the same services for the parts it has. macOS asks you before HibiQ may read what Spotify and Music are playing or listen to the Mac's sound for the beat.

## Sent when a song plays

This happens by itself for each new song, whichever player it comes from. The answers are kept on your PC, so the same song is not normally looked up again.

| To | What it gets | When and why |
|---|---|---|
| LRCLIB | Title, artist, album and length | To find the lyrics |
| iTunes Search (Apple) | Title and artist | To find a cover and the artist names. For songs played inside HibiQ, also the length and the genre |
| MusicBrainz and the Cover Art Archive | Title and artist, with the name and version of the app | To find the artist names, and a cover if Apple has none |
| Deezer | Title and artist | To find the tempo. HibiQ often downloads the 30-second preview of the song too, from Deezer or Apple, and measures it on your PC |

Cover pictures are loaded from the service that found them.

## Sent only when you use it

| To | What it gets | When and why |
|---|---|---|
| YouTube Music and Deezer | The words you search for, or the playlist or album link you paste | Search. If you add a YouTube API key of your own, searches can go to the YouTube Data API with that key |
| YouTube | The video you play and normal player traffic. The player is YouTube's own, and it may keep cookies inside HibiQ | Songs played inside HibiQ, and the videos in Car edit and Drive & Listen |
| YouTube Music, Deezer, Apple, MusicBrainz and ListenBrainz | The songs and artists the mix starts from | DJMIZ picks the next song when the queue in HibiQ runs out. It is on until you turn it off |
| Google | A read-only sign-in with your own Google client ID. HibiQ then reads your liked videos and newest playlists once a day | You link your YouTube account |
| MyMemory | The lines of the lyrics and their language. The service may keep them | You turn on English lyrics, and neither the lyrics file nor your PC has the translation. Pronunciation is worked out on your PC |
| Radio stations | Your IP address, as with any stream | You turn on the radio in Drive & Listen |
| Open-Meteo | The city you type | You set a city for the weather. It is asked again about every 20 minutes while the weather shows |

## Listening rooms

A room connects the people in it to each other. PeerJS introduces them and a Google server helps them find a way through. If there is no direct way, a PeerJS server passes the data on, encrypted.

People in the room see your display name, your hamster, what is playing, the queue, and any comments, reactions or requests you send. HibiQ also shares up to 8 songs you liked, looked up or played lately, for the room's mix. People in a room can learn each other's IP address.

## Casting to a speaker

HibiQ looks for Google Cast speakers on your own Wi-Fi when you open the Cast panel. When you cast, your PC sends the sound straight to the speaker you picked, with the title and artist. It uses a random address that answers only that speaker and closes when you stop.

The speaker plays it with Google's standard player, so Google may know that the player was used.

## Pest control reports

A report goes to HibiQ's own database at Supabase, and only when you press Send. The form shows what goes with it before you send it. It holds:

- what it is about, your title, your words and the steps you give
- a picture, if you add one. HibiQ draws it again first, so the place and camera details hidden in a photo do not come along
- for fan art: the name to credit, and whether HibiQ may show it
- the version of HibiQ, whether you use Windows 10 or 11, and the lyric style you are on
- the last 50 lines of the log, unless you switch that off
- a random report ID and a secret key, made on your PC, so that you can see your own reports

We keep the report, when it came in and whether it is fixed. Of the key we keep only a hash. To stop spam we also keep a hash of your IP address that changes every day. It is deleted within two days. We do not store the address itself, but Supabase can see it in its own server logs.

We delete a report 90 days after it came in, with its picture. If you want one deleted sooner, [open an issue on GitHub](https://github.com/kirawins17/HibiQ/issues/new) with your report ID. If you have a report that is not fixed yet, HibiQ asks the database about it when it starts. It also asks when you open Pest control.

## What stays on your PC

Your settings, up to 2,000 saved lyrics, the songs you played, liked and skipped, your queue, covers that were found, any YouTube sign-in or key you add, and what YouTube's player stores. None of it is sent to us.

A small log, about 1 MB at most, says what the app did and which errors it met. It is written without song titles, and your Windows user name is taken out. It leaves your PC only with a report you send, or if you save it and pass it on.

To follow the beat, HibiQ listens to the sound Windows is playing, works on it at once and drops it. It listens to your microphone only if you choose Mic for that, and treats it the same way.

All of this is in two folders: `%APPDATA%\app.hibiq.desktop` and `%LOCALAPPDATA%\app.hibiq.desktop`.

## Installing and uninstalling

The installer holds every style. If your PC does not have WebView2, the part of Windows that draws the app, the installer downloads it from Microsoft. HibiQ does not look for updates by itself.

Uninstall in HibiQ's own menu, on the App tab, deletes the program and both folders. If you uninstall from Windows Settings instead, tick the box that deletes the app data. Without it, the two folders stay.

Files you saved yourself, such as exported settings, lyrics or a log, stay where you put them. Reports you sent stay in our database until their 90 days are over.

## This website

The site has no analytics, sets no cookies and loads nothing from other companies. It is hosted by Vercel, which sees your IP address and the pages you ask for, like any web host.

Your browser remembers that you have seen the opening animation until you close the tab. That note is not sent to anyone. The download buttons lead to GitHub, which sees that you downloaded the file.

## Questions

Something unclear or wrong on this page? [Open an issue on GitHub](https://github.com/kirawins17/HibiQ/issues/new). Issues are public, so leave out anything private.
