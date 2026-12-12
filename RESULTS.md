# Synthetic checks

Measured locally on Linux with Rust 1.93.1 and Node v22.23.4. Run `npm test` from the project root to rebuild the WebAssembly module (the browser version of the Rust code) and repeat. Run `npm run measure` for the existing binary. No live microphone or interface was used.

| Test | 44,100 samples/s | 48,000 samples/s |
| --- | ---: | ---: |
| Correct first note including octave | 192 / 192 | 192 / 192 |
| Mean absolute tuning error | 0.18 cents | 0.15 cents |
| 95th percentile absolute tuning error | 1.14 cents | 0.92 cents |
| Maximum absolute tuning error | 2.01 cents | 2.51 cents |
| Median onset to accepted event | 67.14 ms | 61.69 ms |
| 95th percentile onset to accepted event | 71.32 ms | 65.52 ms |
| Slowest accepted event | 75.44 ms | 69.31 ms |
| Additional sweep, exactly one correct event | 600 / 600 | 600 / 600 |
| Octave errors across both positive sets | 0 / 792 | 0 / 792 |
| False advances in negative and sustained cases | 0 / 108 | 0 / 108 |
| Same pitch twice, exactly two events | 24 / 24 | 24 / 24 |
| Low E computation alone, median per estimate | 0.040 ms | 0.041 ms |

A cent is one hundredth of a semitone. The 95th percentile means 95% of trials were at or below that result. Timing uses the end sample of the first accepted block minus the generated onset. This includes accumulating samples and waiting for a steady pitch. **Real playing also adds device buffers, browser scheduling, worker messages and screen refresh.** The low E computation row times 100 batches of 100 estimates after warmup. It excludes capture and interface work.

## What was tested

- [Generated signals](web/pluck.js) and [measurement code](tests/measure.js) cover 12 pitches from D2 to A5 including open E2 at 82.41 Hz. Four sound profiles and four start offsets per pitch exercise clean tones, loud second and third harmonics, detuning, decay and seeded noise. The timing and tuning rows use this set.
- The extra sweep spans all 40 pitches from D2 to F5 with five harmonic mixes and three noise levels. It includes a second harmonic 20 times as loud as the fundamental. The first implementation made octave errors here. Comparing refined periods while compensating for decay fixed those fixtures. Real strings, room echo or an absent fundamental can still confuse the detector.
- Each pitch faces silence, noise alone, two wrong notes, a 44-cent error, a very quiet signal, a short burst, a held note and a decaying note. For the latter two, only a second event is a false advance. The repeated-note tests pluck again after decay, with or without an extra 100 ms gap.
- [Native Rust](core/lib.rs) checks silence and low E. [Drill tests](tests/drill.test.js) check ordering, transposition, scoring and repeated pitches.

## Browser check

The localhost app passed 110 checks in the T3 browser. To repeat, open a disposable browser profile with no existing progress, start the app, open and close Progress and run [tests/browser.js](tests/browser.js) as a developer console snippet. It changes practice settings and creates simulated guitar results in that profile. The script replaces the media API before pressing Start, feeds a generated stereo stream and returns a list of passes or the failing state. Reload afterward and open Progress. The simulated note sessions should show 80% then 100%, with 90% overall and a suggestion to try intervals from C. Discard the temporary profile afterward.

The browser run exercised the real worklet and worker, silent fret clicks, wrong notes, hints, repeated notes, all four trainers, completion, invalid chord input and transposition. Simulated conditions included denied access, no sound, audio only on channel 2, quiet calibration, unplug and restart. Separate keyboard checks used H, the arrows, Enter and trainer keys. The layout was viewed at desktop and narrow widths. The custom menus were tested with the keyboard, scale search and selections inside dialogs. The drill tests play all 29 scales forward and backward in each key and check all 21 parent-scale rotations.

## Direct input and practice tools

[Tool tests](tests/tools.test.js) verify that the worklet never reads samples from the first channel in direct mode. A simulated mono connection stopped instead of falling back. In the browser, a G on channel 1 gave no point and a simultaneous quieter A on channel 2 won the tuner reading. The tuner paused scoring and released input it opened. It kept an existing practice stream running.

Generated E2, A2, D3 and E4 notes at −40, 0, +19 and +41 cents respectively tested tuning at 44.1 and 48 kHz. The readings were within 1 cent of their offsets. The browser rendered a separate offline click track at 120 BPM and 48 kHz. Four clicks fell within 10 samples of their expected half-second spacing. Beats 1 and 4 were accented in a three-beat bar. Muted controls, tap tempo, shortcuts and settings after reload were checked in the browser. These checks did not measure a physical input or speaker.

## Amp measurements

Run [the offline amp check](tests/amp-browser.js) as a browser console snippet on the app. It creates two channels in memory. At both 44,100 and 48,000 samples per second, Clean, Edge and Crunch all produced their first output at the input impulse sample. The peak was 4 samples later (0.091 ms and 0.083 ms respectively). This measures the response of the filters once the amp is running. It does **not** measure the time from plucking a string to hearing it. Input buffers, the browser audio engine, system mixer and output device all add delay.

