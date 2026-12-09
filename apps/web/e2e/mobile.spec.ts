import { expect, test } from '@playwright/test';
import { waitForModel, selectInTree } from './helpers';

/** 모바일(계획서 4.3): 트리는 시트, 패널은 하단 시트(30%/85%), 툴바는 4개 + 더보기 */
test('모바일 레이아웃: 트리 시트·하단 패널 시트·컴팩트 툴바', async ({ page }) => {
  await page.goto('/proto?unit=1');
  await waitForModel(page);
  // 트리는 기본 접힘
  await expect(page.locator('.rl-viewer')).toHaveClass(/is-tree-collapsed/);
  await expect(page.getByRole('toolbar')).toHaveClass(/is-compact/);
  await expect(page.getByRole('button', { name: '더보기' })).toBeVisible();

  // 트리 열어서 선택 → 트리 닫히고 하단 시트에 패널
  await page.getByRole('button', { name: '부품 트리 펼치기' }).click();
  await selectInTree(page, /리니어 액추에이터/);
  await expect(page.locator('.rl-viewer')).toHaveClass(/is-tree-collapsed/);
  const sheet = page.locator('.rl-sheet');
  await expect(sheet).toBeVisible();
  const collapsed = await sheet.boundingBox();
  // 헤더 탭 → 펼침(85%)
  await sheet.locator('.rl-panel-header').click();
  await expect(sheet).toHaveClass(/is-expanded/);
  await page.waitForTimeout(350);
  const expanded = await sheet.boundingBox();
  expect(expanded!.height).toBeGreaterThan(collapsed!.height * 2);
});
