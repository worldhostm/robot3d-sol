import { describe, expect, it } from 'vitest';
import { DEFAULT_VIEW_STATE, decodeViewState, encodeViewState, type ViewState } from '../src/view-state.js';

describe('URL 상태 코덱', () => {
  const full: ViewState = {
    selectedNodeId: 'jaw-left',
    mode: 'exploded',
    explode: 0.6,
    camera: { position: [1200.4, 800.6, -300], target: [0, 400, 0] },
    unitId: 'unit_01',
    overlayOn: true,
    hiddenNodeIds: ['a', 'b'],
  };

  it('인코드 → 디코드 왕복', () => {
    const q = encodeViewState(full).toString();
    expect(q).toBe('part=jaw-left&mode=explode&explode=60&cam=1200%2C801%2C-300%2C0%2C400%2C0&unit=unit_01&overlay=1&hide=a%2Cb');
    const back = decodeViewState(q);
    expect(back).toEqual({ ...full, camera: { position: [1200, 801, -300], target: [0, 400, 0] } });
  });

  it('기본 상태는 빈 쿼리', () => {
    expect(encodeViewState(DEFAULT_VIEW_STATE).toString()).toBe('');
    expect(decodeViewState('')).toEqual(DEFAULT_VIEW_STATE);
  });

  it('손상된 값은 무시하고 기본값을 쓴다', () => {
    const s = decodeViewState('part=<script>&mode=flying&explode=abc&cam=1,2,3&overlay=yes&hide=ok,bad id,x');
    expect(s.selectedNodeId).toBeNull();
    expect(s.mode).toBe('assembled');
    expect(s.explode).toBe(0);
    expect(s.camera).toBeNull();
    expect(s.overlayOn).toBe(false);
    expect(s.hiddenNodeIds).toEqual(['ok', 'x']);
  });

  it('분해 정도는 0~100 정수로 클램프', () => {
    expect(decodeViewState('explode=250').explode).toBe(1);
    expect(decodeViewState('explode=-5').explode).toBe(0);
    expect(encodeViewState({ ...DEFAULT_VIEW_STATE, explode: 1.7 }).get('explode')).toBe('100');
  });

  it('숨김 20개 초과는 URL에 담지 않는다', () => {
    const many = Array.from({ length: 21 }, (_, i) => `n${i}`);
    expect(encodeViewState({ ...DEFAULT_VIEW_STATE, hiddenNodeIds: many }).has('hide')).toBe(false);
    expect(decodeViewState(`hide=${many.join(',')}`).hiddenNodeIds).toHaveLength(20);
  });
});
