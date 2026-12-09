# STAnly structural engine

The structural calculation and analysis core for STAnly, written in TypeScript with no runtime dependencies. The engine is written from scratch. Every formula comes from the published design codes, and the tests check it against hand calculations.

| Module | What it does |
|---|---|
| `analysis/frame3d` | 3D frame analysis (direct stiffness, 6 DOF/node), member end releases, support springs, rigid diaphragms, UDL / point / self-weight loads, internal forces along members, envelopes |
| `loads/combinations` | EN 1990 (Eurocode, MS EN): ULS 6.10 or 6.10a/b, seismic, SLS characteristic/frequent/quasi-permanent. ASCE 7-16 strength combinations. 100/30 orthogonal seismic sets with accidental-torsion companions |
| `seismic/spectrum` | EC8 elastic and design spectra (Type 1/2, ground A–E, NA overrides), ASCE 7-16 design spectrum, tabulated spectra |
| `seismic/modal` | Seismic mass from load cases, exact modal analysis on mass DOFs, participation factors and effective mass |
| `seismic/rsa` | Response spectrum analysis with CQC, EC8 lateral force method, ASCE 7 ELF (Cs limits, k-distribution, Cu·Ta cap), accidental torsion cases, storey drift (mode-by-mode CQC), stability coefficient |
| `design/section` | Strain-compatibility N + biaxial M capacity for rectangular RC sections (true biaxial contour, not a Bresler approximation) |
| `design/ec2` | EC2 beam flexure (with compression steel), shear (variable strut), columns (min eccentricity, steel limits), walls |
| `design/aci318` | ACI 318-19 beam flexure, shear (size-effect Vc), columns (φ from εt, 0.80φP0 cap), walls (αc, ρt) |
| `design/members` | Designs beams and checks columns directly from combination results |

## Use

```bash
npx tsx examples/building-ec8.ts     # 3-storey building, full EC8 workflow
npx tsx --test test/*.test.ts        # 31 verification tests
npx tsc -p .                         # compile to dist/ for STAnly
```

```ts
import { FrameModel, en1990Combinations, evaluateCombinations, massesFromLoads,
         modalAnalysis, responseSpectrum, ec8Design, designBeam, checkColumn } from "stanly-engine";

const m = new FrameModel();
m.addNode("A", 0, 0, 0); m.addNode("B", 0, 0, 3.2);
m.addMember({ id: "C1", i: "A", j: "B", section, material, kind: "column" });
m.fix("A");
const an = m.build();                       // assembles + factorises once
const res = an.solve(loadCase);             // reuse `an` for every case
```

See `examples/building-ec8.ts` for the full chain: loads → mass → modal → RSA → torsion → combinations → design → drift.

## Units and conventions

- **Analysis:** kN, m, s, tonne. E and G in kN/m² (30 GPa = `30e6`).
- **Design functions:** N, mm, MPa. Arguments named `*_kN` / `*_kNm` take kN and kN·m.
- **Global axes:** Z is up and gravity acts in −Z.
- **Member local axes:**
  - x runs from i to j.
  - For beams, z points up in the vertical plane and y = z × x.
  - For columns, y is global Y.
  - `roll` rotates the local axes about x.
  - `Iy` is bending about local y (the strong axis of a beam whose depth lies along z).
- **Internal forces:** vector sign convention. N > 0 is tension. In a gravity beam, sagging gives My < 0. `designActions()` and `designBeam()` convert this to design sign conventions for you.

## Malaysian National Annex (MS EN)

The engine ships with the **EN recommended** Nationally Determined Parameters. I did not hard-code the Malaysian NA values, because the source documents are licensed. Enter them from your copy:

- **MS EN 1990 NA:** override partial factors and ψ values through `en1990Combinations(cases, { factors, psi })`.
- **MS EN 1992-1-1 NA:** set `gammaC`, `gammaS`, `alphaCC`, `cRdc`, `k1`, `cotThetaMin/Max` in `EC2Params`.
- **MS EN 1998-1 NA:** the Malaysian NA defines its own spectrum shapes for Peninsular Malaysia, Sabah and Sarawak, a hazard map, and importance factors. Pass the region's `S`, `TB`, `TC`, `TD` through `custom` in `ec8Design()`, or supply the spectrum as points with `tabulated()`.

## Verified against

- Cantilever, fixed–fixed and simply supported beams (deflection, moments, shears).
- Point loads, inclined self-weight equilibrium, and diaphragm load sharing.
- SDOF period, 2-DOF shear building eigenvalues (closed form), and effective mass summing to 100 %.
- EC8 and ASCE 7 spectrum branches, EC8 / ASCE ELF distributions and limits.
- EC2 lever-arm method (textbook K-method), doubly reinforced equilibrium, VRd,c and link design.
- ACI 318 β1, φ, flexure, Vc and Av/s; P0 cap.
- Section engine against a hand strain-compatibility calculation, plus biaxial symmetry.
- EN 1990 and ASCE 7 combination factors.

**Performance:** a 15-storey 7×7-bay building (784 nodes, 1,995 members) builds and factorises in about 0.1 s and solves a load case in about 0.07 s. Modal analysis takes 0.15 s and RSA about 0.5 s.

## Not yet included (next steps)

1. **Capacity design and seismic detailing:**
   - EC8 DCM/DCH: strong-column/weak-beam, capacity shear, confinement.
   - ACI 318 Ch. 18 special moment frames and walls.
2. **Slenderness / second-order effects:** EC2 §5.8 nominal curvature, ACI moment magnification, P-Δ in analysis.
3. **Slabs and other elements:** plate/shell elements, slab load distribution, foundations.
4. **Further design checks:** T-beams, deflection and crack-width (SLS) checks, rebar selection and detailing output.
5. **Steel design:** EC3 / AISC 360.
6. **More combination options:**
   - Pattern (checkerboard) live loading.
   - ASCE 7-22 multi-period spectra and the Ω0 overstrength combinations.

Treat results as engineering calculations that a qualified engineer must check before use in a real design.
