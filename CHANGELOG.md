# Changelog

## 1.25.0 (2026-12-27)

#### Features

- data: Updated Oceanus to fit worldbuilding docs. (f59f5be)

## 1.24.0 (2026-12-20)

#### Features

- data: add connection and expand system lore (2e9f3e8)
- data: update system positions and add Oceanus connections (7ead31e)
- routing: display direct distance between origin and destination (fc43bab)

## 1.23.0 (2026-12-18)

#### Features

- orrery: fix off-center star halo seam, halve render scale, and add arrow navigation (963d490)

## 1.22.0 (2026-12-17)

#### Features

- data: add Custos moon, 114-Vesta-B asteroid, and Ethife Belt-Relay #04 to Veritate (e2ba04c)

## 1.21.0 (2026-12-14)

#### Features

- data: hand-craft Oceanus system with planets, moons, belts, and stations (e318e6d)

#### Refactor

- stars: remove redundant color field and centralize color logic (a6f8e58)

## 1.20.0 (2026-12-14)

#### Features

- starmap: implement dynamic star scaling based on spectral class and radius (b4c7603)

## 1.19.0 (2026-12-13)

#### Features

- stars: add spectral star classification, size scaling, and empty-system layouts (e2a0dd0)

## 1.18.0 (2026-12-13)

#### Features

- data: sync system lore, faction bases, and Ombra/Edge names with Horizon docs (c12226d)

#### Bug Fixes

- data: update Vanguard system positions and remove connections (ac5c601)

## 1.17.0 (2026-12-06)

#### Features

- router: add hash-based browser navigation for views (883f8ea)
- data: update Vega system layout (ad6e451)
- data: add Colossus gas giant and second asteroid belt (2514ca5)

## 1.16.0 (2026-12-04)

#### Features

- data: update Sol, Ethife Prime, and Veritate system layouts (ef4fa4b)
- add orbital infrastructure descriptions and orbit host display (3738628)

#### Maintenance

- fix moon location (f542a38)

## 1.15.0 (2026-12-04)

#### Features

- add procedural star textures, 3D system view orrery, and dev data save (81a3911)

## 1.14.0 (2026-12-02)

#### Features

- data: re-center galaxy on The Cradle (0,0,0) and expand system planets (e2d16a4)

### 1.13.2 (2026-12-02)

#### Documentation

- update README for 3D Three.js starmap and lane validation (cf2b11d)

### 1.13.1 (2026-12-02)

#### Continuous Integration

- specify pnpm version 11 and Node 22 in release workflow (990665e)

## 1.13.0 (2026-12-02)

#### Features

- data: update hyperlane connections (b78311b)
- add light-year distances, edit-mode lane validation, and updated 3D data (304577c)
- 3d: replace 2D SVG map with interactive Three.js 3D starfield (b4bf8c4)

## 1.12.0 (2026-12-02)

#### Features

- audit fixes, SVG performance, draft persistence, tests and touch support (550fee2)

## 1.11.0 (2026-10-13)

#### Features

- ui: light mode for system inspector and map (54d0738)

#### Documentation

- correct dev server port in README (1488e8c)
- reformat README and use a generic version badge example (4395ff2)

#### Continuous Integration

- update foonver action to v1.2.0 (1f8f8e6)

### v1.10.1 (2026-10-13)

#### Bug Fixes

- ui: light theme panel, NaN number inputs and drag-click selection (7fb943e)

#### Continuous Integration

- deploy only from main, serialize runs and pin SSH host key (418ad94)

## v1.10.0 (2026-07-28)

#### Features

- data: add planets to Ghienna system (4f0eed6)

## v1.9.0 (2026-07-28)

#### Features

- data: update system records and project version (971f871)

## v1.8.0 (2026-07-26)

#### Features

- system: add support for managing moons and POIs (9d5e97e)

#### Bug Fixes

- data: update Romulus moon classification and description (ce93ec6)
- data: reorder planet entries in systems.json (112beb4)

#### Maintenance

- seed: add random moons to Veritate, Aerith, Noriah, and Hairi systems (aeba379)
- data: reorder planet entries in systems list (ea837d3)

## v1.7.0 (2026-07-26)

#### Features

- data: add celestial bodies and bases to systems (2eb7ea9)

#### Documentation

- root: add project README and bump version to 1.6.0 (aaed7cd)

## v1.6.0 (2026-07-15)

#### Features

- app: add jump core level filter to route planning (3cbdfd5)

## v1.5.0 (2026-07-15)

#### Features

- data: add Ethife bases and update system metadata (ce7cb15)
- ui: add system connection selector and update map data (8d25aab)
- data: add Hyperion, Selene, and Artemis systems (526e7d3)

## v1.4.0 (2026-07-14)

#### Features

- components: add planet gravity and population support (df0608c)

## v1.3.0 (2026-07-14)

#### Features

- app: sync starmap version with package.json (d3abdac)

## v1.2.0 (2026-07-14)

#### Features

- app: add map edit mode functionality (7802283)

## v1.1.0 (2026-07-14)

#### Features

- ci: add release automation workflow (e4c8c66)
- init: initialize interactive starmap project (28a91c1)

#### Bug Fixes

- data: remove invalid capella_minor connection (83a6d19)
- starmap: improve animation centering and remove dash pattern (7c5e65f)
