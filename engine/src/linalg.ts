/**
 * Linear algebra kernels for the STAnly engine.
 *
 *  - SkylineMatrix: symmetric profile (skyline) storage with in-place LDLᵀ
 *    factorisation. Memory and time scale with the profile, not n², so
 *    building-size frames (tens of thousands of DOFs) stay practical.
 *  - jacobiEigen: cyclic Jacobi for small dense symmetric problems
 *    (condensed modal problems, mass matrices).
 *  - rcmOrder: reverse Cuthill–McKee ordering to keep the skyline narrow.
 */

export class SingularMatrixError extends Error {
  constructor(public readonly equation: number, message: string) {
    super(message);
    this.name = "SingularMatrixError";
  }
}

export class SkylineMatrix {
  readonly n: number;
  /** first stored row of each column */
  readonly first: Int32Array;
  /** data index of A(0, j) if it were stored (may be negative); A(i,j) at colBase[j] + i */
  private readonly colBase: Int32Array;
  readonly data: Float64Array;
  private factored = false;

  constructor(first: Int32Array) {
    this.n = first.length;
    this.first = first;
    this.colBase = new Int32Array(this.n);
    let p = 0;
    for (let j = 0; j < this.n; j++) {
      if (first[j] > j || first[j] < 0) throw new Error(`bad skyline profile at column ${j}`);
      this.colBase[j] = p - first[j];
      p += j - first[j] + 1;
    }
    this.data = new Float64Array(p);
  }

  get isFactored(): boolean {
    return this.factored;
  }

  private index(i: number, j: number): number {
    if (i > j) {
      const t = i;
      i = j;
      j = t;
    }
    if (i < this.first[j]) return -1;
    return this.colBase[j] + i;
  }

  add(i: number, j: number, v: number): void {
    const k = this.index(i, j);
    if (k < 0) throw new Error(`entry (${i},${j}) outside skyline profile`);
    this.data[k] += v;
  }

  get(i: number, j: number): number {
    const k = this.index(i, j);
    return k < 0 ? 0 : this.data[k];
  }

  /** y = A·x using the (unfactored) matrix. */
  multiply(x: ArrayLike<number>): Float64Array {
    if (this.factored) throw new Error("matrix already factored");
    const y = new Float64Array(this.n);
    for (let j = 0; j < this.n; j++) {
      const base = this.colBase[j];
      for (let i = this.first[j]; i < j; i++) {
        const a = this.data[base + i];
        y[i] += a * x[j];
        y[j] += a * x[i];
      }
      y[j] += this.data[base + j] * x[j];
    }
    return y;
  }

  /** In-place LDLᵀ. Throws SingularMatrixError on a zero/negative pivot (mechanism). */
  factor(relTol = 1e-11): void {
    if (this.factored) return;
    const { n, first, colBase, data } = this;
    for (let j = 0; j < n; j++) {
      const fj = first[j];
      const bj = colBase[j];
      const original = data[bj + j];
      // g_ij = a_ij - Σ l_ki g_kj
      for (let i = fj + 1; i < j; i++) {
        const fi = first[i];
        const bi = colBase[i];
        const m = fi > fj ? fi : fj;
        let s = data[bj + i];
        for (let k = m; k < i; k++) s -= data[bi + k] * data[bj + k];
        data[bj + i] = s;
      }
      // l_ij = g_ij / d_i ; d_j = a_jj - Σ l_ij g_ij
      let d = original;
      for (let i = fj; i < j; i++) {
        const g = data[bj + i];
        const l = g / data[colBase[i] + i];
        data[bj + i] = l;
        d -= l * g;
      }
      if (!(d > relTol * Math.max(Math.abs(original), 1e-30))) {
        throw new SingularMatrixError(
          j,
          `stiffness matrix is singular at equation ${j} (pivot ${d.toExponential(3)}). ` +
            `The structure (or part of it) is a mechanism: check supports, releases and unconnected nodes.`,
        );
      }
      data[bj + j] = d;
    }
    this.factored = true;
  }

