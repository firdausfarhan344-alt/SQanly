# STAnly – Structural Analysis & RC Design

STAnly is a browser-based tool for modelling, analysing and designing reinforced concrete buildings.
It follows the familiar grid-and-floor workflow of desktop RC design packages: set up grid lines, then draw beams from one grid intersection to the next. Add columns and slabs, press **Analyse & Design**, and read back the reinforcement.

No install and no build step: open `index.html` in Chrome, Edge or Firefox.

![workflow](https://img.shields.io/badge/workflow-grid%20→%20beams%20→%20columns%20→%20slabs%20→%20analyse%20→%20design-2bb3a3)

## Features

| Area | What it does |
|---|---|
| **Grids** | Lettered (A, B, B1, C…) and numbered (1, 2, 3…) grids with spacing dimensions and grid bubbles. Editing a spacing moves the members on that grid. |
| **Floors** | Any number of floors, each with a name, a beam prefix (`gb`, `1b`, `rb`…), a slab prefix and a level. Floors can be copied. |
| **Beams** | **Input → Beam → Add Beam**: click one grid point, then the next; keep clicking to chain beams. Labels read `gb1(200x500)`. The width, depth, begin/end grid reference (e.g. `(3,B)`), brick wall height and extra dead/live UDLs are editable in the **Object Viewer**. **Rearrange beam marks** renumbers the beams in drawing order. |
| **Columns** | Placed at grid points, or added automatically at free beam ends. |
| **Slabs** | Click inside any panel bounded by beams, or auto-fill every panel. One-way or two-way spanning is detected. |
| **Analysis** | Slab loads go to the beams by 45° yield lines. Beams are solved by the finite element method as continuous beams. Secondary beams are solved first, and their reactions become point loads on the beams that carry them. BS 8110 / EC2 pattern loading. Column load take-down from the roof to the foundation, including transfer columns. |
| **Design** | **BS 8110-1:1997** or **Eurocode 2**: beam flexure (singly/doubly reinforced), shear links, span/depth deflection; axially loaded columns; one-way and two-way slabs; pad footing sizes. |
| **Output** | Green/red pass-fail overlay on the plan and in 3D, results tables, beam bending-moment and shear envelopes with bar layout, and a printable calculation report (save it as PDF). |
| **AutoCAD export** | **File → Export to AutoCAD (DXF)** (`Ctrl+E`) writes floor key plans in millimetres, with grids, bubbles, dimensions, beam outlines and labels, columns, slabs, reinforcement text and beam/column/slab schedules. Each element type is on its own layer (`ST-GRID`, `ST-BEAM`, `ST-COLUMN`…). The file opens in AutoCAD, BricsCAD, ZWCAD and LibreCAD. |
| **Beam detailing** | Every beam gets section cut marks (A, B, C…) at supports and mid-spans, with a **SECTION A-A** drawing for each: bars in layers, hanger bars, links, cover and dimensions. They appear in the beam detail window (double-click a beam), the report, and the DXF export (elevation 1:50, sections 1:20). |
| **Editable formulas** | **Setting → Edit formulas…** or the **Formulas** (fx) toolbar button lists every formula used: loads, load combinations, bending, shear, columns and footings. Change any of them for a special case, for example `1.2*Gk + 1.6*Qk`. Each formula is checked as you type, and **Reset** restores the code default. The report lists every formula used and marks the changed ones **USER-MODIFIED**. |
| **Hand-checkable report** | Beam loads are split into **Dead load (Gk)** and **Live load (Qk)**. Each load row shows its calculation (e.g. `b * h * density with b = 0.2, h = 0.5, density = 24 = 2.40 kN/m`) and each group has a total, followed by the ultimate total. Shear stresses use the f notation: f<sub>v</sub> = V/(b·d), f<sub>vc</sub> and f<sub>v,max</sub>. |
| **Files** | Autosaves in the browser. Save and open `.sta.json` project files (older `.sqa.json` files still open). Unlimited undo/redo. |

## Quick start

1. Open `index.html`. A sample two-storey house loads automatically.
2. Press **F5** (or click *Analyse & Design*). Members turn green (pass) or red (fail).
3. Double-click a beam to see its bending moment and shear diagrams and its reinforcement.
4. Open the **Design Results** tab or the **Report** for full tables.

To start your own model, choose **File → New project**, set the grid lines and floors, then draw.

### Keyboard

| Key | Action | Key | Action |
|---|---|---|---|
| `B` | Add beam | `F5` | Analyse & design |
| `C` | Add column | `F` | Zoom to fit |
| `S` | Add slab | `F3` | Snap on/off |
| `V` / `Esc` | Select / finish command | `PgUp` / `PgDn` | Change floor |
| `Del` | Delete selected | `Ctrl+E` | Export to AutoCAD (DXF) |
| | | `Ctrl+Z` / `Ctrl+Y` | Undo / redo |

Use the mouse wheel to zoom. Pan with middle-drag, right-drag or `Space`+drag. Right-click ends a beam chain.

## Project layout

```
index.html          app shell
css/app.css         styles
js/formula.js       safe formula parser and the editable formula catalogue
assets/             STAnly logo and icons (icon.ico for Windows)
js/model.js         data model, geometry, grid references, editing operations
js/analysis.js      load distribution, continuous-beam FEM, pattern loading, column take-down
js/design.js        BS 8110 / EC2 beam, column and slab design
js/plan.js          2D plan canvas (drawing tools, snapping, selection)
js/view3d.js        3D view
js/results.js       result tables, beam detail drawing, printable report
js/dxf.js           AutoCAD DXF export (R12) of plans and schedules
js/ui.js            menus, toolbar, project explorer, object viewer, dialogs
js/app.js           application state, commands, undo/redo, persistence
tests/              Node unit tests for the analysis and design engine
```

To build the Windows app, run `npm install` once (installs `resedit`, which puts the STAnly logo and name into the exe), then `npm run build:win`.

Run the engine tests with `npm test` (Node 18 or newer, no dependencies).
The tests check the beam solver against closed-form results (wL²/8, PL/4, two-span support moment, cantilever). They also check slab load transfer, global equilibrium (foundation loads = all applied loads) and BS 8110 / EC2 worked examples.

## Design assumptions and limits

- Beams are designed as rectangular sections; flange action is ignored, so this is conservative. Main bars are assumed to be T20 when calculating the effective depth.
- Beam supports are pinned for vertical load, and beams are continuous over interior supports. Frame action from columns is not modelled.
- Where two beams cross with no column, the deeper beam carries the shallower one; at equal depth, the longer beam carries the shorter.
- Columns are treated as braced and axially loaded with nominal eccentricity. Slender columns are flagged, but their additional moments are not designed.
- Slabs are designed as simply supported panels using the BS 8110 Table 3.13 coefficients.
- Wind and seismic loads are not included.

> **Results are for preliminary design and learning. All output must be checked by a qualified structural engineer before construction.**
