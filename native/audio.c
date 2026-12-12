// 48 kHz, mono channel 2 in, same signal to both USB outputs.
// Only the analysis thread reads the ring. Never wait for it to catch up.
#include <stdatomic.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <errno.h>
#include <unistd.h>
#include <sys/prctl.h>
#include <signal.h>
#include <alsa/asoundlib.h>
#ifdef WITH_PIPEWIRE
#include <pipewire/pipewire.h>
#include <pipewire/filter.h>
#endif

#define RATE 48000
#define HOP 512
#define SLOTS 16
static float ring[SLOTS][HOP];
static atomic_uint written, consumed, knobs, frames;
static unsigned cursor;
static float prev, hp, body, speaker, cabinet, master, drive = 1, tone = .5f;

void controls(unsigned d, unsigned t, unsigned v) {
    atomic_store(&knobs, d | t << 8 | v << 16);
}

int take_block(float *output) {
    unsigned read = atomic_load(&consumed);
    if (read == atomic_load(&written)) return 0;
    memcpy(output, ring[read % SLOTS], sizeof(ring[0]));
    atomic_store(&consumed, read + 1);
    return atomic_load(&frames);
}

// The DSP runs directly in the sound callback. Filter and volume changes
// are smoothed across samples. No pitch decisions gate the sound.
static void process(const float *in, float *out, unsigned n) {
    unsigned params = atomic_load(&knobs);
    float d = (params & 255) * .01f;
    float brightness = ((params >> 8) & 255) * .01f;
    float level = (params >> 16) * .0068f / (1 + d);
    float gain = 1.5f * powf(24, d);
    unsigned w = atomic_load(&written);
    atomic_store(&frames, n);
    for (unsigned i = 0; i < n; ++i) {
        float x = isfinite(in[i]) ? in[i] : 0;
        ring[w % SLOTS][cursor++] = x;
        if (cursor == HOP) {
            cursor = 0;
            if (w - atomic_load(&consumed) < SLOTS - 1) atomic_store(&written, ++w);
        }
        hp = .992f * (hp + x - prev);
        prev = x;
        drive += .004f * (gain - drive);
        tone += .004f * (brightness - tone);
        master += .005f * (level - master);
        float tube = tanhf(hp * drive);
        body += .21f * (tube - body);
        speaker += .49f * (body + (.3f + 1.5f*tone) * (tube - body) - speaker);
        cabinet += .52f * (speaker - cabinet);
        out[i] = level > 0 ? fmaxf(-1, fminf(1, cabinet)) * master : 0;
    }
}

static int configure(snd_pcm_t *pcm, unsigned period) {
    snd_pcm_hw_params_t *hw;
    snd_pcm_hw_params_alloca(&hw);
    snd_pcm_uframes_t size = period;
    if (snd_pcm_hw_params_any(pcm,hw) < 0 ||
        snd_pcm_hw_params_set_access(pcm,hw,SND_PCM_ACCESS_RW_INTERLEAVED) < 0 ||
        snd_pcm_hw_params_set_format(pcm,hw,SND_PCM_FORMAT_S16_LE) < 0 ||
        snd_pcm_hw_params_set_channels(pcm,hw,2) < 0 ||
        snd_pcm_hw_params_set_rate(pcm,hw,RATE,0) < 0 ||
        snd_pcm_hw_params_set_period_size(pcm,hw,size,0) < 0 ||
        snd_pcm_hw_params_set_buffer_size(pcm,hw,size * 3) < 0 ||
        snd_pcm_hw_params(pcm,hw) < 0) return -1;
    snd_pcm_sw_params_t *sw;
    snd_pcm_sw_params_alloca(&sw);
    if (snd_pcm_sw_params_current(pcm,sw) < 0 ||
        snd_pcm_sw_params_set_avail_min(pcm,sw,period) < 0 ||
        snd_pcm_sw_params_set_start_threshold(pcm,sw,period*2) < 0 ||
        snd_pcm_sw_params(pcm,sw) < 0) return -1;
    return snd_pcm_nonblock(pcm,0);
}

