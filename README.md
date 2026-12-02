# 🌌 Starnav — Interactive Galactic Network

Starnav is a sleek, sci-fi-themed interactive galactic map and route navigation application built with **Vue 3** and **Tailwind CSS**. It visualizes a vast interstellar network consisting of star systems, planetary bodies, orbital bases, and hyperlanes belonging to various galactic factions.

With a built-in shortest-path solver, customizable hyperlane filtering, and an advanced map creation/edit mode, Starnav serves as both an immersive exploration console and a powerful coordinate planning tool.

---

## 🚀 Live Features

### 1. Interactive 3D Galactic Map (Three.js)

- **Fluid 3D Navigation:** Full orbital rotation, panning (mouse drag, touch gestures, and `WASD` / Arrow keys), and zooming controls, plus **TOP** and **RE-CENTER** quick views.
- **Depth Cues & Visual States:** Galactic reference grid plane (`Z = 0`) with vertical drop-lines and flat plane anchor rings, glowing star sprites, black hole accretion rings, and distance-faded crisp HTML labels.
- **Smooth Camera Fly-To:** Selecting any system smoothly tweens the camera to focus on it.

### 2. Hyperlane Filtering & 3D Routing

- **Class-Based Hyperlanes:** Interstellar connections are categorized from Class 1 to Class 4 hyperlanes. Use the control panel toggles to filter active trade routes, military lines, or deep-space corridors.
- **3D Dijkstra Shortest Pathway Solver:** Select any system as an **Origin** and another as a **Destination** to compute and render the optimal 3D transit route in real-time with animated energy pulses and total light-year distance (`10 units = 1 ly`).
- **Jump Core Level Constraint:** Filter routing options dynamically by matching your ship's Jump Core Rating (Class 1–4) against the hyperlane requirements.

### 3. Star System Inspector

- **Comprehensive Metadata:** View the classification, 3D coordinates (`X, Y, Z`), description, faction alignment, and light-year jump corridor distances of any selected star system.
- **Orbital Bodies:** Displays orbiting planets, detailing their gravity, population, moons, points of interest, and local descriptions.
- **Bases & Outposts:** Lists orbital space stations, research outposts, and military bases.

### 4. Admin Edit Mode (Map Editor)

- **Interactive 3D Drag & Drop:** Toggle edit mode to drag star systems along the horizontal X/Y plane or hold `Shift + Drag` to adjust vertical Z elevation in real-time.
- **Lane Class Validator:** Automatically flags misclassified corridors (distance thresholds `< 7 ly` / `> 10 ly` and black hole Class 3/4 rules) with one-click fix buttons.
- **Draft Auto-Save & Export:** Unsaved edits auto-save to `localStorage` with an unsaved-changes guard, and can be exported as formatted JSON files (`systems.json`, `connections.json`, `factions.json`).
- **Accessing Edit Mode:** Use the keybinding `Alt + Shift + E` or click on the version badge in the application header (`Vx.x.x`) to unlock editing.

### 5. Sci-Fi Aesthetics & Theme Controls

- **Immersive Fonts:** Built with custom fonts, including **Orbitron** for digital instrumentation, **JetBrains Mono** for readout telemetry, and **Inter** for clean UI reading.
- **Persistent Light & Dark Themes:** Toggle dark space and light HUD designs instantly, with user preference saved automatically in `localStorage`.

---

## 🛠️ Tech Stack

Starnav is built using modern web development practices:

- **Framework:** [Vue 3](https://vuejs.org/) (Composition API with `<script setup>`)
- **3D Engine:** [Three.js](https://threejs.org/) (`WebGLRenderer`, `CSS2DRenderer`, `OrbitControls`)
- **Build System:** [Vite 6](https://vite.dev/)
- **Utility Styling:** [Tailwind CSS v3](https://tailwindcss.com/)
- **Iconography:** [Lucide Vue Next](https://lucide.dev/)
- **Styles Post-processing:** PostCSS & Autoprefixer

---

## 📂 Project Structure

```bash
starmap/
├── .github/               # GitHub workflows and automation
├── src/
│   ├── components/
│   │   ├── Starmap.vue         # Main SVG map rendering, pan & zoom, systems & connection lines
│   │   ├── ControlPanel.vue    # Left HUD: Search, Faction Filters, Lanes, Routing & Jump Core Setup
│   │   └── SystemInspector.vue # Right HUD: Detailed system data, planet rosters, bases, connections
│   ├── data/
│   │   ├── systems.json        # Main database of coordinates, planets, bases, and alignments
│   │   ├── connections.json    # Array of hyperlane paths linking systems (From, To, Lane Class)
│   │   └── factions.json       # Faction names, canvas positions, boundary settings, and colors
│   ├── App.vue                 # Core state engine, routing solver (Dijkstra), and events bridge
│   ├── main.js                 # App entry and initialization
│   └── style.css               # Main CSS setup, Tailwind imports, scrollbar and custom font rules
├── index.html                  # Core HTML layout and font preloads
├── package.json                # Dependencies and project scripts
├── vite.config.js              # Vite bundler configurations
└── tailwind.config.js          # Tailwind theme configurations (custom deep space color palette)
```

---

## 💾 Data Architecture

The application relies on three highly structured JSON files in `src/data/` to generate the galactic layout:

### 1. `systems.json`

Represents stars, their locations on the grid, and orbiting bodies:

```json
{
	"id": "sol",
	"name": "Sol",
	"type": "star",
	"color": "#ffaa00",
	"x": 500,
	"y": 400,
	"faction": "alliance",
	"description": "The cradle of humanity...",
	"planets": [
		{
			"name": "Earth",
			"gravity": "1.0G",
			"population": "8.2B",
			"description": "Densely populated blue planet."
		}
	],
	"bases": [
		{
			"name": "Luna Station",
			"type": "military"
		}
	]
}
```

### 2. `connections.json`

Defines hyperlane tunnels between coordinates:

```json
{
	"from": "sol",
	"to": "alpha_centauri",
	"type": "class 1"
}
```

### 3. `factions.json`

Defines localized galactic entities and text positions on the map backdrop:

```json
{
	"id": "alliance",
	"name": "Alliance of Free Worlds",
	"color": "rgba(100, 100, 100, 0.15)",
	"x": 298,
	"y": 259,
	"fontSize": 17,
	"rotate": 0
}
```

---

## 🏃 Getting Started

### Prerequisites

Make sure you have [Node.js](https://nodejs.org/) installed on your local machine.

### Installation

1. Navigate to the project root directory:

   ```bash
   cd starmap
   ```

2. Install the necessary node packages:
   ```bash
   npm install
   ```

### Running Locally

To launch the local development environment with Hot Module Replacement (HMR):

```bash
npm run dev
```

Open [http://localhost:5183](http://localhost:5183) in your browser to view the application.

### Building for Production

To compile and optimize the application assets for production deployment:

```bash
npm run build
```

This outputs production-ready files in the `dist/` folder.

### Local Preview

To preview the production-built bundle locally:

```bash
npm run preview
```

---

## 🛡️ License

This project is private and proprietary. Refer to [PLAN.md](./PLAN.md) and [CHANGELOG.md](./CHANGELOG.md) to explore upcoming systems additions and version histories.
