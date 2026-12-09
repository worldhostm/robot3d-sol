import type { Vec3 } from './manifest.js';

/**
 * 공유 링크 URL 상태 코덱 (계획서 6.5).
 * /robots/{slug}/view?part=&mode=&explode=&cam=x,y,z,tx,ty,tz&unit=&overlay=1&hide=a,b
 * 디코드 실패 값은 무시하고 기본값을 쓴다(링크가 깨지지 않게).
 */

export const VIEW_MODES = ['assembled', 'exploded', 'section', 'drawing'] as const;
export type ViewMode = (typeof VIEW_MODES)[number];

export interface CameraState {
  position: Vec3;
  target: Vec3;
}

export interface ViewState {
  selectedNodeId: string | null;
  mode: ViewMode;
  /** 0~1 */
  explode: number;
  camera: CameraState | null;
  unitId: string | null;
  overlayOn: boolean;
  hiddenNodeIds: string[];
}

export const DEFAULT_VIEW_STATE: ViewState = {
  selectedNodeId: null,
  mode: 'assembled',
  explode: 0,
  camera: null,
  unitId: null,
  overlayOn: false,
  hiddenNodeIds: [],
};

const MODE_PARAM: Record<ViewMode, string> = {
  assembled: 'assembled',
  exploded: 'explode',
  section: 'section',
  drawing: 'drawing',
};
const PARAM_MODE: Record<string, ViewMode> = Object.fromEntries(
  Object.entries(MODE_PARAM).map(([k, v]) => [v, k as ViewMode]),
);

export const MAX_HIDDEN_IN_URL = 20;
const NODE_ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;

export function encodeViewState(state: ViewState): URLSearchParams {
  const p = new URLSearchParams();
  if (state.selectedNodeId) p.set('part', state.selectedNodeId);
  if (state.mode !== 'assembled') p.set('mode', MODE_PARAM[state.mode]);
  const explodePct = Math.round(Math.min(1, Math.max(0, state.explode)) * 100);
  if (explodePct > 0) p.set('explode', String(explodePct));
  if (state.camera) {
    const v = [...state.camera.position, ...state.camera.target].map((n) => String(Math.round(n)));
    p.set('cam', v.join(','));
  }
  if (state.unitId) p.set('unit', state.unitId);
  if (state.overlayOn) p.set('overlay', '1');
  if (state.hiddenNodeIds.length > 0 && state.hiddenNodeIds.length <= MAX_HIDDEN_IN_URL) {
    p.set('hide', state.hiddenNodeIds.join(','));
  }
  return p;
}

function parseVec6(s: string | null): CameraState | null {
  if (!s) return null;
  const parts = s.split(',');
  if (parts.length !== 6) return null;
  const nums = parts.map((x) => Number(x));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  return {
    position: [nums[0]!, nums[1]!, nums[2]!],
    target: [nums[3]!, nums[4]!, nums[5]!],
  };
}

export function decodeViewState(params: URLSearchParams | string): ViewState {
  const p = typeof params === 'string' ? new URLSearchParams(params) : params;
  const part = p.get('part');
  const modeRaw = p.get('mode');
  const explodeRaw = Number(p.get('explode'));
  const hide = (p.get('hide') ?? '')
    .split(',')
    .filter((id) => NODE_ID_RE.test(id))
    .slice(0, MAX_HIDDEN_IN_URL);
  const unit = p.get('unit');

  return {
    selectedNodeId: part && NODE_ID_RE.test(part) ? part : null,
    mode: (modeRaw && PARAM_MODE[modeRaw]) || 'assembled',
    explode: Number.isFinite(explodeRaw) ? Math.min(100, Math.max(0, Math.round(explodeRaw))) / 100 : 0,
    camera: parseVec6(p.get('cam')),
    unitId: unit && NODE_ID_RE.test(unit) ? unit : null,
    overlayOn: p.get('overlay') === '1',
    hiddenNodeIds: hide,
  };
}
