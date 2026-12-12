// Only ALSA's null plugin, with the configuration supplied by tests/native.sh.
// Check stereo layout and period/buffer negotiation without opening a card.
#include <alsa/asoundlib.h>
#include <assert.h>
#include <stdint.h>

// Use the real ALSA setup on null handles, then feed the same transfer
// loop the short reads, writes and errors the null plugin never produces.
static int reads, writes, resets;
static int16_t *first;
static snd_pcm_sframes_t input_read(snd_pcm_t *pcm, void *data, snd_pcm_uframes_t n) {
    int16_t *samples = data;
    switch (++reads) {
        case 1: return -EINTR;
        case 2: assert(n == 128); first = samples; n = 31; break;
        case 3: assert(n == 97 && samples == first + 62); break;
        case 4: return -EPIPE;
        case 5: assert(resets == 2); break;
        default: return -EPIPE;
    }
    for (unsigned i=0; i<n; ++i) {
        samples[2*i] = 24000;
        samples[2*i+1] = reads == 5 ? 8000 : 0;
    }
    return n;
}
static snd_pcm_sframes_t output_write(snd_pcm_t *pcm, const void *data, snd_pcm_uframes_t n) {
    const int16_t *samples = data;
    switch (++writes) {
        case 1: return -EINTR;
        case 2: assert(n == 128); n = 47; break;
        case 3: assert(n == 81 && samples == first + 94); break;
        case 4: assert(n == 128); break;
        default: assert(0);
    }
    int audible = 0;
    for (unsigned i=0; i<n; ++i) {
        assert(samples[2*i] == samples[2*i+1]);
        if (samples[2*i]) audible = 1;
    }
    assert(audible == (reads == 5)); // Channel 1 alone must stay silent.
    return n;
}
static int prepare(snd_pcm_t *pcm) {
    resets++;
    return snd_pcm_prepare(pcm);
}
#define snd_pcm_readi input_read
#define snd_pcm_writei output_write
#define snd_pcm_prepare prepare
#include "../native/audio.c"

int main(void) {
    for (int stream=0; stream<=1; stream++) {
        for (unsigned n=64; n<=256; n*=2) {
            snd_pcm_t *pcm;
            assert(!snd_pcm_open(&pcm,"null",stream,SND_PCM_NONBLOCK));
            assert(!configure(pcm,n));
            snd_pcm_uframes_t buffer, period;
            assert(!snd_pcm_get_params(pcm,&buffer,&period));
            assert(buffer == (stream == SND_PCM_STREAM_CAPTURE ? 6 : 3)*n && period == n);
            snd_pcm_sw_params_t *sw;
            snd_pcm_sw_params_alloca(&sw);
            assert(!snd_pcm_sw_params_current(pcm,sw));
            snd_pcm_uframes_t threshold;
            assert(!snd_pcm_sw_params_get_start_threshold(sw,&threshold));
            snd_pcm_uframes_t wake;
            assert(!snd_pcm_sw_params_get_avail_min(sw,&wake) && wake == n);
            // The driver must be able to start on the first one-period read.
            assert(stream == SND_PCM_STREAM_CAPTURE ? threshold <= n : threshold == 2*n);
            snd_pcm_close(pcm);
        }
    }
    puts("ALSA null device: one-read start at 64, 128 and 256 frames");

    snd_pcm_t *capture, *playback;
    assert(!snd_pcm_open(&capture,"null",SND_PCM_STREAM_CAPTURE,SND_PCM_NONBLOCK));
    assert(!snd_pcm_open(&playback,"null",SND_PCM_STREAM_PLAYBACK,SND_PCM_NONBLOCK));
    assert(!configure(capture,128) && !configure(playback,128));
    controls(15,58,20);
    assert(stream(capture,playback,128) == 3);
    assert(reads == 7 && writes == 4 && resets == 4);
    snd_pcm_close(capture);
    snd_pcm_close(playback);
    puts("Partial transfers, channel 2 only, stereo, and bounded dropout recovery passed");
}
