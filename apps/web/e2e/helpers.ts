import { expect, type Page } from '@playwright/test';

/** low.glb 로드 완료까지 대기하고 navigationStart 기준 경과 ms를 돌려준다 */
export async function waitForModel(page: Page): Promise<number> {
  await page.waitForFunction(() => performance.getEntriesByName('rl:low-loaded').length > 0, null, { timeout: 30_000 });
  // 카메라 reset 애니메이션(0.4s)과 첫 렌더가 끝나길 기다린다
  await page.waitForTimeout(600);
  return page.evaluate(() => performance.getEntriesByName('rl:low-loaded')[0]!.startTime);
}

/**
 * 고해상도 서브트리 교체까지 기다린다 (로딩 바 사라짐).
 * hi GLB 등록은 메인 스레드에서 BVH를 만들어 수백 ms 멈추므로, 상호작용 지연을 재는 테스트는 이게 끝난 뒤 시작한다.
 */
export async function waitForHiAssets(page: Page) {
  await expect(page.getByTestId('loading-bar')).toHaveCount(0, { timeout: 30_000 });
}

/** 노드 bbox 중심의 화면 좌표 (RobotViewer debugGlobal="__rl") */
export async function projectNode(page: Page, nodeId: string): Promise<{ x: number; y: number }> {
  const p = await page.evaluate((id) => {
    const rl = (window as unknown as { __rl?: { sceneApi: { projectNode: (id: string) => { x: number; y: number } | null } } }).__rl;
    return rl?.sceneApi.projectNode(id) ?? null;
  }, nodeId);
  expect(p, `projectNode(${nodeId})`).not.toBeNull();
  return p!;
}

export async function selectedNodeId(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const rl = (window as unknown as { __rl?: { store: { getState: () => { selectedNodeId: string | null } } } }).__rl;
    return rl?.store.getState().selectedNodeId ?? null;
  });
}

/** 클릭 → 패널 이름 표시까지 ms */
export async function clickAndMeasure(page: Page, x: number, y: number, expectName: string): Promise<number> {
  const t0 = await page.evaluate(() => performance.now());
  await page.mouse.click(x, y);
  await expect(page.getByTestId('panel-name')).toHaveText(expectName);
  const t1 = await page.evaluate(() => performance.now());
  return t1 - t0;
}

/** 트리 검색으로 경로를 펼친 뒤 항목을 클릭한다 (접힌 서브트리도 선택 가능) */
export async function selectInTree(page: Page, name: string | RegExp) {
  const search = page.getByLabel('부품 트리 검색');
  await search.fill(typeof name === 'string' ? name : name.source);
  await page.getByRole('tree').getByRole('button', { name }).first().click();
  if (await search.isVisible()) await search.fill('');
}
