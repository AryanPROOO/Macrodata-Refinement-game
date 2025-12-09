export class GameManager {
    constructor() {
        this.bins = [];
        this.particles = [];
        this.score = 0;
        this.level = 1;
        this.onGameStateChanged = null; // Callback for UI/Scene updates

        // Configuration
        this.NUM_BINS = 5;
        this.MIN_PARTS = 4;
        this.MAX_PARTS = 7;
        this.MAX_TARGET = 99; // "less than 100"

        this.quotes = [
            { msg: "You are next to Einstein!", icon: "😎" },
            { msg: "Mathematical Wizardry!", icon: "🧙‍♂️" },
            { msg: "Pure Genius!", icon: "✨" },
            { msg: "Unstoppable!", icon: "🚀" },
            { msg: "Brain Power Overload!", icon: "🧠" }
        ];

        // Timer
        this.timeRemaining = 60;
        this.MAX_TIME = 30; // 30 seconds per level
        this.timerInterval = null;
        this.isGameOver = false;
        this.gameOverMessage = null;
    }

    startLevel() {
        this.bins = [];
        this.particles = [];
        this.isGameOver = false;
        this.gameOverMessage = null;
        this.isLevelComplete = false;
        this.levelCompleteData = null;
        this.isLevelComplete = false;
        this.levelCompleteData = null;

        // Progressive Difficulty
        // Level 1: 10-30
        // Level 2: 30-60
        // Level 3+: 60-99
        let minT = 10;
        let maxT = 30;
        if (this.level === 2) {
            minT = 30;
            maxT = 60;
        } else if (this.level >= 3) {
            minT = 60;
            maxT = 99;
        }

        // Timer: 60s base + 30s per additional level
        // Level 1: 60s, Level 2: 90s, etc.
        this.MAX_TIME = 60 + (this.level - 1) * 30;
        this.timeRemaining = this.MAX_TIME;
        this.startTimer();

        for (let i = 0; i < this.NUM_BINS; i++) {
            const target = Math.floor(Math.random() * (maxT - minT)) + minT;
            const parts = this.generatePartition(target);

            this.bins.push({
                id: i,
                target: target,
                current: 0,
                count: 0,
                solved: false,
                requiredCountRange: [this.MIN_PARTS, this.MAX_PARTS]
            });

            parts.forEach(val => {
                this.particles.push({
                    id: crypto.randomUUID(),
                    value: val,
                    binIndex: null
                });
            });
        }

        // Add Distractors (Confusion)
        // Fill the remaining grid slots exactly
        // Grid: 14 cols x 6 rows = 84 slots
        const MAX_SLOTS = 84;
        const currentCount = this.particles.length;
        const numDistractors = Math.max(0, MAX_SLOTS - currentCount);

        for (let j = 0; j < numDistractors; j++) {
            this.particles.push({
                id: crypto.randomUUID(),
                value: Math.floor(Math.random() * 15) + 1, // Smallish numbers
                binIndex: null
            });
        }

        // Shuffle particles
        this.particles.sort(() => Math.random() - 0.5);

        this.notifyChange();
    }

    generatePartition(target) {
        // Generate 'count' numbers that sum to 'target'
        const count = Math.floor(Math.random() * (this.MAX_PARTS - this.MIN_PARTS + 1)) + this.MIN_PARTS;

        // "Cut the stick" method
        // We need 'count' numbers. We pick 'count-1' cut points.
        // Range 1 to target-1.

        if (target < count) {
            // Fallback if target is too small (shouldn't happen with min target 10)
            return Array(count).fill(0).map((_, i) => i < target ? 1 : 0);
        }

        const cuts = new Set();
        while (cuts.size < count - 1) {
            cuts.add(Math.floor(Math.random() * (target - 1)) + 1);
        }

        const sortedCuts = Array.from(cuts).sort((a, b) => a - b);
        const parts = [];
        let prev = 0;

        for (let cut of sortedCuts) {
            parts.push(cut - prev);
            prev = cut;
        }
        parts.push(target - prev);

        return parts;
    }

    checkBin(binIndex) {
        const bin = this.bins[binIndex];
        if (!bin) return;

        // Recalculate based on particles in bin
        const inBin = this.particles.filter(p => p.binIndex === binIndex);
        const sum = inBin.reduce((a, b) => a + b.value, 0);
        const count = inBin.length;

        bin.current = sum;
        bin.count = count;

        // Simplified Win Condition: Just check if sum matches target
        // We removed the requirement for specific count range to ensure smiley shows up when target is hit.
        if (sum === bin.target) {
            bin.solved = true;
        } else {
            bin.solved = false;
        }

        // Win Condition:
        // User logic: "agar teen dustbin fill ho jaati h toh wahi se next level mtt jao" (Don't go next check immediately if 3 filled)
        // "3 dustbin minimum rakho taaki user eligible ho paaye" (Keep 3 min to be eligible)
        // "agar time bacha h toh saare dustbin bharne do" (If time left, let them fill all)
        // So we ONLY advance automatically if ALL 5 are filled (perfect score).
        // Otherwise we wait for timer.

        const solvedCount = this.bins.filter(b => b.solved).length;
        if (solvedCount === this.NUM_BINS) {
            // All bins filled! Level Complete!
            this.stopTimer();
            this.isLevelComplete = true;

            // Random quote
            const pick = this.quotes[Math.floor(Math.random() * this.quotes.length)];

            this.levelCompleteData = {
                message: `Great! ${pick.msg}`,
                icon: pick.icon
            };
            this.notifyChange();

            // Wait a moment then next level
            setTimeout(() => {
                this.level++;
                this.startLevel();
            }, 4000);
        } else {
            this.notifyChange();
        }
    }

    // Called when user drops a particle into a bin
    dropParticle(particleId, binIndex) {
        const p = this.particles.find(part => part.id === particleId);
        if (!p) return false;

        const bin = this.bins[binIndex];
        if (!bin) return false;

        // Check if adding this particle exceeds target
        // Calculate current sum excluding this particle (in case it was already in bin? No, drop implies it was floating or moving)
        // If it was already in THIS bin, no change.
        if (p.binIndex === binIndex) return true;

        // Current sum of BIN + new value
        // Note: bin.current is derived in checkBin, but let's calculate freshly or trust state
        const potentialSum = bin.current + p.value;

        if (potentialSum > bin.target) {
            // Reject
            return false;
        }

        // Accept
        p.binIndex = binIndex;
        this.checkBin(binIndex);
        this.notifyChange();
        return true;
    }

    // Called when user removes a particle from a bin
    removeParticle(particleId) {
        const p = this.particles.find(part => part.id === particleId);
        if (!p) return;

        const oldBinIndex = p.binIndex;
        p.binIndex = null;

        if (oldBinIndex !== null) {
            this.checkBin(oldBinIndex);
        }
        this.notifyChange();
    }

    startTimer() {
        this.stopTimer();
        this.timerInterval = setInterval(() => {
            if (this.isGameOver) return;

            this.timeRemaining--;
            this.notifyChange(); // Notify UI to update timer

            if (this.timeRemaining <= 0) {
                this.handleTimeout();
            }
        }, 1000);
    }

    stopTimer() {
        if (this.timerInterval) {
            clearInterval(this.timerInterval);
            this.timerInterval = null;
        }
    }

    handleTimeout() {
        this.stopTimer();

        const solvedCount = this.bins.filter(b => b.solved).length;
        // User logic: "agar nhi toh show 'better luck next time'" (if not 3 filled, show fail message)
        // If 3 or more filled, they remain eligible for next level.

        if (solvedCount >= 3) {
            // Eligible for next level
            // Maybe a small delay before starting next level to let them realize?
            // Or just start immediately as per "eligible ho paaye next level ke liye"
            // Let's verify by just calling startLevel after a brief pause so it's not jarring.
            setTimeout(() => {
                this.level++;
                this.startLevel();
            }, 1000);
        } else {
            this.isGameOver = true;
            this.gameOverMessage = "Better luck next time";
            console.log("Time's up! Failed to reach quota.");
            this.notifyChange();
        }
    }

    notifyChange() {
        if (this.onGameStateChanged) {
            this.onGameStateChanged({
                bins: this.bins,
                particles: this.particles,
                level: this.level,
                timeRemaining: this.timeRemaining,
                timeRemaining: this.timeRemaining,
                isGameOver: this.isGameOver,
                gameOverMessage: this.gameOverMessage,
                isLevelComplete: this.isLevelComplete,
                levelCompleteData: this.levelCompleteData
            });
        }
    }
}
