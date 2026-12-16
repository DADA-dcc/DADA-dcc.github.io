import { test, expect } from '@playwright/test';
import { checkSwMatrix, REPO_ROOT } from '../sw-matrix.mjs';

// 不需要浏览器，标 @smoke，每个 PR 都跑（主集）
test.describe('sw-matrix-consistency', { tag: '@smoke' }, () => {
  test('SW 参数表与仓库 sw.js 一致', async ({}, testInfo) => {
    const result = checkSwMatrix(REPO_ROOT);
    testInfo.annotations.push({ type: 'sw-matrix', description: result.legacy ? 'legacy' : 'strict' });
    if (result.legacy) {
      test.skip(true, result.warnings.join('; '));
    }
    expect(result.issues, JSON.stringify(result.issues, null, 2)).toEqual([]);
    expect(result.ok).toBe(true);
  });
});
