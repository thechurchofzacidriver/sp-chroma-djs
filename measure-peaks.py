#!/usr/bin/env python3
"""Offline peak and Drive-curve verification script for SP-CHROMA DJS."""
import math

LIMITER_CEIL = 10.0 ** (-1.0 / 20.0)  # -1.0 dBFS (~0.89125)

def make_drive_curve(amt):
    a = max(0.0, min(1.0, amt))
    n = 1024
    if a <= 0.005:
        return [(i * 2.0 / (n - 1)) - 1.0 for i in range(n)]
    k = 1.0 + a * 5.0
    norm = 1.0 / math.tanh(k)
    dry_mix = 1.0 - a * 0.55
    wet_mix = a * 0.55
    out = []
    for i in range(n):
        x = (i * 2.0 / (n - 1)) - 1.0
        sat = (math.tanh(x * k) / k) * (1.0 + a * 0.42)
        shaped = max(-1.0, min(1.0, sat * norm * k * 0.72))
        out.append(max(-1.0, min(1.0, x * dry_mix + shaped * wet_mix)))
    return out

def main():
    print("=== SP-CHROMA DJS Drive Curve Check ===")
    for amt in (0.0, 0.22, 0.35, 0.50):
        c = make_drive_curve(amt)
        y = c[int((0.1 + 1.0) * 0.5 * (len(c) - 1))]
        db = 20.0 * math.log10(abs(y) / 0.1)
        print(f"Drive {amt:.2f}: quiet(0.1) -> {y:.4f} ({db:+.2f} dB), max={max(abs(v) for v in c):.4f}")

    print("\n=== Look-Ahead Brickwall Limiter Check (-1.0 dBFS) ===")
    sr = 44100
    rel = math.exp(-1.0 / (sr * 0.095))
    for name, pk in [("Disco", 1.69), ("Trap", 1.86), ("Burial", 1.46)]:
        g, out_pk = 1.0, 0.0
        for i in range(sr):
            x = pk * math.sin(2 * math.pi * 120 * i / sr)
            tgt = (LIMITER_CEIL / abs(x)) if abs(x) > LIMITER_CEIL else 1.0
            g = tgt if tgt < g else (g * rel + tgt * (1 - rel))
            y = max(-LIMITER_CEIL, min(LIMITER_CEIL, x * g))
            out_pk = max(out_pk, abs(y))
        print(f"{name:7s}: input={pk:.2f} -> out={out_pk:.5f} ({20*math.log10(out_pk):.2f} dBFS)")

if __name__ == "__main__":
    main()
