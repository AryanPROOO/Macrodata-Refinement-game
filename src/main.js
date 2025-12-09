import './style.css';
import * as THREE from 'three';

console.log('Macrodata Refinement initialized');

import { GameManager } from './game/GameManager.js';
import { VisionController } from './vision/VisionController.js';
import { SceneController } from './scene/SceneController.js';
import { AudioController } from './audio/AudioController.js';

class App {
    constructor() {
        this.game = new GameManager();
        this.vision = new VisionController();
        this.scene = new SceneController('scene-container');
        this.audio = new AudioController();

        this.ui = {
            loading: document.getElementById('loading'),
            score: document.getElementById('score-board'),
            bins: document.getElementById('bins-overlay'),
            // Create timer element dynamically if not in HTML
        };

        // Add Level Display
        this.ui.level = document.createElement('div');
        this.ui.level.id = 'level-display';
        this.ui.level.style.position = 'absolute';
        this.ui.level.style.top = '20px';
        this.ui.level.style.left = '20px';
        this.ui.level.style.fontSize = '32px';
        this.ui.level.style.color = '#00e0ff';
        this.ui.level.style.textShadow = '0 0 10px #00e0ff';
        this.ui.level.style.background = 'rgba(0, 0, 0, 0.5)';
        this.ui.level.style.padding = '10px';
        this.ui.level.style.border = '1px solid #00e0ff';
        this.ui.level.innerText = 'LEVEL 1';
        document.getElementById('ui-layer').appendChild(this.ui.level);

        // Add timer if missing
        if (!document.getElementById('timer-display')) {
            const timer = document.createElement('div');
            timer.id = 'timer-display';
            timer.style.display = 'none';
            document.getElementById('ui-layer').appendChild(timer);
            this.ui.timer = timer;
        } else {
            this.ui.timer = document.getElementById('timer-display');
        }

        this.setupBindings();
    }

    setupBindings() {
        // Game State -> UI/Scene
        this.game.onGameStateChanged = (state) => {
            this.scene.updateGameState(state);
            this.updateUI(state);
        };

        // Vision detection -> Scene Input
        this.vision.onHandDetected = (handData) => {
            this.scene.updateHandInput(handData);
        };

        // Scene Interaction -> Game Logic / Audio
        this.scene.onObjectSelected = (id) => {
            this.audio.playGrab();
        };

        this.scene.onObjectDropped = (id, binIndex) => {
            if (binIndex !== null) {
                const success = this.game.dropParticle(id, binIndex);
                if (success) {
                    this.audio.playDrop();
                } else {
                    // Rejected (Overfull) -> Return to float
                    this.game.removeParticle(id);
                    // Optional: Play error sound?
                    // this.audio.playError();
                }
            } else {
                this.game.removeParticle(id); // Made it float
            }
        };
    }

    async init() {
        this.ui.loading.innerText = 'Initializing Vision...';
        await this.vision.init();

        this.ui.loading.innerText = 'Initializing Scene...';
        await this.scene.init();

        this.ui.loading.innerText = 'Starting Audio...';
        // Audio requires user interaction usually
        document.body.addEventListener('click', async () => {
            if (!this.audio.isInitialized) {
                await this.audio.init();
                this.audio.startAmbience();
            }
        }, { once: true });
        this.ui.loading.innerText = 'Click to Start';

        // Wait for click to actually start game logic
        document.body.addEventListener('click', () => {
            this.ui.loading.style.display = 'none';
            this.ui.score.style.display = 'block';
            if (this.ui.timer) this.ui.timer.style.display = 'block';

            this.vision.start();
            if (this.game.bins.length === 0) {
                this.game.startLevel();
            }
        }, { once: true });
    }

    updateUI(state) {
        // Update Timer
        if (this.ui.timer) {
            const min = Math.floor(state.timeRemaining / 60);
            const sec = state.timeRemaining % 60;
            this.ui.timer.innerText = `${min}:${sec.toString().padStart(2, '0')}`;
            if (state.timeRemaining <= 10) {
                this.ui.timer.style.color = 'red';
            } else {
                this.ui.timer.style.color = '#00e0ff';
            }
        }


        if (state.isLevelComplete && state.levelCompleteData) {
            this.ui.loading.style.display = 'block';
            this.ui.loading.onclick = null; // Disable click to restart during victory
            this.ui.loading.innerHTML = `
                 <span class="giant-smiley">${state.levelCompleteData.icon}</span>
                 <div class="victory-text">${state.levelCompleteData.message}</div>
             `;
        } else if (state.isGameOver) {
            this.ui.loading.style.display = 'block';
            const msg = state.gameOverMessage || 'TIME UP!';
            this.ui.loading.innerHTML = `${msg}<br>Click to Restart`;
            this.ui.loading.onclick = () => {
                this.game.startLevel();
                this.ui.loading.style.display = 'none';
                this.ui.loading.onclick = null; // Clear handler
            };
        } else {
            // Game Running
            this.ui.loading.style.display = 'none';
            this.ui.level.innerText = `LEVEL ${state.level}`;
        }

        // Update Bins
        let html = '';
        state.bins.forEach(bin => {
            const style = bin.solved ? 'color: #0f0; border-color: #0f0;' : 'color: #0ff; border-color: #0ff;';
            const completion = bin.target > 0 ? Math.round((bin.current / bin.target) * 100) : 0;
            html += `<div class="bin-card" id="bin-card-${bin.id}" style="${style}">
                BIN ${bin.id + 1} <br>
                Target: ${bin.target} <br>
                Current: ${bin.current} <br>
                Progress: ${completion}%
             </div>`;
        });

        this.ui.bins.style.display = 'flex';
        this.ui.bins.style.justifyContent = 'space-around';
        this.ui.bins.style.position = 'absolute';
        this.ui.bins.style.bottom = '20px';
        this.ui.bins.style.width = '100%';
        this.ui.bins.innerHTML = html;

        // Sync 3D Bins to UI Positions (Next Frame to allow layout)
        requestAnimationFrame(() => this.sync3DBinsToUI());
    }

    sync3DBinsToUI() {
        const coords = [];
        this.game.bins.forEach(bin => {
            const el = document.getElementById(`bin-card-${bin.id}`);
            if (el) {
                const rect = el.getBoundingClientRect();
                coords.push({
                    id: bin.id,
                    x: rect.left + rect.width / 2,
                    y: rect.top + rect.height / 2
                });
            }
        });
        if (coords.length > 0) {
            this.scene.alignBinsToUI(coords);
        }
    }
}

const app = new App();
app.init();
