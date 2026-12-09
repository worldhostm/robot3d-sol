import { createStore, type StoreApi } from 'zustand/vanilla';
import { useStore } from 'zustand';
import { createContext, useContext } from 'react';
import {
  DEFAULT_VIEW_STATE,
  ancestorsOf,
  canScopeExplode,
  indexManifest,
  resolveSelection,
  rollupStatuses,
  selectDirect,
  selectParent,
  type CameraState,
  type LifeStatus,
  type Manifest,
  type ManifestIndex,
  type ManifestNode,
  type UnitStatus,
  type ViewMode,
  type ViewState,
} from '@robolens/shared';

/**
 * 뷰어 스토어 (계획서 4.2). 3D·트리·패널은 모두 이 스토어의 selectedNodeId 하나를 바라본다.
 * 뷰어 인스턴스마다 스토어를 하나 만든다(S-06 비교에서 뷰어 여러 개).
 */

export type LoadState = 'idle' | 'loading' | 'done' | 'error';
export type PanelTab = 'overview' | 'unit' | 'history' | 'docs';

export interface ViewerState {
  index: ManifestIndex;
  unitStatus: UnitStatus | null;
  /** nodeId → 표시용 상태 (어셈블리는 자손 중 가장 나쁜 상태) */
  statusByNode: ReadonlyMap<string, LifeStatus>;

  selectedNodeId: string | null;
  /** 패널 브레드크럼 (루트 제외) */
  breadcrumb: ManifestNode[];
  hoverNodeId: string | null;
  /** 호버 툴팁 위치 (캔버스 기준 px) */
  hoverScreen: { x: number; y: number } | null;
  pinnedNodeIds: string[];
  mode: ViewMode;
  explode: number;
  explodeScope: string | null;
  hiddenNodeIds: ReadonlySet<string>;
  isolatedNodeId: string | null;
  includeFasteners: boolean;
  overlayOn: boolean;
  activeTab: PanelTab;
  camera: CameraState | null;
  /** 카메라 요청 (fit 등). 소비자가 처리 후 null로 되돌린다 */
  cameraRequest: CameraRequest | null;
  /** URL에서 카메라를 복원했으면 로드 후 자동 reset을 하지 않는다 */
  hasInitialCamera: boolean;
  loading: { low: LoadState; lowProgress: number; hi: Record<string, LoadState> };
  error: string | null;
  /** 변경 감지용 (explode·hidden·isolate·overlay 중 하나라도 바뀌면 증가) */
  sceneVersion: number;
  helpOpen: boolean;
}

export type CameraRequest =
  | { kind: 'fit'; nodeId: string | null }
  | { kind: 'reset' }
  | { kind: 'preset'; view: 'front' | 'side' | 'top' | 'iso' }
  | { kind: 'restore'; camera: CameraState };

export interface ViewerActions {
  clickHits(hits: readonly string[], opts?: { alt?: boolean }): void;
  selectNode(nodeId: string | null): void;
  selectParentOfCurrent(): void;
  setHover(nodeId: string | null, screen?: { x: number; y: number } | null): void;
  /** 씬 재질·변위 재적용 요청 (hi-res 스왑 등) */
  bumpScene(): void;
  setMode(mode: ViewMode): void;
  setExplode(t: number): void;
  toggleExplode(): void;
  toggleHidden(nodeId: string): void;
  hideSelected(): void;
  showAll(): void;
  toggleIsolate(): void;
  setIncludeFasteners(v: boolean): void;
  setOverlay(v: boolean): void;
  setActiveTab(tab: PanelTab): void;
  togglePin(nodeId: string): void;
  setCamera(cam: CameraState): void;
  requestCamera(req: CameraRequest | null): void;
  setLowLoading(state: LoadState, progress?: number): void;
  setHiLoading(topId: string, state: LoadState): void;
  setError(msg: string | null): void;
  setHelpOpen(v: boolean): void;
  setUnitStatus(unit: UnitStatus | null): void;
  toViewState(): ViewState;
}

