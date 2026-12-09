import { test } from "node:test";
import assert from "node:assert/strict";
import { buildExample, runExample } from "../examples/building-ec8.js";

test("example building: gravity equilibrium", () => {
  const { model, G } = buildExample();
  const an = model.build();
  const r = an.solve(G);
  let Rz = 0;
  for (const R of r.reactions.values()) Rz += R[2];
  let W = 0;
  for (const u of G.memberUDL!) W += -u.w[2] * an.geometry(u.member).L;
  for (const m of model.members.values()) W += 25 * m.section.A * an.geometry(m.id).L;
  assert.ok(Math.abs(Rz - W) < 1e-6 * W, `${Rz} vs ${W}`);
});

test("example building: modal mass ≥ 90 %, RSA vs ELF base shear consistent, design runs", () => {
  const out = runExample(false);
  const sx = out.modal.massRatio.X.reduce((a, b) => a + b, 0);
  assert.ok(sx > 0.9);
  // single dominant mode → RSA base shear close to lateral-force estimate (λ = 0.85 there)
  const ratio = out.EX.baseShear / out.lfX.baseShear;
  assert.ok(ratio > 0.85 && ratio < 1.2, `ratio ${ratio}`);
  assert.ok(out.col.utilization > 0 && out.col.utilization < 1);
  assert.ok(out.beam.every((s) => s.ok));
  assert.ok(out.drX.length === 3);
});
