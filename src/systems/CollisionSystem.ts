// 플레이어·아이템 충돌 판정 (템플릿 예제)
import * as THREE from 'three';
import type { Pickup } from '../entities/Pickup';

export class CollisionSystem {
  private readonly delta = new THREE.Vector3();

  collectPickups(playerPosition: THREE.Vector3, pickups: Pickup[], playerRadius: number): Pickup[] {
    const collected: Pickup[] = [];

    for (const pickup of pickups) {
      if (!pickup.active) continue;
      this.delta.copy(playerPosition).sub(pickup.group.position);
      this.delta.y = 0;
      const radius = playerRadius + pickup.radius;
      if (this.delta.lengthSq() <= radius * radius) {
        pickup.collect();
        collected.push(pickup);
      }
    }

    return collected;
  }
}
