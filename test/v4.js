/* How long a routine of format v4 or older took, by the rules before v5 (issue 158), when it still had Rest blocks: the
   tests of MIGRATIONS[5] check that a migrated routine takes exactly as long. Continue waits are left out: they come
   before work steps and after rests between rounds, which the migration doesn't move. */
import { bDur, inRound } from '../core/routine.js';

export function v4Total(r) {
  const n = Math.max(1, Math.round(+r.rounds) || 1);
  let t = +r.prep > 0 ? +r.prep : 0;
  for (let k = 1; k <= n; k++) {
    const last = k === n,
      bl = (r.blocks || []).filter((b) => b && inRound(b, k === 1, last));
    bl.forEach((b, bi) => {
      t += b.type === 'rest' ? +b.work || 0 : bDur(b, r);
      if (b.restAfter > 0 && b.type !== 'rest' && !(last && bi === bl.length - 1)) t += +b.restAfter;
    });
    if (!last) t += +r.rest || 0;
  }
  return t;
}
