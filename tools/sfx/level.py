"""How loud a clip is made (dev tool): the same for all of them, as a tablet's speaker gives it (process.py, engines.py)"""
import subprocess, numpy as np
SR, TARGET = 48000, -26.0  # TARGET: weighted dBFS
def ff(x, af):  # run a float mono signal through an ffmpeg audio filter chain
    return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', af, '-f', 'f32le', '-'],
                                        input=x.astype(np.float32).tobytes(), capture_output=True, check=True).stdout, np.float32).astype(np.float64)
WEIGHT = 'highpass=f=250:p=2,highshelf=f=1500:g=4'  # same weighting as Audio.level(): what a tablet speaker lets through, presence-weighted
def match_loudness(x):
    # Level-match on speaker-weighted loudness, not raw RMS: bass-heavy clips would otherwise vanish on a tablet.
    # If that pushes peaks too high, shelve off bass (inaudible on tablets anyway) until it fits.
    for cut in (0, -4, -8, -12, -16):
        y = ff(x, f'lowshelf=f=220:g={cut}') if cut else x
        w = ff(y, WEIGHT); g = 10 ** (TARGET / 20) / max(np.sqrt(np.mean(w ** 2)), 1e-9)
        if np.max(np.abs(y)) * g < 0.89: break
    return np.clip(y * g, -0.99, 0.99).astype(np.float32)