static int exclusive(const char *device, unsigned period) {
    snd_pcm_t *capture = NULL, *playback = NULL;
    // Open output first. If occupied, don't open capture at all.
    int err = snd_pcm_open(&playback,device,SND_PCM_STREAM_PLAYBACK,SND_PCM_NONBLOCK);
    if (!err) err = snd_pcm_open(&capture,device,SND_PCM_STREAM_CAPTURE,SND_PCM_NONBLOCK);
    if (err < 0) return err == -EBUSY ? 2 : 3;
    if (configure(playback,period) || configure(capture,period)) return 4;

    int16_t samples[2 * 256];
    float in[256], out[256];
    for (;;) {
        snd_pcm_sframes_t n = snd_pcm_readi(capture,samples,period);
        if (n == -EPIPE) return 5;
        if (n != period) return 3;
        for (unsigned i=0; i<period; i++) in[i] = samples[2*i+1] / 32768.f;
        process(in,out,period);
        for (unsigned i=0; i<period; i++) samples[2*i] = samples[2*i+1] = (int16_t)(out[i]*32767);
        n = snd_pcm_writei(playback,samples,period);
        if (n == -EPIPE) return 5;
        if (n != period) return 3;
    }
}

#ifdef WITH_PIPEWIRE
static void *input, *output;
static struct pw_main_loop *loop;
static void state(void *data, enum pw_filter_state old, enum pw_filter_state next, const char *err) {
    if (next == PW_FILTER_STATE_PAUSED && old == PW_FILTER_STATE_CONNECTING) {
        puts("ports");
        fflush(stdout);
    }
    if (next == PW_FILTER_STATE_ERROR || next == PW_FILTER_STATE_UNCONNECTED)
        pw_main_loop_quit(loop);
}
static void callback(void *data, struct spa_io_position *position) {
    unsigned n = position->clock.duration;
    float *in = pw_filter_get_dsp_buffer(input,n);
    float *out = pw_filter_get_dsp_buffer(output,n);
    if (!out) return;
    if (!in || position->clock.rate.denom != RATE || position->clock.rate.num != 1) {
        memset(out,0,n*sizeof(float));
        return;
    }
    process(in,out,n);
}
static void *port(struct pw_filter *filter, enum pw_direction dir, const char *name) {
    return pw_filter_add_port(filter,dir,PW_FILTER_PORT_FLAG_MAP_BUFFERS,1,
        pw_properties_new(PW_KEY_FORMAT_DSP,"32 bit float mono audio",PW_KEY_PORT_NAME,name,NULL),NULL,0);
}
static int shared(const char *name, unsigned period) {
    pw_init(NULL,NULL);
    loop = pw_main_loop_new(NULL);
    static const struct pw_filter_events events = {
        PW_VERSION_FILTER_EVENTS, .state_changed = state, .process = callback
    };
    char latency[24];
    snprintf(latency,sizeof latency,"%u/48000",period);
    struct pw_filter *filter = pw_filter_new_simple(pw_main_loop_get_loop(loop),name,
        pw_properties_new(PW_KEY_NODE_NAME,name,PW_KEY_MEDIA_TYPE,"Audio",
            PW_KEY_MEDIA_CATEGORY,"Filter",PW_KEY_MEDIA_ROLE,"DSP",
            PW_KEY_NODE_AUTOCONNECT,"false",PW_KEY_NODE_LATENCY,latency,
            PW_KEY_NODE_RATE,"1/48000",NULL),&events,NULL);
    if (!filter) return 3;
    input = port(filter,PW_DIRECTION_INPUT,"guitar");
    output = port(filter,PW_DIRECTION_OUTPUT,"amp");
    if (!input || !output || pw_filter_connect(filter,PW_FILTER_FLAG_RT_PROCESS,NULL,0)<0) return 3;
    pw_main_loop_run(loop);
    return 3;
}
#endif

// Deterministic fixture. No hardware or sound service calls.
static int simulation(unsigned period) {
    float input[256], output[256];
    for (unsigned j=0; ; j+=period) {
        for (unsigned i=0; i<period; i++) {
            unsigned at = (j+i) % RATE;
            input[i] = at < 18000 ? .16f*sinf(at * 2*M_PI*196/RATE) : 0;
        }
        process(input,output,period);
        usleep(1000000 * period / RATE);
    }
    return 0;
}
int run_driver(const char *kind, const char *id, unsigned period) {
    if (period!=64 && period!=128 && period!=256) return 4;
    prctl(PR_SET_PDEATHSIG, SIGTERM);
    if (!strcmp(kind,"simulation")) return simulation(period);
    if (!strcmp(kind,"exclusive") && !strncmp(id,"hw:",3)) return exclusive(id,period);
#ifdef WITH_PIPEWIRE
    if (!strcmp(kind,"pipewire")) return shared(id,period);
#endif
    return 3;
}
