// The audio callback never touches stdio. Send measurements, never audio,
// over the local control pipe. The browser applies the same note gate.
#[path = "../core/lib.rs"]
mod pitch;
use std::{
    env,
    ffi::{c_char, CString},
    io::{self, BufRead},
    process, thread,
    time::Duration,
};

extern "C" {
    fn run_driver(kind: *const c_char, device: *const c_char, period: u32) -> i32;
    fn take_block(block: *mut f32) -> i32;
    fn controls(drive: u32, tone: u32, level: u32);
}

fn analyze() {
    let mut detector = pitch::Detector::new();
    let mut block = [0f32; 512];
    let mut window = [0f32; 2048];
    loop {
        let frames = unsafe { take_block(block.as_mut_ptr()) };
        if frames == 0 {
            thread::sleep(Duration::from_millis(2));
            continue;
        }
        window.copy_within(512.., 0);
        window[1536..].copy_from_slice(&block);
        let peak = block.iter().map(|x| x.abs()).fold(0f32, f32::max);
        let rms = (block.iter().map(|x| x * x).sum::<f32>() / 512.).sqrt();
        let p = detector.estimate(&window, 48000);
        println!("[{frames},{peak},{rms},{},{}]", p.hz, p.clarity);
    }
}

fn main() {
    let args: Vec<_> = env::args().collect();
    if args.len() != 4 {
        process::exit(1);
    }
    let kind = CString::new(args[1].as_str()).unwrap();
    let device = CString::new(args[2].as_str()).unwrap();
    let period = args[3].parse().unwrap_or(0);
    thread::spawn(|| {
        for line in io::stdin().lock().lines().map_while(Result::ok) {
            let values: Vec<u32> = line
                .split_whitespace()
                .filter_map(|v| v.parse().ok())
                .collect();
            if values.len() == 3 && values.iter().all(|v| *v <= 100) {
                unsafe {
                    controls(values[0], values[1], values[2]);
                }
            }
        }
        process::exit(0);
    });
    thread::spawn(analyze);
    process::exit(unsafe { run_driver(kind.as_ptr(), device.as_ptr(), period) });
}
