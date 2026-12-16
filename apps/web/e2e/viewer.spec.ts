import { expect, test } from '@playwright/test';
import { clickAndMeasure, projectNode, selectedNodeId, waitForModel, waitForHiAssets, selectInTree } from './helpers';

/**
 * 0단계 게이트 (계획서 13.1 P3): 클릭 → 패널 0.5초, 저해상도 3초(SwiftShader CPU 렌더라 CI 상한은 120%).
 * 성능 수치는 로그로 남기고 상한 초과 시 실패한다.
 * 클릭 지연은 고해상도 교체(메인 스레드 BVH 빌드)가 끝난 정상 상태에서 잰다. CI 러너처럼 느린 CPU에서
 * 교체 도중에 클릭하면 입력 처리가 BVH 빌드 뒤로 밀려 실제 상호작용 비용과 무관하게 상한을 넘긴다.
 */
const CLICK_BUDGET_MS = 500 * 1.2;
const LOAD_BUDGET_MS = 3000 * 1.2;

test.describe('S-03 뷰어 기본', () => {
  test('저해상도 모델이 예산 안에 뜨고 트리·모드 탭이 보인다', async ({ page }) => {
    await page.goto('/proto');
    const loadedAt = await waitForModel(page);
    console.log(`[perf] low.glb loaded at ${Math.round(loadedAt)} ms`);
    expect(loadedAt).toBeLessThan(LOAD_BUDGET_MS);
    await expect(page.getByRole('tree', { name: '부품 트리' })).toBeVisible();
    await expect(page.getByRole('tab', { name: '조립' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('loading-bar')).toHaveCount(0, { timeout: 30_000 }); // hi 로드까지 완료
  });

  test('클릭 드릴다운: 손목 → 그리퍼 → 그리퍼 바디, 각 단계 패널 0.5초 이내', async ({ page }) => {
    await page.goto('/proto');
    await waitForModel(page);
    await waitForHiAssets(page);
    const p = await projectNode(page, 'gripper-body');

    const t1 = await clickAndMeasure(page, p.x, p.y, 'J6 손목');
    expect(await selectedNodeId(page)).toBe('j6');
    // 패널이 열려도 캔버스 크기·투영은 그대로여야 한다
    const p2 = await projectNode(page, 'gripper-body');
    expect(Math.abs(p2.x - p.x)).toBeLessThan(2);
    await page.waitForTimeout(350); // 더블클릭 판정 회피
    const t2 = await clickAndMeasure(page, p.x, p.y, 'GP-86 평행 그리퍼');
    await page.waitForTimeout(350);
    const t3 = await clickAndMeasure(page, p.x, p.y, '그리퍼 바디');
    console.log(`[perf] click→panel ${Math.round(t1)} / ${Math.round(t2)} / ${Math.round(t3)} ms`);
    for (const t of [t1, t2, t3]) expect(t).toBeLessThan(CLICK_BUDGET_MS);

    // 브레드크럼·품번·트리 선택 동기화
    const panel = page.getByTestId('part-panel');
    await expect(panel.getByText('GP-86-BD')).toBeVisible();
    await expect(panel.getByRole('navigation', { name: '어셈블리 경로' })).toContainText('J6 손목');
    await expect(page.locator('.rl-tree-row.is-selected')).toContainText('그리퍼 바디');
    // 개요 탭 카탈로그 요약
    await expect(panel).toContainText('평행 그리퍼 본체');

    // Alt+클릭 → 상위 선택
    await page.waitForTimeout(350);
    await page.keyboard.down('Alt');
    await page.mouse.click(p.x, p.y);
    await page.keyboard.up('Alt');
    await expect(page.getByTestId('panel-name')).toHaveText('GP-86 평행 그리퍼');

    // 빈 곳(캔버스 좌상단 여백) 클릭 → 패널 닫힘
    await page.waitForTimeout(350);
    const canvas = (await page.locator('canvas').boundingBox())!;
    await page.mouse.click(canvas.x + 80, canvas.y + 160);
    await expect(page.getByTestId('part-panel')).toHaveCount(0);
  });

  test('트리에서 선택하면 3D 선택·패널·URL이 따라간다', async ({ page }) => {
    await page.goto('/proto');
    await waitForModel(page);
    await selectInTree(page, /J1 베이스/);
    await expect(page.getByTestId('panel-name')).toHaveText('J1 베이스');
    await selectInTree(page, /J1 감속기/);
    await expect(page.getByTestId('panel-name')).toHaveText('J1 감속기');
    await expect.poll(() => page.evaluate(() => location.search)).toContain('part=j1-reducer');
    // 트리 검색
    await page.getByLabel('부품 트리 검색').fill('jaw');
    await expect(page.locator('.rl-tree-row.is-match')).toHaveCount(2);
  });

  test('분해 슬라이더·격리·숨김·URL 상태', async ({ page }) => {
    await page.goto('/proto');
    await waitForModel(page);
    const before = await page.locator('canvas').screenshot();

    const slider = page.getByLabel('분해 정도');
    await slider.fill('60');
    await expect(page.getByRole('tab', { name: '분해' })).toHaveAttribute('aria-selected', 'true');
    await page.waitForTimeout(600);
    const after = await page.locator('canvas').screenshot();
    expect(Buffer.compare(before, after)).not.toBe(0);
    await expect.poll(() => page.evaluate(() => location.search)).toContain('explode=60');

    // 격리(I)·숨김(H) 단축키
    const p = await projectNode(page, 'base-plate');
    await page.mouse.click(p.x, p.y);
    await expect(page.getByTestId('panel-name')).toHaveText('J1 베이스');
    await page.locator('.rl-viewer').focus();
    await page.keyboard.press('i');
    await expect(page.getByRole('button', { name: '격리' })).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('h');
    await expect(page.getByRole('button', { name: /숨긴 부품 1개/ })).toBeVisible();
    await expect.poll(() => page.evaluate(() => location.search)).toContain('hide=j1');
    await page.getByRole('button', { name: /모두 보이기/ }).click();
    await expect(page.getByRole('button', { name: /숨긴 부품/ })).toHaveCount(0);

    // E 토글 → 조립
    await page.keyboard.press('e');
    await expect(page.getByRole('tab', { name: '조립' })).toHaveAttribute('aria-selected', 'true');
    // ? 안내
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog', { name: '단축키 안내' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('공유 링크 복원: 같은 부품·분해 정도·카메라로 열린다', async ({ page }) => {
    await page.goto('/proto?part=jaw-left&mode=explode&explode=60&cam=1500,1200,1500,300,600,0');
    await waitForModel(page);
    await expect(page.getByTestId('panel-name')).toHaveText('Jaw Left');
    await expect(page.getByLabel('분해 정도')).toHaveValue('60');
    const cam = await page.evaluate(() => {
      const rl = (window as unknown as { __rl: { store: { getState: () => { camera: { position: number[] } | null } } } }).__rl;
      return rl.store.getState().camera;
    });
    // 카메라 상태는 URL 값에서 시작한다 (초기 setCamera는 controls change 후 반영)
    expect(cam === null || Math.abs(cam.position[0]! - 1500) < 50).toBe(true);
    // 손상된 값은 무시
    await page.goto('/proto?part=<x>&mode=zzz&explode=abc');
    await waitForModel(page);
    await expect(page.getByTestId('part-panel')).toHaveCount(0);
    await expect(page.getByRole('tab', { name: '조립' })).toHaveAttribute('aria-selected', 'true');
  });
});

test.describe('S-08 내 설비 진입 (실물 상태)', () => {
  test('오버레이·범례·실물 상태 탭·트리 상태 점', async ({ page }) => {
    await page.goto('/proto?unit=1&overlay=1');
    await waitForModel(page);
    await expect(page.locator('.rl-legend')).toContainText('교체 필요');
    await selectInTree(page, /리니어 액추에이터/);
    await expect(page.getByTestId('panel-name')).toHaveText('리니어 액추에이터');
    await page.getByRole('tab', { name: '실물 상태' }).click();
    await expect(page.getByTestId('remaining-pct')).toHaveText('8%');
    await expect(page.getByTestId('part-panel')).toContainText('교체 필요');
    await expect(page.getByTestId('part-panel')).toContainText('예상 교체 2027-02');
    // 탭 유지: 다른 부품을 골라도 실물 상태 탭
    await selectInTree(page, /가이드 블록/);
    await expect(page.getByRole('tab', { name: '실물 상태' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('remaining-pct')).toHaveText('39%');
    // 사용량 없는 부품은 추정치를 보여주지 않는다
    await selectInTree(page, /케이블 하네스/);
    await expect(page.getByTestId('remaining-pct')).toHaveText('—');
    await expect(page.getByTestId('part-panel')).toContainText('사용량 데이터 없음');
    // 트리 상태 점 (어셈블리 롤업: J6 손목은 REPLACE)
    await expect(page.locator('.rl-tree-row', { hasText: 'J6 손목' }).locator('.rl-dot-replace')).toBeVisible();
    // 오버레이 끄기 → 범례 목록 사라짐
    await page.locator('.rl-legend input[type=checkbox]').uncheck();
    await expect(page.locator('.rl-legend ul')).toHaveCount(0);
  });

  test('카탈로그 진입에는 실물 탭·범례가 없다', async ({ page }) => {
    await page.goto('/proto');
    await waitForModel(page);
    await expect(page.locator('.rl-legend')).toHaveCount(0);
    await selectInTree(page, /리니어 액추에이터/);
    await expect(page.getByRole('tab', { name: '실물 상태' })).toHaveCount(0);
  });
});
