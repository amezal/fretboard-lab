# Fretboard Lab

[Open Fretboard Lab](https://amezal.github.io/fretboard-lab/) to practice guitar notes, intervals, scales and chord changes. Play one note at a time or click the fretboard. The browser handles pitch detection, tuning, optional amp playback and practice history. No account or audio upload.

**Linux desktop.** After [installing the desktop app](#linux-desktop-app), open **Fretboard Lab** from your app menu. With one supported USB interface, the first launch selects **Exclusive USB**. Keep the speakers low and press **Play with amp** to hear input 2 through both outputs. Audio starts off every time.

**Run locally on Linux.** Use recent Chrome or Chromium. A fresh clone needs Node 22 and Rust with the WebAssembly target (see [Build and test](#build-and-test)). Run `npm start` in this folder and open [localhost:4173](http://localhost:4173). After the first build, local practice works offline. Use `npm stop` or Ctrl+C to stop the local server.

**Try it in silence.** Click a string at a fret, or move with the arrow keys and press Enter. H toggles a hint. S skips without scoring. F hides the neck. Keys 1–4 change trainer. Press ? for all shortcuts. The top string is the thin high E. Open strings are on the left.

**Sessions** is off by default. Play continuously through all four trainers. Progress still saves in groups of 10 correct notes or your chosen length. Switch **Sessions** on above the fretboard or in **Settings** to see the counter and pause for a summary. Change the length in **Settings**. Switching keeps your place, guitar input and amp. Turning sessions off on the summary screen takes you straight to the next note. The app remembers your choice.

- **Note** asks for a random note. **Interval** asks for a distance above a fixed or random root. Mint dots mark the root. H reveals possible answers in gold.
- **Scale** steps through one scale. **Changes** follows the notes of each chord. Try `Am7 D7 Gmaj7 Cmaj7`. Change the key with Transpose. Both trainers can run forward, backward or shuffled.
- Any octave counts. A pitch cannot prove a string or fret. Note labels use one spelling per pitch, so C♯ also means D♭. Settings, including your last progression, stay in local browser storage. Session scores reset when you reload or change the exercise.

## Linux desktop app

Run `npm run install:desktop` to build and install for your user. The desktop window uses GTK 3 and WebKitGTK 4.1. It needs Python 3 with PyGObject and the GTK and WebKit introspection packages, Node.js 18 or later on the desktop's PATH, and the libraries for the [Linux audio helper](#optional-linux-audio-build). Building from source also needs the browser and native build tools. Tested on Ubuntu 24.04 x86-64 with WebKitGTK 2.52.6.

- **Open** Fretboard Lab from the app menu. A second launch raises the same window. **F11** switches full screen. **Ctrl+Q** quits. The window starts a private service on `127.0.0.1:41976` with a fresh path for each run. Closing it releases the audio device and stops the service. No terminal or internet is needed to play.
- **Bring over progress** with **Settings → Export progress** in the browser where you practiced. In the desktop app, choose **Settings → Import browser progress** and open that file. This adds sessions once. Audio, device IDs and preferences stay out of the file.
- **Update** by closing the app and running the install command again. To remove the app while keeping progress, run `bash "${XDG_DATA_HOME:-$HOME/.local/share}/fretboard-lab/app/install.sh" --remove`.
- **Package** with `npm run build:desktop`. The archive in `.cache/desktop/` contains the web files, launcher, local service and compiled Linux audio helper. On a compatible Linux machine with the runtime dependencies, extract it and run `bash FretboardLab/install.sh`. The archive contains no user history.

## Find a scale

Press **3** and open **Scale**. Type a name like “Phrygian” or “Aeolian”. Use the arrow keys and Enter to choose, or Esc to cancel. Each row shows the steps above the root. For example, Lydian raises the fourth (♯4) and Locrian lowers the fifth (♭5).

The 29 choices cover all seven modes of major, harmonic minor and melodic minor, plus pentatonics, blues, whole tone, both diminished scales and chromatic. Melodic minor keeps the same notes in both directions. W means a whole step and H means a half step.

## Direct guitar, amp, tuner and metronome

Choose your interface under **Guitar input**. Start with the speaker volume low. **Play with amp** starts input 2 and sends the guitar to both speakers. **Listen only** tracks notes silently. **Mute amp** keeps scoring. **Stop listening** releases the device. Audio always starts off.

- **Linux shared** is the first choice on localhost for a supported USB interface. PipeWire, the Linux sound service, runs the amp alongside other apps. No browser audio buffering is involved in the guitar sound.
- **Exclusive USB** asks Linux for the input and output directly. This can work when both are free. If busy, use Linux shared or close other audio apps first. The app never stops other programs. The metronome uses the browser’s system output and may be unavailable on an exclusive device.
- **Browser** is available everywhere, including GitHub Pages. If device names are hidden, press **Connect guitar** to allow input. Confirm the interface and turn the amp on. Press **A** to pick the amp output where supported. If it is missing, choose the USB interface in your system settings. The browser cannot reserve a sound card. It must receive separate stereo channels for input 2. Never play back a microphone mix through the speakers.

**A** opens Audio setup. For Linux, start with 128 frames. Try 64 for less delay or 256 for fewer audio dropouts. Stop listening before changing block size. The app shows the actual block size during playback. A block is one small group of samples. Its duration is only part of the total delay. For a room mic use Browser and explicitly select channel 1. The amp stays disabled on that channel.

**G** opens the amp. Pick Clean, Edge or Crunch. Drive adds grit, Tone changes brightness and Volume sets level. Close the panel to score. **Shift+G** mutes the amp. If you hear two copies, turn off hardware direct monitoring.

The red dot means the input is live. Switching trainers, finishing a round and pressing **Play again** keep your input and amp as you set them. You can play between rounds without changing your score. **Stop listening**, **Esc** on the main screen, changing devices or closing the page stops input. Reconnecting never starts playback.

- **T** opens the tuner. Use Auto or pick an open string for the current tuning. A4 is 440 Hz. Green means within 5 cents of the target. A cent is one hundredth of a semitone. Scoring pauses while tuning. Closing the tuner stops input started there and keeps an existing practice input running. Try test signal uses a silent, generated note.
- **M** opens the metronome. Tap the tempo or choose 30–240 beats per minute. Pick 1–8 beats per bar, accent the first beat or set volume to zero for a visual pulse. **Shift+M** toggles the click while practicing. Settings stay in this browser. The beat always starts off.

### Optional Linux audio build

Run `npm run build:linux` in this folder and refresh localhost. This needs Rust, a C compiler and ALSA development headers. For Linux shared, also provide PipeWire development headers, `pw-link` and `pw-dump`. On Ubuntu with those PipeWire commands already installed, these commands can supply the missing PipeWire headers inside the project.

```sh
mkdir -p .cache/pw-dev
(cd .cache/pw-dev && apt-get download libpipewire-0.3-dev libspa-0.2-dev && for f in *.deb; do dpkg-deb -x "$f" .; done)
npm run build:linux
```

This path targets a stereo USB interface at 48 kHz. Exclusive mode currently requires 16-bit samples. The Linux helper starts only when you start input. It handles sound locally and sends note measurements to the localhost page. Closing the page breaks the connection and stops the helper. No sound samples go to the server or GitHub. The optional helper is unavailable on the hosted site.

## What to practice next

Press **P** for Progress. Start the suggested drill or pick any trainer. Suggestions use groups of 10 notes and respect the Sessions switch. Free practice also counts. The Free practice button restores your previous settings, including your own chords. Starting a drill never turns on the microphone.

| Skill | Suggested work | First-try coverage across two rounds |
| --- | --- | --- |
| Find notes | Random note names | 6 notes |
| One root | Minor and major thirds, fourths and fifths | 2 roots and 3 of those intervals |
| Mixed roots | Same intervals with a changing root | 5 roots and 3 of those intervals |
| Scales | Major pentatonic | 2 roots |
| Chord changes | Dm7, G7, Cmaj7 | 3 roots |

**Mastery** needs 80% first-try accuracy in each of the last 2 qualifying sessions, plus the coverage above. Each must finish with at least 5 correct, unaided mic or interface answers. Speed never blocks progress. The app recommends the first skill still below goal, then the least recently practiced qualifying skill for review.

Choose a skill to see its last 5 sessions. The table includes partial sessions. Manual scores stay separate. Each prompt gets one first try. A hint before playing excludes that try. A later hint keeps the first miss. Typical time is the median time to a correct answer, including retries. It excludes assisted or mixed-input answers and pauses in dialogs or hidden tabs.

The desktop app, hosted site and localhost site keep separate histories under `lab.progress.v1`. Scores do not sync automatically. Each keeps the latest 30 sessions for each skill and input, plus the last 2 qualifying guitar sessions. Clearing site data removes that copy of the history and settings.

## Two-minute hardware check

Before starting, use E standard. In Interval, choose C and only Perfect 5th. That makes G the target every time. Use a quiet room and a clean USB input without effects.

| Time | Try | Pass |
| --- | --- | --- |
| 0:00–0:30 | Select Linux shared or your browser USB input. Start at low volume with Play with amp. Pluck low E. | Red dot, moving meter, E2 near 0 cents. No point. |
| 0:30–1:00 | With the interface speakers low, use G to pick Clean. Close the panel. Open T, play G and low E, then close it. | Hear one centered guitar. Check the delay by feel. G3 and E2 appear with no points while tuning. |
| 1:00–1:30 | Set 80 BPM with M. Start the beat and close the panel. Play G, hold, mute and play G again. Stop with Shift+M. | Two points. No extra point from the click or ringing string. Shift+G mutes the guitar while the meter keeps moving. |
| 1:30–2:00 | Unplug, reconnect and restart. Check the selected channel. Stop listening. | Loss is visible. Only channel 2 is used on restart. Amp stays off after reconnect. Stop clears both input indicators. |

Optional room mic check on a separate device only if desired. Select the device, then explicitly choose channel 1, start, calibrate and repeat the E and G test. Stop listening afterward.

If a check fails, note the device, channel, browser, expected note, displayed note and score change. No recording needed.

## Publishing

Each push to `main` runs [the Pages workflow](.github/workflows/pages.yml). It compiles the Rust detector into `web/pitch.wasm`, runs the automated tests and publishes the contents of `web/` over HTTPS. Browser and hardware checks run separately. The site uses relative paths, so it can live under `/fretboard-lab/`. The hosted version is static and needs no application server or database.

To host a copy elsewhere, run `npm run build` and serve the contents of `web/` together. Use HTTPS for audio input and serve `.wasm` as `application/wasm`. Opening the HTML file directly skips the web server and will not load all the modules.

## Build and test

Use Node 22, Bash and Rust (tested with 1.93.1) with the `wasm32-unknown-unknown` target. If that target is missing, the build uses rustup’s local manifest, curl, sha256sum and tar to download and verify the matching library under `.cache/`. It changes no installed toolchain. Run `npm run build` after Rust edits. `npm test` rebuilds and runs the native, drill and generated-audio checks. No npm dependencies.

Read the [measured results and browser test](RESULTS.md) and [feature matrix](FEATURES.md). This is an independent implementation. The bundled DM Sans and Space Grotesk fonts ship under their [respective](web/fonts/dm-sans-LICENSE.txt) [licenses](web/fonts/space-grotesk-LICENSE.txt).
