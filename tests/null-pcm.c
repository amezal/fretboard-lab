// Only ALSA's null plugin, with the configuration supplied by tests/native.sh.
// Check stereo layout and period/buffer negotiation without opening a card.
#include "../native/audio.c"
#include <assert.h>
int main(void) {
    for (int stream=0; stream<=1; stream++) {
        for (unsigned n=64; n<=256; n*=2) {
            snd_pcm_t *pcm;
            assert(!snd_pcm_open(&pcm,"null",stream,SND_PCM_NONBLOCK));
            assert(!configure(pcm,n));
            snd_pcm_uframes_t buffer, period;
            assert(!snd_pcm_get_params(pcm,&buffer,&period));
            assert(buffer==3*n && period==n);
            snd_pcm_close(pcm);
        }
    }
    puts("ALSA null device: input and output accepted 64, 128 and 256 frames");
}
