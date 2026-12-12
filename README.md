# Fretboard Lab

[Open Fretboard Lab](https://amezal.github.io/fretboard-lab/) to practice guitar notes, intervals, scales and chord changes. Play one note at a time or click the fretboard. The browser handles pitch detection, tuning, optional amp playback and practice history. No account or audio upload.

**Run locally on Linux.** Use recent Chrome or Chromium. A fresh clone needs Node 22 and Rust with the WebAssembly target (see [Build and test](#build-and-test)). Run `npm start` in this folder and open [localhost:4173](http://localhost:4173). After the first build, local practice works offline. Use `npm stop` or Ctrl+C to stop the local server.

**Try it in silence.** Click a string at a fret, or move with the arrow keys and press Enter. H toggles a hint. S skips without scoring. F hides the neck. Keys 1–4 change trainer. Press ? for all shortcuts. The top string is the thin high E. Open strings are on the left.

- **Note** asks for a random note. **Interval** asks for a distance above a fixed or random root. Mint dots mark the root. H reveals possible answers in gold.
- **Scale** steps through one scale. **Changes** follows the notes of each chord. Try `Am7 D7 Gmaj7 Cmaj7`. Change the key with Transpose. Both trainers can run forward, backward or shuffled.
- Any octave counts. A pitch cannot prove a string or fret. Note labels use one spelling per pitch, so C♯ also means D♭. Settings, including your last progression, stay in local browser storage. Session scores reset when you reload or change the exercise.

## Find a scale

Press **3** and open **Scale**. Type a name like “Phrygian” or “Aeolian”. Use the arrow keys and Enter to choose, or Esc to cancel. Each row shows the steps above the root. For example, Lydian raises the fourth (♯4) and Locrian lowers the fifth (♭5).

The 29 choices cover all seven modes of major, harmonic minor and melodic minor, plus pentatonics, blues, whole tone, both diminished scales and chromatic. Melodic minor keeps the same notes in both directions. W means a whole step and H means a half step.

## Direct guitar, amp, tuner and metronome

**Press A and select your USB interface.** Channel 2 is the default for both practice and tuning. If Chrome hides names, select the stereo interface in Linux or Chrome before granting audio permission. The app remembers your selected device locally. It asks for stereo and reads only the second channel. If Chrome sends only mono, listening stops. Check the stereo input profile in Linux. The browser cannot undo a mix made by the interface or Linux.

Press **Start listening**, mute your strings and calibrate for 2 seconds. Close Audio setup to score. Play one note and mute it before the next. The red dot means input is active. Stop listening, Esc on the main screen or finishing a session releases it. Changing device or channel stops capture. Channel 1 is only for an explicit mic choice. Reloading or changing devices returns to channel 2. Audio stays in memory while playing.

- **G** opens the guitar amp. Select a stereo guitar interface, use wired headphones on that interface and set it as the system output. Start low and disable hardware direct monitoring if you hear two copies. Press **Start listening**, then **Turn amp on**. Choose Clean, Edge or Crunch. Drive adds grit, Tone changes brightness and Volume sets playback level. Drag a knob or use its slider. Keep the panel open to play freely or close it to score. **Shift+G** turns off the amp during practice. Listening and the metronome can continue.
- Only input 2 can reach the amp. Verify your routing first. A stereo device may send a mic mix on both channels. Stopping input, changing channels, losing the device or finishing a drill turns the amp off. Reconnection never starts playback.

- **T** opens the tuner. Use Auto or pick an open string for the current tuning. A4 is 440 Hz. Green means within 5 cents of the target. A cent is one hundredth of a semitone. Scoring pauses while tuning. Closing the tuner stops input started there and keeps an existing practice input running. Try test signal uses a silent, generated note.
- **M** opens the metronome. Tap the tempo or choose 30–240 beats per minute. Pick 1–8 beats per bar, accent the first beat or set volume to zero for a visual pulse. **Shift+M** toggles the click while practicing. Settings stay in this browser. The beat always starts off. The click and the amp both use your system output.

## What to practice next

Press **P** for Progress. Start the suggested 10-note drill or pick any trainer. Free practice also counts. The Free practice button restores your previous settings, including your own chords. Starting a drill never turns on the microphone.

| Skill | Suggested work | First-try coverage across two rounds |
| --- | --- | --- |
| Find notes | Random note names | 6 notes |
| One root | Minor and major thirds, fourths and fifths | 2 roots and 3 of those intervals |
| Mixed roots | Same intervals with a changing root | 5 roots and 3 of those intervals |
| Scales | Major pentatonic | 2 roots |
| Chord changes | Dm7, G7, Cmaj7 | 3 roots |

**Mastery** needs 80% first-try accuracy in each of the last 2 qualifying sessions, plus the coverage above. Each must finish with at least 5 correct, unaided mic or interface answers. Speed never blocks progress. The app recommends the first skill still below goal, then the least recently practiced qualifying skill for review.

Choose a skill to see its last 5 sessions. The table includes partial sessions. Manual scores stay separate. Each prompt gets one first try. A hint before playing excludes that try. A later hint keeps the first miss. Typical time is the median time to a correct answer, including retries. It excludes assisted or mixed-input answers and pauses in dialogs or hidden tabs.

This browser keeps recent results under `lab.progress.v1` for the current site. The hosted and localhost versions keep separate histories. Scores do not sync across devices. It retains the latest 30 sessions for each skill and input, plus the last 2 qualifying guitar sessions. Clearing the site’s data removes the history and settings.

## Two-minute hardware check

Before starting, use E standard. In Interval, choose C and only Perfect 5th. That makes G the target every time. Use a quiet room and a clean USB input without effects.

| Time | Try | Pass |
| --- | --- | --- |
| 0:00–0:30 | Select the USB interface, leave channel 2 selected and start. Calibrate for 2 seconds with strings muted. Pluck low E. | Red dot, moving meter, E2 near 0 cents. No point. |
| 0:30–1:00 | With headphones, open G and turn on Clean. Close the panel. Open T, play G and low E, then close it. | Hear one centered guitar. Check the delay by feel. G3 and E2 appear with no points while tuning. |
| 1:00–1:30 | Set 80 BPM with M. Start the beat and close the panel. Play G, hold, mute and play G again. Stop with Shift+M. | Two points. No extra point from the click or ringing string. Shift+G mutes the guitar while the meter keeps moving. |
| 1:30–2:00 | Unplug, reconnect and restart. Check the selected channel. Stop listening. | Loss is visible. Only channel 2 is used on restart. Amp stays off after reconnect. Stop clears both input indicators. |

Optional room mic check on a separate device only if desired. Select the device, then explicitly choose channel 1, start, calibrate and repeat the E and G test. Stop listening afterward.

If a check fails, note the device, channel, browser, expected note, displayed note and score change. No recording needed.

## Publishing

Each push to `main` runs [the Pages workflow](.github/workflows/pages.yml). It compiles the Rust detector into `web/pitch.wasm`, runs the automated tests and publishes the contents of `web/` over HTTPS. Browser and hardware checks run separately. The site uses relative paths, so it can live under `/fretboard-lab/`. There is no application server or database.

To host a copy elsewhere, run `npm run build` and serve the contents of `web/` together. Use HTTPS for audio input and serve `.wasm` as `application/wasm`. Opening the HTML file directly skips the web server and will not load all the modules.

## Build and test

Use Node 22, Bash and Rust (tested with 1.93.1) with the `wasm32-unknown-unknown` target. If that target is missing, the build uses rustup’s local manifest, curl, sha256sum and tar to download and verify the matching library under `.cache/`. It changes no installed toolchain. Run `npm run build` after Rust edits. `npm test` rebuilds and runs the native, drill and generated-audio checks. No npm dependencies.

Read the [measured results and browser test](RESULTS.md) and [feature matrix](FEATURES.md). This is an independent implementation. The bundled DM Sans and Space Grotesk fonts ship under their [respective](web/fonts/dm-sans-LICENSE.txt) [licenses](web/fonts/space-grotesk-LICENSE.txt).
