import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// jsdom has no Web Audio, so a minimal AudioContext stands in at the browser boundary;
// it records which notes start, which is what a listener would hear.
class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  state: "suspended" | "running" = "suspended";
  currentTime = 0;
  destination = {};
  started: number[] = [];

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  resume(): Promise<void> {
    this.state = "running";
    return Promise.resolve();
  }

  createGain() {
    const param = {
      setValueAtTime() {},
      linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {},
    };
    return { gain: param, connect: (next: unknown) => next };
  }

  createOscillator() {
    const oscillator = {
      type: "",
      frequency: { value: 0 },
      connect: (next: unknown) => next,
      start: () => this.started.push(oscillator.frequency.value),
      stop() {},
    };
    return oscillator;
  }
}

// The module keeps one AudioContext and the on/off switch, so each test loads it fresh.
async function loadSound() {
  vi.resetModules();
  return import("./sound");
}

beforeEach(() => {
  FakeAudioContext.instances = [];
  vi.stubGlobal("AudioContext", FakeAudioContext);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sounds (FR-NOT-4)", () => {
  it("play nothing until the user has interacted with the page", async () => {
    const sound = await loadSound();
    sound.playSound("job_done");
    expect(FakeAudioContext.instances).toHaveLength(0);
  });

  it("are on by default: the job-done pair and the High-flag triple", async () => {
    const sound = await loadSound();
    expect(sound.isSoundEnabled()).toBe(true);
    sound.primeAudio();
    await Promise.resolve();
    const [context] = FakeAudioContext.instances;

    sound.playSound("job_done");
    expect(context.started).toEqual([660, 880]);
    sound.playSound("high_flag");
    expect(context.started.slice(2)).toEqual([988, 988, 1319]);
  });

  it("stay silent once the user switches them off, and play again when switched back on", async () => {
    const sound = await loadSound();
    sound.primeAudio();
    await Promise.resolve();
    const [context] = FakeAudioContext.instances;
    const heard = vi.fn();
    sound.subscribeSound(heard);

    sound.setSoundEnabled(false);
    expect(heard).toHaveBeenCalledTimes(1);
    sound.playSound("high_flag");
    expect(context.started).toEqual([]);

    sound.setSoundEnabled(true);
    sound.playSound("high_flag");
    expect(context.started).toHaveLength(3);
  });
});
