// Only used with the isolated dummy clock in audio-lab.conf.
// One virtual interface sends a louder A on channel 1 and G on channel 2.
// Each second begins with a marker on channel 2 to measure the graph.
#include <pipewire/pipewire.h>
#include <pipewire/filter.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
static void *one,*two,*left,*right;
static void source(void *data, struct spa_io_position *pos) {
    unsigned n = pos->clock.duration;
    float *a = pw_filter_get_dsp_buffer(one,n);
    float *b = pw_filter_get_dsp_buffer(two,n);
    for (unsigned i=0; i<n; i++) {
        unsigned tick = (pos->clock.position+i)%48000;
        if (a) a[i] = .6f*sinf(2*M_PI*tick*110/48000);
        if (b) b[i] = tick==0 ? .4f : tick>4800 && tick<36000 ? .16f*sinf(2*M_PI*tick*196/48000) : 0;
    }
}
static void sink(void *data, struct spa_io_position *pos) {
    unsigned n = pos->clock.duration;
    float *a = pw_filter_get_dsp_buffer(left,n);
    float *b = pw_filter_get_dsp_buffer(right,n);
    static int first = -1;
    static float peak;
    static int mismatch;
    if (!a || !b) return;
    for (unsigned i=0; i<n; i++) {
        unsigned tick = (pos->clock.position+i)%48000;
        if (tick==0) { first=-1; peak=0; mismatch=0; }
        if (a[i]!=b[i]) mismatch++;
        if (fabsf(a[i])>.0001 && first<0) first=tick;
        peak=fmaxf(fabsf(a[i]),peak);
        if (tick==47999) { printf("%u %d %f %d\n",n,first,peak,mismatch); fflush(stdout); }
    }
}
static void *port(struct pw_filter *f, enum pw_direction d, const char *name) {
    return pw_filter_add_port(f,d,PW_FILTER_PORT_FLAG_MAP_BUFFERS,1,
        pw_properties_new(PW_KEY_FORMAT_DSP,"32 bit float mono audio",PW_KEY_PORT_NAME,name,NULL),NULL,0);
}
int main(void) {
    if (!getenv("PIPEWIRE_REMOTE") || strcmp(getenv("PIPEWIRE_REMOTE"),"fretboard-test")) return 1;
    pw_init(NULL,NULL);
    struct pw_main_loop *loop = pw_main_loop_new(NULL);
    static const struct pw_filter_events play = {PW_VERSION_FILTER_EVENTS,.process=source};
    static const struct pw_filter_events readout = {PW_VERSION_FILTER_EVENTS,.process=sink};
    struct pw_filter *a=pw_filter_new_simple(pw_main_loop_get_loop(loop),"fake-in",
        pw_properties_new(PW_KEY_NODE_NAME,"fake-in",PW_KEY_NODE_AUTOCONNECT,"false",PW_KEY_NODE_ALWAYS_PROCESS,"true",NULL),&play,NULL);
    struct pw_filter *b=pw_filter_new_simple(pw_main_loop_get_loop(loop),"fake-out",
        pw_properties_new(PW_KEY_NODE_NAME,"fake-out",PW_KEY_NODE_AUTOCONNECT,"false",PW_KEY_NODE_ALWAYS_PROCESS,"true",NULL),&readout,NULL);
    one=port(a,PW_DIRECTION_OUTPUT,"capture_AUX0");
    two=port(a,PW_DIRECTION_OUTPUT,"capture_AUX1");
    left=port(b,PW_DIRECTION_INPUT,"playback_AUX0");
    right=port(b,PW_DIRECTION_INPUT,"playback_AUX1");
    pw_filter_connect(a,PW_FILTER_FLAG_RT_PROCESS,NULL,0);
    pw_filter_connect(b,PW_FILTER_FLAG_RT_PROCESS,NULL,0);
    pw_main_loop_run(loop);
}