The output was identical in both ears. Channel 1 alone, a mono source and zero volume all produced silence. A separate browser check intercepted physical outputs and measured generated signals on the live graph. It checked opt-in playback, dry scoring, device changes, reconnect, mute and switching to microphone mode. There is no hardware latency result yet.

## Linux desktop

With Sessions off, the generated guitar scored six notes through a five-note goal without a summary or a break in the amp. Switching back on showed 1 / 5. The desktop app remembered the switch on relaunch. Unit tests also cover scale and chord order across three consecutive groups and saved results in all four trainers.

`npm run test:desktop` builds the package and installs it in a temporary profile. It needs Xvfb (a virtual display), xauth, D-Bus and the desktop runtime. The test launches the menu entry twice, quits, then runs the installed GTK window with a generated USB input. It checks progress import, silent fret clicks, the tuner, trainer changes, completion, extra notes, Play again, mute, stop and closing during playback. It reinstalls the app and checks that the saved round and settings survived while the input stayed off.

The installed menu entry also opened a single window in a separate display test. A request without the private path returned 404, and the local service stopped on quit. Device enumeration found both native routes on one USB interface. Real speaker playback and delay in the desktop window still need a playing test.

## Linux audio checks

Run `npm run test:linux` after providing the [Linux build requirements](README.md#optional-linux-audio-build). The tests start their own PipeWire daemon with a dummy clock, no hardware discovery and no access to the desktop graph. Two virtual inputs produce a louder A on input 1 and G on input 2. The app links input 2 to the amp and sends the result to both virtual outputs.

At 48 kHz, the virtual graph ran at 64, 128 and 256 frames per block (1.33, 2.67 and 5.33 ms respectively). At each size the Rust detector measured G3 near 196 Hz. The two speaker streams matched. A marker at the start of a block reached the virtual outputs in the same block. Muting silenced both outputs. These measurements **exclude** USB buffers, converters, speakers and the real system mix.

The [ALSA test](tests/null-pcm.c) uses a virtual sound device. It checks that one read can start capture at all three sizes. The old setup required twice the number of frames in that first read. Capture now starts on the first read and has six blocks of space for late reads. Playback still starts with two blocks queued. Simulated partial transfers, interruptions and dropouts test channel isolation, matching stereo outputs, recovery and a safe stop on repeated failure.

A separate generated stream exercises local requests, stop, disconnect, immediate restart and rejection of a second client. The simulated UI test uses `LAB_AUDIO_TEST=1 PORT=4174 npm start` in a temporary browser profile. Choose the generated USB input, play the default fifth above C, mute, stop, switch to 64 frames and check the tuner. The generated G3 is logged as manual practice. Run `PORT=4174 npm stop` afterward.

Both the generated Linux input and simulated browser input stayed connected across all four trainers and **Play again**. Extra notes after completion left the saved round unchanged. **Stop listening** released the connection from the results screen.

**Separate hardware check.** A player confirmed audible guitar and a moving meter on one stereo USB interface in Exclusive USB mode at 48 kHz with 128-frame blocks. One test run also reported repeated input overruns. The extra input space was added afterward. Long sessions and physical round-trip delay still need testing.

## Learning progress

[Progress tests](tests/progress.test.js) cover first attempts and corrections, hints, changing input, timing pauses, unusable signals, root and interval coverage, session qualification, rolling mastery, the suggested drill, storage limits and reloads. They run in `npm test`. The result counts above for pitch accuracy use the original audio fixtures.

In the browser, two 5-note sessions on a generated stereo stream produced 4/5 and 5/5 first tries. Reloading restored 9/10, 8 distinct notes, mastery and the next drill. Switching to Manual showed the separate fret-click history. The simulated interface exercises the live capture path. Its response times do not measure a person’s speed. No hardware was activated.

## Capture boundary and limits

[AudioInput](web/audio.js) asks for browser input only on explicit user action. Its [AudioWorklet](web/capture.js), the small function on the browser's audio thread, selects one channel and copies into a reusable 512-sample packet. A message copies each finished packet to a [worker](web/analyze.js) off that thread. The analysis branch has no output. When enabled, the amp splits channel 2 directly from the input to a separate chain of filters, soft saturation and volume control in the same audio context. It never waits for a pitch result. The metronome uses a separate output-only audio context. The offline fret buttons use a generated source through the same graph.

[Tracker](web/tracker.js) feeds 2,048 samples to the Rust YIN estimator at the two measured rates. It requires at least 30 ms of stable observations at or above 0.90 clarity, within 32 cents, above the level threshold and below clipping. A 30 ms quiet gap or a new rise of more than 12 dB after decay allows another attack. Fast connected notes may require muting. The Linux driver calls the Rust detector in a separate analysis thread. Both paths share the same note acceptance rules.

Linux may send the browser only a mono mix. The app cannot recover separate inputs from that mix or identify fingering from pitch. Browser USB routing, permission behavior, room noise, unplug handling and end-to-end delay still need [a two-minute playing check](README.md#two-minute-hardware-check).
