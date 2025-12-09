import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

export class VisionController {
    constructor() {
        this.handLandmarker = null;
        this.video = null;
        this.runningMode = "VIDEO";
        this.lastVideoTime = -1;
        this.lastProcessTime = 0;
        this.onHandDetected = null; // Callback(handData)

        // Gesture configs
        this.PINCH_THRESHOLD = 0.05; // 5% of screen equivalent? No, normalized coords distance.
    }

    async init() {
        const vision = await FilesetResolver.forVisionTasks(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
        );

        this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
                modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
                delegate: "GPU"
            },
            runningMode: this.runningMode,
            runningMode: this.runningMode,
            numHands: 2
        });

        await this.setupCamera();
    }

    async setupCamera() {
        this.video = document.createElement("video");
        this.video.setAttribute("autoplay", "");
        this.video.setAttribute("playsinline", "");
        this.video.style.transform = "scaleX(-1)"; // Mirror

        // We want the video to be visible in the background
        this.video.id = "camera-feed";
        this.video.style.position = "absolute";
        this.video.style.top = "0";
        this.video.style.left = "0";
        this.video.style.width = "100%";
        this.video.style.height = "100%";
        this.video.style.objectFit = "cover";
        this.video.style.zIndex = "-2"; // Behind everything

        // Canvas for skeleton
        this.canvas = document.createElement("canvas");
        this.canvas.id = "skeleton-canvas";
        this.canvas.style.position = "absolute";
        this.canvas.style.top = "0";
        this.canvas.style.left = "0";
        this.canvas.style.width = "100%";
        this.canvas.style.height = "100%";
        this.canvas.style.zIndex = "-1"; // Behind 3D, on top of video
        this.canvas.style.transform = "scaleX(-1)"; // Mirror to match video
        this.ctx = this.canvas.getContext("2d");

        document.body.appendChild(this.video);
        document.body.appendChild(this.canvas);

        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                width: 640,
                height: 480,
                frameRate: { ideal: 30 },
                facingMode: "user"
            }
        });
        this.video.srcObject = stream;

        return new Promise((resolve) => {
            this.video.onloadeddata = () => {
                this.video.play();
                this.resizeCanvas();
                window.addEventListener('resize', () => this.resizeCanvas());
                resolve();
            };
        });
    }

    resizeCanvas() {
        if (this.video) {
            this.canvas.width = this.video.videoWidth;
            this.canvas.height = this.video.videoHeight;
        }
    }

    start() {
        this.loop();
    }

    loop() {
        // Throttling: Max 60 FPS for vision (16ms) - optimized for smoothness
        const now = performance.now();
        if (now - this.lastProcessTime < 16) {
            requestAnimationFrame(() => this.loop());
            return;
        }

        if (this.video.currentTime !== this.lastVideoTime) {
            this.lastVideoTime = this.video.currentTime;
            this.lastProcessTime = now;

            const results = this.handLandmarker.detectForVideo(this.video, now);

            // Clear canvas
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

            if (results.landmarks && results.landmarks.length > 0) {
                const handsData = [];
                // Process all detected hands
                results.landmarks.forEach((landmarks, index) => {
                    const data = this.processHand(landmarks, index);
                    handsData.push(data);
                    this.drawSkeleton(landmarks);
                });

                if (this.onHandDetected) this.onHandDetected(handsData);
            } else {
                if (this.onHandDetected) this.onHandDetected([]);
            }
        }

        requestAnimationFrame(() => this.loop());
    }

    drawSkeleton(landmarks) {
        const ctx = this.ctx;
        ctx.fillStyle = "#00e0ff";
        ctx.strokeStyle = "#00e0ff";
        ctx.lineWidth = 2;

        const connections = HandLandmarker.HAND_CONNECTIONS;

        // Draw connections
        // Note: HandLandmarker.HAND_CONNECTIONS might need to be imported or hardcoded if not exported cleanly
        // It is usually available as a static on the class, but depending on import...
        // Let's assume we can iterate points if connections are missing, or basic lines.
        // Actually, let's just draw points first to be safe, or simple known lines.
        // Finger chains: 0-1-2-3-4, 0-5-6-7-8, etc.
        const fingers = [
            [0, 1, 2, 3, 4],
            [0, 5, 6, 7, 8],
            [9, 10, 11, 12], // 5-9 is palm
            [13, 14, 15, 16], // 9-13 is palm
            [17, 18, 19, 20], // 13-17 is palm
            [0, 17] // Palm base wrap
        ];

        // We need explicit connections logic or just loop
        // Just drawing points is good "Opencv" style too, lines are better.

        // Draw points
        for (let lm of landmarks) {
            const x = lm.x * this.canvas.width;
            const y = lm.y * this.canvas.height;
            ctx.beginPath();
            ctx.arc(x, y, 4, 0, 2 * Math.PI);
            ctx.fill();
        }

        // Simple manual lines for robustness
        const drawChain = (indices) => {
            ctx.beginPath();
            const start = landmarks[indices[0]];
            ctx.moveTo(start.x * this.canvas.width, start.y * this.canvas.height);
            for (let i = 1; i < indices.length; i++) {
                const p = landmarks[indices[i]];
                ctx.lineTo(p.x * this.canvas.width, p.y * this.canvas.height);
            }
            ctx.stroke();
        }

        drawChain([0, 1, 2, 3, 4]); // Thumb
        drawChain([0, 5, 6, 7, 8]); // Index
        drawChain([5, 9, 10, 11, 12]); // Middle
        drawChain([9, 13, 14, 15, 16]); // Ring
        drawChain([13, 17, 18, 19, 20]); // Pinky
        drawChain([0, 17]);
    }

    processHand(landmarks, index) {
        // Landmarks: 0-20. 
        // 8 = Index tip
        // 4 = Thumb tip
        const indexTip = landmarks[8];
        const thumbTip = landmarks[4];

        // Calculate distance in normalized coords (assuming aspect ratio matters? use simple euclidean for now)
        const dx = indexTip.x - thumbTip.x;
        const dy = indexTip.y - thumbTip.y;
        // dz ignored for pinch
        const distance = Math.sqrt(dx * dx + dy * dy);

        const isPinching = distance < this.PINCH_THRESHOLD;

        // Center position for interaction (midpoint)
        const x = (indexTip.x + thumbTip.x) / 2;
        const y = (indexTip.y + thumbTip.y) / 2;

        return {
            id: index, // Hand index 0 or 1
            x,
            y, // Normalized 0-1.
            isPinching,
            rawLandmarks: landmarks
        };
    }
}
