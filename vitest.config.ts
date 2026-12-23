// vitest 설정 (시뮬레이션·렌더 단위 테스트, Node 환경)
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/sim/**/*.test.ts', 'tests/render/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60000,
    silent: false,
  },
});
