"""Voz de Bobul: una petición JSON por línea en stdin, una respuesta por línea en stdout.

Devuelve el audio (PCM de 16 bits en base64) y cuánto dura cada sonido, que es lo que mueve la boca.

Con una voz de Apple instalada (argumentos 2 y 3) habla ella, pero Apple no dice cuándo suena cada
sonido. Entonces Piper dice la misma frase para sí, con sus tiempos conocidos, y se busca qué instante
de una corresponde a qué instante de la otra (alineación dinámica, DTW).
"""
import base64
import json
import subprocess
import sys

import numpy as np
from piper_tts import PiperVoice, SynthesisConfig

# Medido contra el audio (24-dic-2026): cada sonido se oye 60 ms antes de lo que dice el modelo, igual
# en toda la frase y a cualquier ritmo. Sin esto la boca va atrasada.
ADELANTO = 0.06
PASO = 0.01


def alinear(tiempos):
    """Quita el desfase al silencio inicial y lo suma al final: la duración total no cambia."""
    falta = ADELANTO
    for t in tiempos:
        quita = min(falta, t[1])
        t[1] -= quita
        falta -= quita
    if tiempos:
        tiempos[-1][1] += ADELANTO - falta
    return tiempos


def rasgos(x, hz):
    """Timbre y fuerza cada 10 ms, normalizados para que no importe de quién es la voz."""
    salto, n = int(hz * PASO), 512
    x = np.pad(x, (n // 2, n))
    cuadros = np.lib.stride_tricks.sliding_window_view(x, n)[::salto] * np.hanning(n)
    f = np.abs(np.fft.rfft(cuadros)) ** 2
    mel = lambda h: 2595 * np.log10(1 + h / 700)
    bordes = 700 * (10 ** (np.linspace(mel(80), mel(7600), 28) / 2595) - 1)
    eje = np.fft.rfftfreq(n, 1 / hz)
    banco = np.array([np.clip(np.minimum((eje - a) / (b - a), (c - eje) / (c - b)), 0, None) for a, b, c in zip(bordes, bordes[1:], bordes[2:])])
    m = np.log(f @ banco.T + 1e-6)
    k = np.arange(26)
    c = m @ np.array([np.cos(np.pi * i * (k + 0.5) / 26) for i in range(13)]).T
    c = (c - c.mean(0)) / (c.std(0) + 1e-6)
    c[:, 0] *= 2.5  # la fuerza separa vocales de cierres
    return np.hstack([c, np.gradient(c, axis=0) * 1.5])


def camino(a, b):
    """Para cada cuadro de `a`, el cuadro de `b` que le corresponde. Avanza por diagonales (rápido en numpy)."""
    na, nb = len(a), len(b)
    d = np.sqrt(np.maximum((a**2).sum(1)[:, None] + (b**2).sum(1)[None] - 2 * a @ b.T, 0))
    g = np.full((na + 1, nb + 1), np.inf)
    g[0, 0] = 0
    for s in range(2, na + nb + 1):
        i = np.arange(max(1, s - nb), min(na, s - 1) + 1)
        j = s - i
        c = d[i - 1, j - 1]
        g[i, j] = np.minimum(g[i - 1, j - 1] + c, np.minimum(g[i - 1, j], g[i, j - 1]) + c * 1.3)
    i, j, lleva = na, nb, [[] for _ in range(na)]
    while i > 0 and j > 0:
        lleva[i - 1].append(j - 1)
        o = np.argmin([g[i - 1, j - 1], g[i - 1, j], g[i, j - 1]])
        i, j = (i - 1, j - 1) if o == 0 else (i - 1, j) if o == 1 else (i, j - 1)
    return np.maximum.accumulate([np.mean(x) if x else 0 for x in lleva])


def pasar(sonidos, guia, hz_guia, voz, hz_voz):
    m = camino(rasgos(guia, hz_guia), rasgos(voz, hz_voz))
    fin = len(voz) / hz_voz
    t, antes, out = 0.0, 0.0, []
    for k, (s, d) in enumerate(sonidos):
        t += d
        ahora = fin if k == len(sonidos) - 1 else min(fin, float(np.interp(t / PASO, np.arange(len(m)), m)) * PASO)
        ahora = max(antes, ahora)
        out.append([s, ahora - antes])
        antes = ahora
    return out


class Voz:
    def __init__(self, modelo, apple=None, quien=None):
        self.piper = PiperVoice.load(modelo)
        self.ritmo = SynthesisConfig(length_scale=1.12)  # un poco más despacio: son niños
        self.apple = subprocess.Popen([apple, quien, "0.46"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) if quien else None

    def decir(self, texto):
        trozos, sonidos, hz = [], [], 22050
        for t in self.piper.synthesize(texto, syn_config=self.ritmo, include_alignments=True):
            hz = t.sample_rate
            trozos.append(np.frombuffer(t.audio_int16_bytes, np.int16))
            sonidos += alinear([[a.phoneme, a.num_samples / hz] for a in t.phoneme_alignments or []])
        audio = np.concatenate(trozos) if trozos else np.zeros(1, np.int16)
        if self.apple:
            self.apple.stdin.write(json.dumps({"texto": texto}) + "\n")
            self.apple.stdin.flush()
            r = json.loads(self.apple.stdout.readline())
            suya = np.frombuffer(base64.b64decode(r["audio"]), np.int16)
            if len(suya) > r["hz"] * 0.1:
                sonidos = pasar(sonidos, audio / 32768, hz, suya / 32768, r["hz"])
                audio, hz = suya, r["hz"]
        return hz, [[s, round(d, 4)] for s, d in sonidos], audio


if __name__ == "__main__":
    voz = Voz(*sys.argv[1:4])
    for linea in sys.stdin:
        pedido = json.loads(linea)
        try:
            hz, sonidos, audio = voz.decir(pedido["texto"])
            res = {"id": pedido["id"], "hz": hz, "sounds": sonidos, "audio": base64.b64encode(audio.tobytes()).decode()}
        except Exception as e:  # la frase falla, el proceso sigue
            res = {"id": pedido["id"], "error": str(e)}
        print(json.dumps(res), flush=True)
