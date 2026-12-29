import type { Settings } from '@/stores/settings';

type Sound = Exclude<Settings['focus']['sound'], 'none'>;

const SECONDS = 12;

/** Steady noise in three colours: white hisses, pink rustles, brown rumbles. */
function noise(context: BaseAudioContext, color: 'white' | 'pink' | 'brown') {
  const length = SECONDS * context.sampleRate;
  const fade = context.sampleRate;
  const raw = new Float32Array(length + fade);
  let [b0, b1, b2, last] = [0, 0, 0, 0];
  for (let i = 0; i < raw.length; i++) {
    const white = Math.random() * 2 - 1;
    if (color === 'white') raw[i] = white * 0.5;
    else if (color === 'pink') {
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      raw[i] = (b0 + b1 + b2 + white * 0.1848) * 0.11;
    } else {
      last = (last + 0.02 * white) / 1.02;
      raw[i] = last * 3.2;
    }
  }
  // Blend the end into the start so the loop cannot be heard.
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const blend = i < fade ? i / fade : 1;
    data[i] =
      raw[i]! * Math.sqrt(blend) +
      (i < fade ? raw[length + i]! * Math.sqrt(1 - blend) : 0);
  }
  return buffer;
}

/** Short, quiet snaps at irregular moments, as burning wood makes. */
function crackle(context: BaseAudioContext) {
  const length = SECONDS * context.sampleRate;
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let snap = 0; snap < SECONDS * 7; snap++) {
    const at = Math.floor(Math.random() * (length - 2000));
    const loud = 0.15 + Math.random() ** 3 * 0.7;
    const long = 80 + Math.random() * 900;
    for (let i = 0; i < long * 2; i++) {
      data[at + i]! += (Math.random() * 2 - 1) * loud * Math.exp((-5 * i) / long);
    }
  }
  return buffer;
}

interface Layer {
  buffer: AudioBuffer;
  type: BiquadFilterType;
  frequency: number;
  gain: number;
  /** Slowly swells and settles, this many times a second. */
  sway?: number;
}

function layersOf(sound: Sound, context: BaseAudioContext): Layer[] {
  switch (sound) {
    case 'rain':
      return [
        {
          buffer: noise(context, 'white'),
          type: 'highpass',
          frequency: 1800,
          gain: 0.16,
        },
        {
          buffer: noise(context, 'pink'),
          type: 'lowpass',
          frequency: 900,
          gain: 0.5,
          sway: 0.05,
        },
      ];
    case 'stream':
      return [
        {
          buffer: noise(context, 'pink'),
          type: 'bandpass',
          frequency: 620,
          gain: 1,
          sway: 0.13,
        },
        {
          buffer: noise(context, 'white'),
          type: 'bandpass',
          frequency: 2400,
          gain: 0.12,
          sway: 0.21,
        },
      ];
    case 'fire':
      return [
        {
          buffer: noise(context, 'brown'),
          type: 'lowpass',
          frequency: 320,
          gain: 0.8,
          sway: 0.09,
        },
        { buffer: crackle(context), type: 'highpass', frequency: 1000, gain: 0.5 },
      ];
    case 'hush':
      return [
        { buffer: noise(context, 'brown'), type: 'lowpass', frequency: 500, gain: 1 },
      ];
  }
}

/** Plays one background sound at a time. Everything is generated; nothing is downloaded. */
export class Soundscape {
  #context: AudioContext | null = null;
  #output: GainNode | null = null;
  #sources: AudioScheduledSourceNode[] = [];
  #playing: Sound | null = null;

  play(sound: Settings['focus']['sound'], volume: number) {
    if (sound === 'none') return this.stop();
    if (this.#playing !== sound) {
      this.stop();
      this.#start(sound);
    }
    const context = this.#context!;
    // Loudness is heard roughly as the square of the slider's position.
    this.#output!.gain.setTargetAtTime(volume ** 2, context.currentTime, 0.3);
  }

  #start(sound: Sound) {
    const context = (this.#context ??= new AudioContext());
    void context.resume();
    const output = context.createGain();
    output.gain.value = 0;
    output.connect(context.destination);
    this.#output = output;
    this.#playing = sound;
    for (const { buffer, type, frequency, gain, sway } of layersOf(sound, context)) {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      const level = context.createGain();
      level.gain.value = gain;
      source.connect(filter).connect(level).connect(output);
      source.start();
      this.#sources.push(source);
      if (sway) {
        const wave = context.createOscillator();
        wave.frequency.value = sway;
        const depth = context.createGain();
        depth.gain.value = gain * 0.3;
        wave.connect(depth).connect(level.gain);
        wave.start();
        this.#sources.push(wave);
      }
    }
  }

  stop() {
    const { currentTime = 0 } = this.#context ?? {};
    this.#output?.gain.setTargetAtTime(0, currentTime, 0.15);
    for (const source of this.#sources) source.stop(currentTime + 0.8);
    this.#sources = [];
    this.#output = null;
    this.#playing = null;
  }

  close() {
    this.stop();
    void this.#context?.close();
    this.#context = null;
  }
}