  solve(b: ArrayLike<number>): Float64Array {
    if (!this.factored) this.factor();
    const { n, first, colBase, data } = this;
    const y = Float64Array.from(b as ArrayLike<number>);
    for (let j = 0; j < n; j++) {
      const bj = colBase[j];
      let s = y[j];
      for (let i = first[j]; i < j; i++) s -= data[bj + i] * y[i];
      y[j] = s;
    }
    for (let j = 0; j < n; j++) y[j] /= data[colBase[j] + j];
    for (let j = n - 1; j >= 0; j--) {
      const bj = colBase[j];
      const yj = y[j];
      for (let i = first[j]; i < j; i++) y[i] -= data[bj + i] * yj;
    }
    return y;
  }
}

/** Dense symmetric matrix helpers (row-major arrays of Float64Array). */
export type Dense = Float64Array[];

export function zeros(r: number, c: number): Dense {
  return Array.from({ length: r }, () => new Float64Array(c));
}

export function matMul(a: Dense, b: Dense): Dense {
  const r = a.length,
    k = b.length,
    c = b[0]?.length ?? 0;
  const out = zeros(r, c);
  for (let i = 0; i < r; i++)
    for (let p = 0; p < k; p++) {
      const aip = a[i][p];
      if (aip === 0) continue;
      const bp = b[p];
      const oi = out[i];
      for (let j = 0; j < c; j++) oi[j] += aip * bp[j];
    }
  return out;
}

export function transpose(a: Dense): Dense {
  const r = a.length,
    c = a[0]?.length ?? 0;
  const t = zeros(c, r);
  for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) t[j][i] = a[i][j];
  return t;
}

/**
 * Cyclic Jacobi eigen-solver for a dense symmetric matrix.
 * Returns eigenvalues (descending) and eigenvectors as columns of `vectors`.
 */
export function jacobiEigen(input: Dense, maxSweeps = 100): { values: Float64Array; vectors: Dense } {
  const n = input.length;
  const a = input.map((row) => Float64Array.from(row));
  const v = zeros(n, n);
  for (let i = 0; i < n; i++) v[i][i] = 1;
  let scale = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) scale += a[i][j] * a[i][j];
  scale = Math.sqrt(scale) || 1;

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p][q] * a[p][q];
    if (Math.sqrt(off) <= 1e-15 * scale) break;
    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = a[p][q];
        if (Math.abs(apq) < 1e-300) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * apq);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = a[k][p],
            akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = a[p][k],
            aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = v[k][p],
            vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => a[j][j] - a[i][i]);
  const values = Float64Array.from(order.map((i) => a[i][i]));
  const vectors = zeros(n, n);
  order.forEach((col, k) => {
    for (let r = 0; r < n; r++) vectors[r][k] = v[r][col];
  });
  return { values, vectors };
}

/** Reverse Cuthill–McKee ordering for an undirected graph given as adjacency sets. */
export function rcmOrder(adj: Set<number>[]): number[] {
  const n = adj.length;
  const visited = new Uint8Array(n);
  const order: number[] = [];
  const degree = adj.map((s) => s.size);
  const byDegree = Array.from({ length: n }, (_, i) => i).sort((a, b) => degree[a] - degree[b]);
  for (const start of byDegree) {
    if (visited[start]) continue;
    // pseudo-peripheral start: BFS twice from lowest-degree node of this component
    let root = start;
    for (let pass = 0; pass < 2; pass++) {
      const seen = new Map<number, number>([[root, 0]]);
      const queue = [root];
      let last = root;
      for (let h = 0; h < queue.length; h++) {
        const u = queue[h];
        for (const w of adj[u])
          if (!seen.has(w)) {
            seen.set(w, seen.get(u)! + 1);
            queue.push(w);
          }
        last = u;
      }
      root = last;
    }
    const queue = [root];
    visited[root] = 1;
    for (let h = 0; h < queue.length; h++) {
      const u = queue[h];
      order.push(u);
      const nb = [...adj[u]].filter((w) => !visited[w]).sort((a, b) => degree[a] - degree[b]);
      for (const w of nb) {
        visited[w] = 1;
        queue.push(w);
      }
    }
  }
  return order.reverse();
}
