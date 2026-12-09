/**
 * Core model types.
 *
 * UNITS (analysis layer): kN, m, s, tonne (= kN·s²/m).
 *   E, G in kN/m²   (30 GPa concrete → 30e6)
 *   unit weight in kN/m³
 *   mass in t, rotational mass in t·m²
 *
 * GLOBAL AXES: right-handed, Z is vertical (up). Gravity acts in −Z.
 *
 * MEMBER LOCAL AXES:
 *   x — from node i to node j
 *   non-vertical members: z lies in the vertical plane through x, pointing up;
 *                         y = z × x (horizontal)
 *   vertical members:     y = global Y, z = x × y
 *   `roll` (degrees) rotates y and z about x.
 *   Iy: bending about local y (in the x–z plane) — the major axis of a beam
 *       whose depth is along local z.
 *   Iz: bending about local z (in the x–y plane).
 *
 * SIGN CONVENTION for internal forces (right-hand vector convention on the
 * positive cut face): N > 0 tension. For a gravity-loaded beam, sagging gives
 * My < 0 (tension at the local −z face). The design layer converts this.
 */

export type Vec3 = [number, number, number];
export type Vec6 = [number, number, number, number, number, number];

export const DOF_NAMES = ["ux", "uy", "uz", "rx", "ry", "rz"] as const;
export type DofName = (typeof DOF_NAMES)[number];

export interface Node {
  id: string;
  x: number;
  y: number;
  z: number;
}

export interface Section {
  name?: string;
  /** area m² */
  A: number;
  /** second moment about local y, m⁴ */
  Iy: number;
  /** second moment about local z, m⁴ */
  Iz: number;
  /** torsion constant, m⁴ */
  J: number;
}

export interface Material {
  name?: string;
  /** Young's modulus kN/m² */
  E: number;
  /** shear modulus kN/m² */
  G: number;
  /** unit weight kN/m³ (for self-weight) */
  gamma?: number;
}

/** Member-end releases, in local axes. true = released (zero force). */
export interface ReleaseFlags {
  N?: boolean;
  Vy?: boolean;
  Vz?: boolean;
  T?: boolean;
  My?: boolean;
  Mz?: boolean;
}

export interface Member {
  id: string;
  i: string;
  j: string;
  section: Section;
  material: Material;
  /** rotation of local axes about x, degrees */
  roll?: number;
  releases?: { i?: ReleaseFlags; j?: ReleaseFlags };
  /** optional tag used by design/drift helpers */
  kind?: "beam" | "column" | "brace" | "wall";
}

export interface Support {
  node: string;
  /** true = fixed, number = spring stiffness (kN/m or kN·m/rad), false/undefined = free */
  ux?: boolean | number;
  uy?: boolean | number;
  uz?: boolean | number;
  rx?: boolean | number;
  ry?: boolean | number;
  rz?: boolean | number;
}

/** Rigid in-plane floor: ties ux, uy, rz of the listed nodes to a master. */
export interface Diaphragm {
  id: string;
  nodes: string[];
  /** existing node used as master; if omitted a virtual master is created at the centroid */
  master?: string;
}

export interface NodalLoad {
  node: string;
  /** [Fx, Fy, Fz, Mx, My, Mz] global, kN and kN·m */
  F: Partial<Vec6> | number[];
}

export interface MemberUDL {
  member: string;
  /** load per unit length kN/m */
  w: Vec3;
  coords?: "global" | "local";
}

export interface MemberPointLoad {
  member: string;
  /** kN */
  P: Vec3;
  /** distance from node i, m */
  a: number;
  coords?: "global" | "local";
}

/** Linearly varying load over part of a member: w goes from wa at a to wb at b (kN/m, distances m from node i). */
export interface MemberLinearLoad {
  member: string;
  a: number;
  b: number;
  wa: Vec3;
  wb: Vec3;
  coords?: "global" | "local";
}

export type LoadCategory =
  | "G" // permanent / dead
  | "Q" // imposed / live
  | "Lr" // roof live (ASCE)
  | "S" // snow
  | "R" // rain (ASCE)
  | "W" // wind
  | "T" // temperature
  | "E"; // seismic

export interface LoadCase {
  name: string;
  category?: LoadCategory;
  /** EN 1990 imposed-load category for ψ factors: A…H; wind/snow/temp use their own rows */
  qCategory?: "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H";
  /** cases in the same exclusive group never act together (e.g. wind directions) */
  exclusiveGroup?: string;
  /** seismic cases: direction of excitation */
  direction?: "X" | "Y" | "Z";
  /** seismic cases: main response or accidental-torsion companion case */
  seismicRole?: "main" | "torsion";
  nodal?: NodalLoad[];
  memberUDL?: MemberUDL[];
  memberPoint?: MemberPointLoad[];
  /** partial trapezoidal / triangular loads (e.g. slab loads by yield lines) */
  memberLinear?: MemberLinearLoad[];
  /** self weight multiplier along `direction` (default [0,0,-1]) */
  selfWeight?: { factor: number; direction?: Vec3 };
}
