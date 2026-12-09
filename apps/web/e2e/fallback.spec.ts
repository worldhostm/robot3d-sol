import { expect, test } from '@playwright/test';
import { selectInTree } from './helpers';

/** WebGL 없음(--disable-3d-apis): 썸네일 + 트리 + 패널 리스트 모드 (계획서 4.3) */
test('WebGL 미지원 기기에서는 폴백 리스트로 모든 정보에 접근할 수 있다', async ({ page }) => {
  await page.goto('/proto?unit=1');
  await expect(page.getByTestId('fallback')).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);
  await selectInTree(page, /리니어 액추에이터/);
  await expect(page.getByTestId('panel-name')).toHaveText('리니어 액추에이터');
  await page.getByRole('tab', { name: '실물 상태' }).click();
  await expect(page.getByTestId('remaining-pct')).toHaveText('8%');
});
