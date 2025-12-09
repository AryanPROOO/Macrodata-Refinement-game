import * as Tone from 'tone';

export class AudioController {
    constructor() {
        this.synth = null;
        this.ambience = null;
        this.isInitialized = false;
    }

    async init() {
        await Tone.start();

        // Simple synth for UI sounds
        this.synth = new Tone.PolySynth(Tone.Synth).toDestination();
        this.synth.set({
            oscillator: { type: "triangle" },
            envelope: { attack: 0.01, decay: 0.1, sustain: 0.1, release: 1 }
        });

        // Ambience (low drone)
        this.ambience = new Tone.Oscillator(50, "sine").toDestination();
        this.ambience.volume.value = -20;

        this.isInitialized = true;
    }

    startAmbience() {
        if (!this.isInitialized) return;
        this.ambience.start();
    }

    stopAmbience() {
        if (!this.isInitialized) return;
        this.ambience.stop();
    }

    playGrab() {
        if (!this.isInitialized) return;
        this.synth.triggerAttackRelease("C5", "32n");
    }

    playDrop() {
        if (!this.isInitialized) return;
        this.synth.triggerAttackRelease("G4", "32n");
    }

    playBinComplete() {
        if (!this.isInitialized) return;
        this.synth.triggerAttackRelease(["C4", "E4", "G4"], "8n");
    }

    playWin() {
        if (!this.isInitialized) return;
        this.synth.triggerAttackRelease(["C4", "E4", "G4", "C5"], "1n");
    }
}