export type ViewerStore = StoreApi<ViewerState & ViewerActions>;

export interface CreateStoreOptions {
  manifest: Manifest;
  unitStatus?: UnitStatus | null;
  initialState?: Partial<ViewState>;
}

export function createViewerStore(opts: CreateStoreOptions): ViewerStore {
  const index = indexManifest(opts.manifest);
  const init: ViewState = { ...DEFAULT_VIEW_STATE, ...opts.initialState };
  const unit = opts.unitStatus ?? null;
  const initialSel = init.selectedNodeId ? selectDirect(index, init.selectedNodeId) : null;

  return createStore<ViewerState & ViewerActions>()((set, get) => {
    const bump = () => ({ sceneVersion: get().sceneVersion + 1 });
    const applySelection = (nodeId: string | null, breadcrumb: ManifestNode[]) => {
      const prev = get();
      // 분해 scope는 선택이 어셈블리일 때만 유지
      const explodeScope = nodeId && canScopeExplode(index, nodeId) ? nodeId : null;
      set({
        selectedNodeId: nodeId,
        breadcrumb,
        explodeScope,
        // 격리 중에 다른 부품을 고르면 격리 대상도 따라간다
        isolatedNodeId: prev.isolatedNodeId && nodeId ? nodeId : prev.isolatedNodeId && !nodeId ? null : prev.isolatedNodeId,
        ...(explodeScope !== prev.explodeScope || prev.isolatedNodeId ? bump() : {}),
      });
    };

    return {
      index,
      unitStatus: unit,
      statusByNode: unit ? rollupStatuses(index, unit) : new Map(),
      selectedNodeId: initialSel?.nodeId ?? null,
      breadcrumb: initialSel?.breadcrumb ?? [],
      hoverNodeId: null,
      hoverScreen: null,
      pinnedNodeIds: [],
      mode: init.mode,
      explode: init.mode === 'exploded' ? init.explode || 1 : init.explode,
      explodeScope: initialSel && canScopeExplode(index, initialSel.nodeId) ? initialSel.nodeId : null,
      hiddenNodeIds: new Set(init.hiddenNodeIds),
      isolatedNodeId: null,
      includeFasteners: false,
      overlayOn: !!unit && init.overlayOn,
      activeTab: 'overview',
      camera: init.camera,
      cameraRequest: init.camera ? { kind: 'restore', camera: init.camera } : null,
      hasInitialCamera: !!init.camera,
      loading: { low: 'idle', lowProgress: 0, hi: {} },
      error: null,
      sceneVersion: 0,
      helpOpen: false,

      clickHits(hits, o) {
        const s = get();
        // 숨긴 노드(와 그 자손)는 클릭 대상에서 제외
        const visible = hits.filter((id) => !ancestorsOf(index, id).some((a) => s.hiddenNodeIds.has(a.id)));
        if (o?.alt && s.selectedNodeId) {
          const r = selectParent(index, s.selectedNodeId);
          if (r) applySelection(r.nodeId, r.breadcrumb);
          return;
        }
        const r = resolveSelection(index, visible, s.selectedNodeId, { includeFasteners: s.includeFasteners });
        if (r) applySelection(r.nodeId, r.breadcrumb);
      },
      selectNode(nodeId) {
        if (nodeId === null) {
          applySelection(null, []);
          return;
        }
        const r = selectDirect(index, nodeId);
        if (r) applySelection(r.nodeId, r.breadcrumb);
      },
      selectParentOfCurrent() {
        const sel = get().selectedNodeId;
        if (!sel) return;
        const r = selectParent(index, sel);
        if (r) applySelection(r.nodeId, r.breadcrumb);
      },
      setHover(nodeId, screen) {
        const s = get();
        if (s.hoverNodeId !== nodeId || (screen !== undefined && screen !== s.hoverScreen)) {
          set({ hoverNodeId: nodeId, hoverScreen: nodeId ? (screen ?? s.hoverScreen) : null });
        }
      },
      bumpScene() {
        set(bump());
      },
      setMode(mode) {
        const s = get();
        if (mode === 'exploded' && s.explode === 0) set({ mode, explode: 1, ...bump() });
        else if (mode !== 'exploded' && s.mode === 'exploded') set({ mode, explode: 0, ...bump() });
        else set({ mode });
      },
      setExplode(t) {
        const v = Math.min(1, Math.max(0, t));
        const s = get();
        set({ explode: v, mode: v > 0 ? 'exploded' : s.mode === 'exploded' ? 'assembled' : s.mode, ...bump() });
      },
      toggleExplode() {
        get().setMode(get().mode === 'exploded' ? 'assembled' : 'exploded');
      },
      toggleHidden(nodeId) {
        const next = new Set(get().hiddenNodeIds);
        if (next.has(nodeId)) next.delete(nodeId);
        else next.add(nodeId);
        set({ hiddenNodeIds: next, ...bump() });
      },
      hideSelected() {
        const sel = get().selectedNodeId;
        if (!sel) return;
        const next = new Set(get().hiddenNodeIds);
        next.add(sel);
        set({ hiddenNodeIds: next, selectedNodeId: null, breadcrumb: [], explodeScope: null, ...bump() });
      },
      showAll() {
        if (get().hiddenNodeIds.size === 0) return;
        set({ hiddenNodeIds: new Set(), ...bump() });
      },
      toggleIsolate() {
        const s = get();
        if (s.isolatedNodeId) set({ isolatedNodeId: null, ...bump() });
        else if (s.selectedNodeId) set({ isolatedNodeId: s.selectedNodeId, ...bump() });
      },
      setIncludeFasteners(v) {
        set({ includeFasteners: v });
      },
      setOverlay(v) {
        if (!get().unitStatus) return;
        set({ overlayOn: v, ...bump() });
      },
      setActiveTab(tab) {
        set({ activeTab: tab });
      },
      togglePin(nodeId) {
        const pins = get().pinnedNodeIds;
        if (pins.includes(nodeId)) set({ pinnedNodeIds: pins.filter((p) => p !== nodeId) });
        else set({ pinnedNodeIds: [...pins, nodeId].slice(-2) });
      },
      setCamera(cam) {
        set({ camera: cam });
      },
      requestCamera(req) {
        set({ cameraRequest: req });
      },
      setLowLoading(state, progress) {
        set((s) => ({ loading: { ...s.loading, low: state, lowProgress: progress ?? s.loading.lowProgress } }));
      },
      setHiLoading(topId, state) {
        set((s) => ({ loading: { ...s.loading, hi: { ...s.loading.hi, [topId]: state } } }));
      },
      setError(msg) {
        set({ error: msg });
      },
      setHelpOpen(v) {
        set({ helpOpen: v });
      },
      setUnitStatus(u) {
        set({ unitStatus: u, statusByNode: u ? rollupStatuses(index, u) : new Map(), overlayOn: u ? get().overlayOn : false, ...bump() });
      },
      toViewState() {
        const s = get();
        return {
          selectedNodeId: s.selectedNodeId,
          mode: s.mode,
          explode: s.explode,
          camera: s.camera,
          unitId: s.unitStatus?.robotUnitId ?? null,
          overlayOn: s.overlayOn,
          hiddenNodeIds: [...s.hiddenNodeIds],
        };
      },
    };
  });
}

export const ViewerStoreContext = createContext<ViewerStore | null>(null);

export function useViewerStore<T>(selector: (s: ViewerState & ViewerActions) => T): T {
  const store = useContext(ViewerStoreContext);
  if (!store) throw new Error('ViewerStoreContext missing');
  return useStore(store, selector);
}

export function useViewerStoreApi(): ViewerStore {
  const store = useContext(ViewerStoreContext);
  if (!store) throw new Error('ViewerStoreContext missing');
  return store;
}
