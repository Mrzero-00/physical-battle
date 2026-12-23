// 결정론 물리 엔진(Rapier) 로더
import RAPIER from '@dimforge/rapier3d-deterministic-compat';

export type Rapier = typeof RAPIER;

let loading: Promise<Rapier> | null = null;

export function loadRapier(): Promise<Rapier> {
  if (!loading) loading = RAPIER.init().then(() => RAPIER);
  return loading;
}
