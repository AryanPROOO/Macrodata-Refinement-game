import * as THREE from 'three';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';

export class SceneController {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();

        this.bins = []; // Array of meshes representing bins
        this.particles = new Map(); // Map id -> mesh

        this.font = null;
        this.onObjectSelected = null; // Callback(particleId)
        this.onObjectDropped = null; // Callback(particleId, binId)

        this.onObjectDropped = null; // Callback(particleId, binId)

        // Hand State Management
        // Map<HandID, { draggedParticleId: string|null, isDragging: boolean }>
        this.handStates = new Map();

        // Cursors
        // Map<HandID, Mesh>
        this.cursors = new Map();

        // Physics
        this.clock = new THREE.Clock();
        this.stiffness = 300; // High stiffness for snap
        this.damping = 12;    // Low damping for bounce

        // Grid Configuration
        // Fit within width ~45 and height ~25 (above bins)
        this.gridParams = {
            cols: 14, // 14 * 3.0 = 42 width
            rows: 6,  // 6 * 3.0 = 18 height (End Y = 13 - 18 = -5)
            spacingX: 3.0,
            spacingY: 3.0, // Square cells
            startY: 13.0,  // Start Y
            // startX calculated dynamically
        };
        this.gridParams.startX = -((this.gridParams.cols - 1) * this.gridParams.spacingX) / 2;
    }

    async init() {
        // Scene
        this.scene = new THREE.Scene();
        // this.scene.background = new THREE.Color(0x000000); // Removed for transparency
        // Fog might need adjustment or removal if we want transparency
        // this.scene.fog = new THREE.FogExp2(0x000000, 0.02);

        // Camera
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
        this.camera.position.z = 20;

        // Renderer
        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); // Alpha true
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setClearColor(0x000000, 0); // Transparent
        this.container.appendChild(this.renderer.domElement);

        // Lights
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
        this.scene.add(ambientLight);

        const pointLight = new THREE.PointLight(0x00e0ff, 1, 100);
        pointLight.position.set(10, 10, 10);
        this.scene.add(pointLight);

        // Cursor Template (We clone this)
        const cursorGeo = new THREE.SphereGeometry(0.5, 16, 16);
        const cursorMat = new THREE.MeshBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0.8 });
        this.cursorTemplate = new THREE.Mesh(cursorGeo, cursorMat);
        // this.scene.add(this.cursorMesh); // Managed dynamically now

        // Note: We removed FontLoader as we will use CanvasTexture for numbers
        // const loader = new FontLoader();
        // // Use a standard font from three examples or a local one. 
        // // We'll try to load a font from CDN or reliable source.
        // // Helvetiker is usually available in examples.
        // // We need to fetch it.
        // try {
        //     this.font = await new Promise((resolve, reject) => {
        //         loader.load('https://threejs.org/examples/fonts/helvetiker_regular.typeface.json', resolve, undefined, reject);
        //     });
        // } catch (e) {
        //     console.error("Failed to load font", e);
        // }

        this.animate();
        window.addEventListener('resize', () => this.onWindowResize(), false);
    }

    // Helper to create number sprite
    createNumberSprite(number) {
        const canvas = document.createElement('canvas');
        canvas.width = 128; // Higher res
        canvas.height = 128;
        const ctx = canvas.getContext('2d');

        // Glow effect
        ctx.shadowColor = "#00e0ff";
        ctx.shadowBlur = 20;
        ctx.fillStyle = "#00e0ff";
        ctx.font = "bold 80px Courier New"; // Severance font style
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(number, 64, 64);

        const texture = new THREE.CanvasTexture(canvas);
        const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
        const sprite = new THREE.Sprite(material);
        sprite.scale.set(2.5, 2.5, 1); // Scale to fit in 3.0 grid
        sprite.userData.velocity = new THREE.Vector3(0, 0, 0); // Init velocity
        return sprite;
    }

    onWindowResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }

    updateGameState(gameState) {
        // Sync Bins
        this.syncBins(gameState.bins);
        // Sync Particles
        this.syncParticles(gameState.particles);
    }

    alignBinsToUI(screenCoords) {
        if (!this.camera || !this.bins.length) return;

        screenCoords.forEach(pos => {
            const binGroup = this.bins[pos.id];
            if (binGroup) {
                // Determine 3D X from Screen X
                // We assume Bins are at a fixed World Z (0 or near 0)?
                // Actually they are at Z=0.

                // Unproject logic:
                // NDC X
                const ndcX = (pos.x / window.innerWidth) * 2 - 1;
                // NDC Y not used for X-alignment necessarily, but useful for full positioning
                // const ndcY = -(pos.y / window.innerHeight) * 2 + 1;

                // Create a vector at Z=0 (projected? no, in NDC).
                // Screen point to World ray.
                const vector = new THREE.Vector3(ndcX, 0, 0.5); // Z=0.5
                vector.unproject(this.camera);
                const dir = vector.sub(this.camera.position).normalize();
                const distance = -this.camera.position.z / dir.z; // Intersection with Z=0 plane
                const targetPos = this.camera.position.clone().add(dir.multiplyScalar(distance));

                // Align X
                binGroup.position.x = targetPos.x;
                // Keep Y fixed at -8 as originally designed?
                // User said "wahi pe rakho" (place it there). 
                // Maybe match Y too?
                // UI is at bottom. Y would be quite low.
                // Let's try to match X perfectly, and keep Y reasonable (-8 is good for bottom).
            }
        });
    }

    syncBins(binsData) {
        // If bins not created, create them
        if (this.bins.length === 0) {
            const width = 20;
            const startX = -width / 2 + (width / binsData.length) / 2;
            const binSpacing = 4.5;

            binsData.forEach((bin, i) => {
                // Bucket Group
                const bucketGroup = new THREE.Group();

                // Body (Open Cylinder)
                // Radius top 1.5, bottom 1.2, height 3.5
                const geometry = new THREE.CylinderGeometry(1.5, 1.2, 3.5, 32, 1, true);
                const material = new THREE.MeshPhysicalMaterial({
                    color: 0x003344,
                    transparent: true,
                    opacity: 0.8,
                    roughness: 0.2,
                    metalness: 0.6,
                    side: THREE.DoubleSide
                });
                const body = new THREE.Mesh(geometry, material);

                // Bottom (Circle)
                const bottomGeo = new THREE.CircleGeometry(1.2, 32);
                const bottom = new THREE.Mesh(bottomGeo, material);
                bottom.rotation.x = -Math.PI / 2;
                bottom.position.y = -1.75; // Half height

                // Rim (Torus)
                const rimGeo = new THREE.TorusGeometry(1.5, 0.1, 16, 32);
                const rimMat = new THREE.MeshStandardMaterial({ color: 0x00e0ff, roughness: 0.4, metalness: 0.8 });
                const rim = new THREE.Mesh(rimGeo, rimMat);
                rim.rotation.x = Math.PI / 2;
                rim.position.y = 1.75; // Top

                bucketGroup.add(body);
                bucketGroup.add(bottom);
                bucketGroup.add(rim);

                // Position at bottom
                const x = -9 + (i * binSpacing);
                bucketGroup.position.set(x, -8, 0);

                // Add userData to group (or handle raycasting on children?)
                // Raycaster intersects objects. We should add userData to children or use a bbox.
                // Simplest: Add invisible HitBox for interaction
                const hitBoxGeo = new THREE.CylinderGeometry(1.6, 1.3, 3.6, 16);
                const hitBoxMat = new THREE.MeshBasicMaterial({ visible: false });
                const hitBox = new THREE.Mesh(hitBoxGeo, hitBoxMat);
                hitBox.userData = { isBin: true, id: bin.id };
                bucketGroup.add(hitBox);

                // Smiley Face Sprite (Hidden initially)
                const smiley = this.createSmileySprite();
                smiley.position.set(0, 3.5, 0);
                smiley.visible = false;
                bucketGroup.add(smiley);

                this.scene.add(bucketGroup);
                this.bins.push(bucketGroup);
            });

            // Custom Grid
            this.createCustomGrid();
        }

        // Update bin visuals
        binsData.forEach((binData, i) => {
            const group = this.bins[i];
            const rim = group.children[2];
            const body = group.children[0];
            const smiley = group.children[4]; // 0:Body, 1:Bottom, 2:Rim, 3:HitBox, 4:Smiley

            if (binData.solved) {
                rim.material.color.setHex(0x00ff00);
                body.material.color.setHex(0x005500);
                if (smiley) smiley.visible = true;
            } else {
                rim.material.color.setHex(0x00e0ff);
                body.material.color.setHex(0x003344);
                if (smiley) smiley.visible = false;
            }
        });
    }

    createSmileySprite() {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = "#FFFF00"; // Yellow face
        ctx.beginPath();
        ctx.arc(64, 64, 50, 0, Math.PI * 2, true);
        ctx.fill();

        ctx.fillStyle = "#000000"; // Eyes
        ctx.beginPath();
        ctx.arc(44, 44, 8, 0, Math.PI * 2, true);
        ctx.arc(84, 44, 8, 0, Math.PI * 2, true);
        ctx.fill();

        ctx.strokeStyle = "#000000"; // Mouth
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(64, 64, 30, 0, Math.PI, false);
        ctx.stroke();

        const texture = new THREE.CanvasTexture(canvas);
        const material = new THREE.SpriteMaterial({ map: texture });
        const sprite = new THREE.Sprite(material);
        sprite.scale.set(3, 3, 1);
        return sprite;
    }

    createCustomGrid() {
        // Draw lines for the grid
        const { cols, rows, spacingX, spacingY, startX, startY } = this.gridParams;
        const material = new THREE.LineBasicMaterial({ color: 0x005577 });
        const points = [];

        // Half-width/height offsets to center cells
        const hx = spacingX / 2;
        const hy = spacingY / 2;

        // Vertical Lines
        // Draw cols + 1 lines
        for (let i = 0; i <= cols; i++) {
            const x = startX + i * spacingX - hx;
            const topY = startY + hy;
            const bottomY = startY - (rows * spacingY) + hy; // rows downwards

            points.push(new THREE.Vector3(x, topY, -1));
            points.push(new THREE.Vector3(x, bottomY, -1));
        }

        // Horizontal Lines
        // Draw rows + 1 lines
        for (let i = 0; i <= rows; i++) {
            const y = startY - i * spacingY + hy;
            const leftX = startX - hx;
            const rightX = startX + (cols * spacingX) - hx;

            points.push(new THREE.Vector3(leftX, y, -1));
            points.push(new THREE.Vector3(rightX, y, -1));
        }

        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const gridLines = new THREE.LineSegments(geometry, material);
        this.scene.add(gridLines);
    }

    syncParticles(particlesData) {
        const currentIds = new Set(particlesData.map(p => p.id));
        for (const [id, sprite] of this.particles) {
            if (!currentIds.has(id)) {
                this.scene.remove(sprite);
                this.particles.delete(id);
            }
        }

        const { cols, spacingX, spacingY, startX, startY } = this.gridParams;

        particlesData.forEach((p, index) => {
            let sprite = this.particles.get(p.id);
            if (!sprite) {
                sprite = this.createNumberSprite(p.value);

                // Grid Position Logic
                const gridIndex = index; // Use simple index mapping
                const col = gridIndex % cols;
                const row = Math.floor(gridIndex / cols);

                const tx = startX + col * spacingX;
                // spacingY is positive size in params, needs negative direction for row
                const ty = startY - row * spacingY;

                sprite.position.set(tx, ty, 0);

                sprite.userData = { isParticle: true, id: p.id, value: p.value, homePos: new THREE.Vector3(tx, ty, 0) };
                this.scene.add(sprite);
                this.particles.set(p.id, sprite);
            }

            // If dragging matches id, skip update (handled by cursor)
            if (p.id === this.draggedParticleId) {
                sprite.userData.velocity.set(0, 0, 0); // Reset velocity
                return;
            }

            // Update Target Position
            if (p.binIndex !== null) {
                // In Bin
                const binGroup = this.bins[p.binIndex];
                if (binGroup) {
                    if (!sprite.userData.binOffset) {
                        const seed = p.value * 123;
                        sprite.userData.binOffset = new THREE.Vector3(
                            (Math.sin(seed) * 0.5),
                            -1.0 + (Math.cos(seed) * 0.5),
                            0.5
                        );
                    }
                    // Target is Bin Pos + Offset
                    sprite.userData.targetPos = binGroup.position.clone().add(sprite.userData.binOffset);
                    sprite.userData.isInBin = true;
                }
            } else {
                // Floating -> Return to Grid Home
                if (sprite.userData.homePos) {
                    sprite.userData.targetPos = sprite.userData.homePos.clone();
                    sprite.userData.isInBin = false;
                }
            }
        });
    }

    updateHandInput(handsData) {
        // Track active hands to remove stale cursors
        const activeHandIds = new Set();

        if (handsData && handsData.length > 0) {
            handsData.forEach(hand => {
                const handId = hand.id; // index 0 or 1
                activeHandIds.add(handId);

                // Get or Create Cursor
                let cursor = this.cursors.get(handId);
                if (!cursor) {
                    cursor = this.cursorTemplate.clone();
                    this.scene.add(cursor);
                    this.cursors.set(handId, cursor);
                    // Init State
                    this.handStates.set(handId, {
                        isDragging: false,
                        draggedParticleId: null,
                        targetPos: new THREE.Vector3(0, 0, 0)
                    });
                }
                cursor.visible = true;

                // Position Logic
                const vector = new THREE.Vector3();
                vector.set(
                    ((1 - hand.x) * 2) - 1,
                    -(hand.y * 2) + 1,
                    0.5
                );
                vector.unproject(this.camera);
                const dir = vector.sub(this.camera.position).normalize();
                const distance = -this.camera.position.z / dir.z;
                const pos = this.camera.position.clone().add(dir.multiplyScalar(distance));

                // Update Target Position for Smoothing (don't set position directly)
                const state = this.handStates.get(handId);
                if (state) {
                    state.targetPos.copy(pos);
                }

                // Interaction Logic
                // Use the smoothed cursor position (cursor.position) or target?
                // For "grab" intent, we can use targetPos to be responsive or cursor.pos to be smooth.
                // Let's use targetPos for grabbing detection so it feels responsive?
                // Actually, if cursor is lagging, grab might visually miss.
                // Better to use cursor.position for consistency.

                // We'll handle interaction state here, but movement in updatePhysics
                if (hand.isPinching) {
                    cursor.material.color.setHex(0x00ff00);
                    if (!state.isDragging) {
                        // Use targetPos for grab to be snappy? Or wait for cursor?
                        // Let's use targetPos for grab check to avoid laggy feeling.
                        this.tryGrab(state.targetPos, handId);
                    }
                } else {
                    cursor.material.color.setHex(0xff0000);
                    if (state.isDragging) {
                        this.handleRelease(handId);
                    }
                }
            });
        }

        // Cleanup inactive cursors and release drags if hand lost
        for (const [id, cursor] of this.cursors) {
            if (!activeHandIds.has(id)) {
                this.scene.remove(cursor);
                this.cursors.delete(id);
                // If this hand was dragging, release it
                if (this.handStates.get(id)?.isDragging) {
                    this.handleRelease(id);
                }
                this.handStates.delete(id);
            }
        }
    }

    tryGrab(position, handId) {
        const state = this.handStates.get(handId);
        if (!state) return;

        let closest = null;
        let minDist = 2.0;

        for (const [id, mesh] of this.particles) {
            // Check if already dragged by ANY hand
            let alreadyDragged = false;
            for (const s of this.handStates.values()) {
                if (s.draggedParticleId === id) alreadyDragged = true;
            }
            if (alreadyDragged) continue;

            const dist = mesh.position.distanceTo(position);
            if (dist < minDist) {
                minDist = dist;
                closest = id;
            }
        }

        if (closest) {
            state.isDragging = true;
            state.draggedParticleId = closest;
            if (this.onObjectSelected) this.onObjectSelected(closest);
        }
    }

    dragObject(position, handId) {
        const state = this.handStates.get(handId);
        if (!state || !state.draggedParticleId) return;

        const mesh = this.particles.get(state.draggedParticleId);
        if (mesh) {
            mesh.position.copy(position);
            // Use hand-agnostic hover check (visuals updated globally)
            // But we need to know we are hovering?
            this.checkHover(mesh.position);
        }
    }

    checkHover(position) {
        let bestBin = null;
        let minDist = 3.0; // Generous hover radius

        // Refined simplistic check: Just closest bin in X if within Y range
        for (let i = 0; i < this.bins.length; i++) {
            const binGroup = this.bins[i];
            const dx = Math.abs(position.x - binGroup.position.x);
            const dy = position.y - binGroup.position.y;

            // Allow wide detection
            if (dx < 2.5 && dy > -5 && dy < 20) {
                bestBin = i;
                break; // Since bins are spaced 4.5 apart, < 2.5 means unique bin
            }
        }

        if (this.hoveredBinIndex !== bestBin) {
            this.hoveredBinIndex = bestBin;
            this.updateBinVisuals();
        }
    }

    updateBinVisuals() {
        this.bins.forEach((group, i) => {
            const isHovered = (i === this.hoveredBinIndex);
            const targetScale = isHovered ? 1.2 : 1.0;
            // We can lerp this in updatePhysics for smoothness, 
            // but for now setting it directly or setting a target property
            if (!group.userData.scaleTarget) group.userData.scaleTarget = 1.0;
            group.userData.scaleTarget = targetScale;
        });
    }

    handleRelease(handId) {
        // Handle explicit hand release or cleanup
        const state = this.handStates.get(handId);
        if (!state || !state.isDragging) return;

        // Check if dropped in bin
        const mesh = this.particles.get(state.draggedParticleId);
        if (mesh) {
            // Use hovered bin if available (WYSIWYG)
            if (this.hoveredBinIndex !== null) {
                if (this.onObjectDropped) {
                    this.onObjectDropped(state.draggedParticleId, this.hoveredBinIndex);
                }
                state.isDragging = false;
                state.draggedParticleId = null;
                // Only reset hover if NO other hand is dragging?
                // Simplification: Reset hover anyway. If other hand dragging, it will re-trigger checkHover/updateBinVisuals next frame.
                this.hoveredBinIndex = null;
                this.updateBinVisuals(); // Reset
                return;
            }

            // Dropped in void
            if (this.onObjectDropped) {
                this.onObjectDropped(state.draggedParticleId, null);
            }
            // this.hoveredBinIndex = null; // Don't clear immediately, wait for next frame or shared hover?
            // Actually safe to clear as movement will re-check.
        }

        state.isDragging = false;
        state.draggedParticleId = null;
    }

    updatePhysics(dt) {
        // HMR Safety: Init physics params if missing
        if (!this.stiffness) { this.stiffness = 300; this.damping = 12; }

        // Update Cursors (Smoothing)
        // Lerp factor
        const lerpFactor = 1.0 - Math.pow(0.001, dt);
        // Snappier lerp: 0.8
        const alpha = 0.8;

        this.cursors.forEach((cursor, handId) => {
            const state = this.handStates.get(handId);
            if (state && state.targetPos) {
                cursor.position.lerp(state.targetPos, alpha);

                // If dragging, update object position here
                if (state.isDragging && state.draggedParticleId) {
                    this.dragObject(cursor.position, handId);
                }
            }
        });

        // Gather all currently dragged IDs
        const currentlyDraggedIds = new Set();
        for (const s of this.handStates.values()) {
            if (s.draggedParticleId) currentlyDraggedIds.add(s.draggedParticleId);
        }

        for (const [id, sprite] of this.particles) {
            if (currentlyDraggedIds.has(id)) continue;

            // HMR Safety: Init velocity if missing
            if (!sprite.userData.velocity) sprite.userData.velocity = new THREE.Vector3(0, 0, 0);

            const target = sprite.userData.targetPos;
            if (!target) continue;

            if (sprite.userData.isInBin) {
                // Accepted (Drop in bin) - strict NO BOUNCE
                // Use simple Lerp for smooth slide
                sprite.position.lerp(target, dt * 8);
                sprite.userData.velocity.set(0, 0, 0);

                // Scale down slightly
                sprite.scale.lerp(new THREE.Vector3(1.5, 1.5, 1), dt * 10);
            } else {
                // Rejected / Return to Grid - BOUNCY Physics
                const k = 300;
                const c = 12;

                // F = -k * x - c * v
                const displacement = sprite.position.clone().sub(target);
                const springForce = displacement.multiplyScalar(-k);
                const dampingForce = sprite.userData.velocity.clone().multiplyScalar(-c);

                const acceleration = springForce.add(dampingForce); // Mass = 1

                // Clamp acceleration to prevent explosion on long return
                acceleration.clampLength(0, 500);

                sprite.userData.velocity.add(acceleration.multiplyScalar(dt));
                sprite.position.add(sprite.userData.velocity.clone().multiplyScalar(dt));

                // Scale back to normal
                sprite.scale.lerp(new THREE.Vector3(2.5, 2.5, 1), dt * 10);
            }
        }

        // Animate Bins (Scaling)
        this.bins.forEach(group => {
            if (group.userData.scaleTarget) {
                const s = group.scale.x; // Uniform scale assumed
                const t = group.userData.scaleTarget;
                const newS = s + (t - s) * dt * 10;
                group.scale.set(newS, newS, newS);
            }
        });
    }

    animate() {
        requestAnimationFrame(() => this.animate());

        // HMR Safety: Init clock if missing
        if (!this.clock) this.clock = new THREE.Clock();

        const dt = Math.min(this.clock.getDelta(), 0.1);
        this.updatePhysics(dt);

        this.renderer.render(this.scene, this.camera);
    }
}
