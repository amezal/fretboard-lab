//! A single-note YIN estimator. The caller owns the samples and the detector.
//! No OS, audio device, allocation or browser dependency in the detector.
const SIZE: usize = 512;
const MAX_LAG: usize = 220;

#[derive(Debug, Default, Clone, Copy)]
pub struct Pitch {
    pub hz: f32,
    pub clarity: f32,
}

pub struct Detector {
    signal: [f32; SIZE],
    score: [f32; MAX_LAG + 1],
}

impl Detector {
    pub const fn new() -> Self {
        Self {
            signal: [0.; SIZE],
            score: [1.; MAX_LAG + 1],
        }
    }

    pub fn estimate(&mut self, samples: &[f32], rate: u32) -> Pitch {
        // Average groups of samples to keep the lag search near 12 kHz.
        let stride = ((rate + 6000) / 12000).max(1) as usize;
        let fs = rate as f32 / stride as f32;
        let max = (fs / 63.).ceil() as usize;
        let min = (fs / 1450.).floor() as usize;
        if samples.len() < SIZE * stride || max > MAX_LAG || min < 2 {
            return Pitch::default();
        }
        let samples = &samples[samples.len() - SIZE * stride..];
        let x = &mut self.signal;
        for (y, block) in x.iter_mut().zip(samples.chunks_exact(stride)) {
            *y = block.iter().sum::<f32>() / stride as f32;
        }

        // Compare the most recent samples against the same number at every delay.
        let mut total = 0.;
        for lag in 1..=max {
            let mut d = 0.;
            for i in max..SIZE {
                let delta = x[i] - x[i - lag];
                d += delta * delta;
            }
            total += d;
            self.score[lag] = if total > 1e-10 {
                d * lag as f32 / total
            } else {
                1.
            };
        }
        let mut period = 0.;
        let mut best = 1.;
        for i in min..max {
            let s = self.score[i];
            if period > 0. && (i - 1) as f32 * stride as f32 > period * 4.1 {
                break;
            }
            if s >= 0.23 || s >= self.score[i - 1] || s > self.score[i + 1] {
                continue;
            }
            // Refine the lag in original sample units. Remove the effect
            // of a fading envelope on the fit at longer delays.
            let difference = |lag: usize| -> f32 {
                let (mut sum, mut a, mut b) = (0., 0., 0.);
                for j in max + 1..SIZE {
                    let at = j * stride - lag;
                    let y = samples[at..at + stride].iter().sum::<f32>() / stride as f32;
                    a += x[j] * x[j];
                    b += y * y;
                    sum += (x[j] - y) * (x[j] - y);
                }
                sum - (a.sqrt() - b.sqrt()).powi(2)
            };
            let mut base = i * stride;
            let mut mid = difference(base);
            // Short periods need finer resolution to avoid octave errors.
            let step = if i >= 36 { stride } else { 1 };
            if step == 1 {
                for k in (i - 1) * stride..=(i + 1) * stride {
                    let d = difference(k);
                    if d < mid {
                        mid = d;
                        base = k;
                    }
                }
            }
            let (shift, d) = parabola(difference(base - step), mid, difference(base + step));
            let lag = base as f32 + shift * step as f32;
            let fit = d * max as f32 / total;
            // Reject the short period of a loud overtone only if the
            // longer period improves the fit by a substantial margin.
            if period == 0. || (fit + 0.0012 < best * 0.72 && lag <= period * 4.1) {
                best = fit;
                period = lag;
                if best < 0.002 {
                    break;
                }
            }
        }
        if period == 0. {
            return Pitch::default();
        }
        Pitch {
            hz: rate as f32 / period,
            clarity: (1. - best).max(0.),
        }
    }
}

fn parabola(left: f32, mid: f32, right: f32) -> (f32, f32) {
    let shift = (0.5 * (left - right) / (left + right - 2. * mid)).clamp(-0.5, 0.5);
    (shift, (mid + 0.25 * (right - left) * shift).max(0.))
}

// Tiny C-style WASM interface. Each worker owns a separate single-threaded instance.
#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::*;
    static mut INPUT: [f32; 8192] = [0.; 8192];
    static mut DETECTOR: Detector = Detector::new();
    static mut CLARITY: f32 = 0.;
    #[no_mangle]
    pub extern "C" fn input() -> *mut f32 {
        (&raw mut INPUT).cast()
    }
    #[no_mangle]
    pub extern "C" fn estimate(len: usize, rate: u32) -> f32 {
        unsafe {
            let pitch = (*(&raw mut DETECTOR)).estimate(&(&*(&raw const INPUT))[..len], rate);
            CLARITY = pitch.clarity;
            pitch.hz
        }
    }
    #[no_mangle]
    pub extern "C" fn clarity() -> f32 {
        unsafe { CLARITY }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn low_e_and_silence() {
        let mut detector = Detector::new();
        for rate in [44100, 48000] {
            let mut x = [0.; 2048];
            assert_eq!(detector.estimate(&x, rate).hz, 0.);
            for (i, value) in x.iter_mut().enumerate() {
                *value = (std::f32::consts::TAU * 82.407 * i as f32 / rate as f32).sin();
            }
            let p = detector.estimate(&x, rate);
            assert!((p.hz - 82.407).abs() < 0.1 && p.clarity > 0.95);
        }
    }
}
