# The Refinement

Welcome to **The Refinement**, an immersive web-based puzzle game inspired by the "Macrodata Refinement" terminal from the TV series *Severance*. This project combines 3D graphics, computer vision, and interactive audio to create a unique gameplay experience controlled entirely by your hand gestures.

## 🎮 Features

-   **Hand Gesture Control**: Utilization of MediaPipe for real-time hand tracking. Control the game by physically reaching out, pinching, and dragging elements on your screen using your webcam.
-   **3D Environment**: Built with **Three.js**, featuring floating data particles, dynamic lighting, and interactive 3D bins.
-   **Game Logic**: Strategic puzzle-solving where you must group data particles into strict categories (bins) to meet specific target sums within a time limit.
-   **Immersive Audio**: Atmospheric sound effects and ambience powered by **Tone.js** that react to your interactions.
-   **Progressive Difficulty**: Multiple levels with increasing complexity, tighter time limits, and higher target sums.

## 🕹️ How to Play

1.  **Launch the Game**: Open the application in your browser.
2.  **Enable Camera**: Grant permission for the app to access your webcam (processed locally for hand tracking).
3.  **Interaction**:
    -   **Hover**: Move your hand in front of the camera to move the cursor.
    -   **Grab**: Pinch your **Index Finger** and **Thumb** together to grab a floating number particle.
    -   **Drop**: Drag the particle to one of the bins at the bottom of the screen and release the pinch to drop it.
4.  **Goal**: Fill all bins to their exact **Target** values before the timer runs out.
    -   If a bin is overfilled, the particle will be rejected.
    -   Complete the level to advance to the next set of targets.

## 🛠️ Technology Stack

-   **[Vite](https://vitejs.dev/)**: Fast frontend build tool.
-   **[Three.js](https://threejs.org/)**: 3D graphics rendering.
-   **[MediaPipe Tasks Vision](https://developers.google.com/mediapipe/solutions/vision)**: Machine learning solution for high-fidelity hand tracking.
-   **[Tone.js](https://tonejs.github.io/)**: Web Audio framework for interactive music and sound.

## 🚀 Getting Started

To run this project locally:

1.  **Clone the repository**:
    ```bash
    git clone <repository-url>
    cd the-refinement
    ```

2.  **Install dependencies**:
    ```bash
    npm install
    ```

3.  **Start the development server**:
    ```bash
    npm run dev
    ```

4.  **Open in Browser**:
    Navigate to the local URL provided by Vite (usually `http://localhost:5173`).

## 📄 License

This project is licensed under the ISC License.
