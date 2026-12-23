// vitest 설정 (시뮬레이션·게임 규칙·렌더 단위 테스트, Node 환경)
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/sim/**/*.test.ts', 'tests/game/**/*.test.ts', 'tests/render/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60000,
    silent: false,
  },
});
