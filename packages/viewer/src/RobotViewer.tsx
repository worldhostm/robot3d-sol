'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { ViewMode } from '@robolens/shared';
import { useStore } from 'zustand';
import { createViewerStore, useViewerStore, ViewerStoreContext, type ViewerStore } from './store';
import { SceneRoot } from './scene/SceneRoot';
import { NodeRegistry } from './scene/registry';
import type { SceneApi } from './scene/context';
import { PartTree } from './ui/PartTree';
import { Toolbar } from './ui/Toolbar';
import { PartPanel } from './ui/PartPanel';
import { FallbackList } from './ui/FallbackList';
import { ErrorBanner, HelpOverlay, HoverTooltip, Legend, LoadingBar } from './ui/Overlays';
import { useKeyboard } from './hooks/useKeyboard';
import { detectWebGL, type WebGLSupport } from './webgl';
import { DEFAULT_CAPABILITIES, type PanelContext, type RobotViewerProps } from './types';

/**
 * <RobotViewer/> (계획서 4.2 공개 API).
 * 데이터는 props로만 받는다. 서버 훅을 뷰어에 들이지 않는다.
 * 레이아웃: 좌 트리(280px, 접기) · 중앙 캔버스 · 우 패널(360px, 선택 시). 모바일은 시트.
 */
export function RobotViewer(props: RobotViewerProps) {
  const { manifest, assets, unitStatus = null, initialState, onStateChange, renderPanel, partHref, shareUrl, className, debugGlobal } = props;
  const capabilities = { ...DEFAULT_CAPABILITIES, overlay: !!unitStatus, ...props.capabilities };

  // 스토어는 매니페스트 버전마다 하나
  const store = useMemo(
    () => createViewerStore({ manifest, unitStatus, initialState }),
    [manifest.robot.versionId],
  );
  useEffect(() => {
    store.getState().setUnitStatus(unitStatus);
  }, [store, unitStatus]);

  const sceneApi = useMemo<SceneApi>(
    () => ({ registry: new NodeRegistry(), rootGroup: new THREE.Group(), screenshot: () => null, modelBox: null, projectNode: () => null }),
    [manifest.robot.versionId],
  );

  // 상태 변경 → URL (300ms 디바운스)
  useEffect(() => {
    if (!onStateChange) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = store.subscribe((s, prev) => {
      if (
        s.selectedNodeId === prev.selectedNodeId &&
        s.mode === prev.mode &&
        s.explode === prev.explode &&
        s.camera === prev.camera &&
        s.overlayOn === prev.overlayOn &&
        s.hiddenNodeIds === prev.hiddenNodeIds
      )
        return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => onStateChange(store.getState().toViewState()), 300);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [store, onStateChange]);

  // 테스트·디버그: window[debugGlobal] = { store, sceneApi }
  useEffect(() => {
    if (!debugGlobal) return;
    (window as unknown as Record<string, unknown>)[debugGlobal] = { store, sceneApi };
    return () => {
      delete (window as unknown as Record<string, unknown>)[debugGlobal];
    };
  }, [debugGlobal, store, sceneApi]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  useEffect(() => setContainer(containerRef.current), []);
  useKeyboard(store, container);

  const [webgl, setWebgl] = useState<WebGLSupport>('unknown');
  useEffect(() => setWebgl(detectWebGL()), []);

  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const apply = () => setCompact(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  const [treeOpen, setTreeOpen] = useState(true);
  useEffect(() => setTreeOpen(!compact), [compact]);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const hasPanel = useStore(store, (s) => !!s.selectedNodeId);

  return (
    <ViewerStoreContext.Provider value={store}>
      <div
        ref={containerRef}
        className={`rl-viewer${treeOpen ? '' : ' is-tree-collapsed'}${className ? ` ${className}` : ''}`}
        tabIndex={0}
        aria-label="3D 뷰어"
      >
        {webgl === 'none' ? (
          <FallbackList
            thumbUrl={manifest.robot.thumbUrl}
            reason="이 기기는 WebGL을 지원하지 않아 3D를 표시할 수 없습니다."
            panel={<PanelHost store={store} renderPanel={renderPanel} partHref={partHref} compact={false} expanded onToggle={() => undefined} />}
          />
        ) : (
          <>
            <aside className="rl-side" aria-label="부품 트리">
              <PartTree onNavigate={compact ? () => setTreeOpen(false) : undefined} />
              {compact ? (
                <button type="button" className="rl-btn rl-side-toggle" style={{ left: 'auto', right: 10 }} onClick={() => setTreeOpen(false)}>
                  닫기
                </button>
              ) : null}
            </aside>
            <div className={`rl-stage${hasPanel ? ' has-panel' : ''}`}>
              {webgl !== 'unknown' ? (
                <SceneRoot store={store} sceneApi={sceneApi} assets={assets} viewOffsetY={compact && !sheetExpanded ? 0.3 : 0} />
              ) : null}
              <button
                type="button"
                className="rl-btn rl-side-toggle"
                onClick={() => setTreeOpen((v) => !v)}
                aria-expanded={treeOpen}
                aria-label={treeOpen ? '부품 트리 접기' : '부품 트리 펼치기'}
              >
                ☰<span className="rl-btn-label"> 트리</span>
              </button>
              <ModeTabs capabilities={capabilities} />
              <HoverTooltip />
              <LoadingBar />
              <Legend />
              <ErrorBanner />
              <Toolbar sceneApi={sceneApi} capabilities={capabilities} compact={compact} containerRef={containerRef} shareUrl={shareUrl} />
              <HelpOverlay />
              {webgl === 'low' ? <div className="rl-error">저사양 그래픽 환경입니다. 고해상도 모델은 불러오지 않습니다.</div> : null}
              <PanelHost
                store={store}
                renderPanel={renderPanel}
                partHref={partHref}
                compact={compact}
                expanded={sheetExpanded}
                onToggle={() => setSheetExpanded((v) => !v)}
              />
            </div>
          </>
        )}
      </div>
    </ViewerStoreContext.Provider>
  );
}

function ModeTabs({ capabilities }: { capabilities: typeof DEFAULT_CAPABILITIES }) {
  const mode = useViewerStore((s) => s.mode);
  const setMode = useViewerStore((s) => s.setMode);
  const tabs: Array<{ id: ViewMode; label: string; enabled: boolean }> = [
    { id: 'assembled', label: '조립', enabled: true },
    { id: 'exploded', label: '분해', enabled: capabilities.explode },
    { id: 'section', label: '단면', enabled: capabilities.section },
    { id: 'drawing', label: '도면', enabled: capabilities.drawing },
  ];
  return (
    <div className="rl-modes" role="tablist" aria-label="보기 모드">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={mode === t.id}
          className={mode === t.id ? 'is-active' : ''}
          disabled={!t.enabled}
          title={t.enabled ? undefined : '2단계'}
          onClick={() => setMode(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function PanelHost({
  store,
  renderPanel,
  partHref,
  compact,
  expanded,
  onToggle,
}: {
  store: ViewerStore;
  renderPanel?: RobotViewerProps['renderPanel'];
  partHref?: RobotViewerProps['partHref'];
  compact: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const selectedNodeId = useViewerStore((s) => s.selectedNodeId);
  const breadcrumb = useViewerStore((s) => s.breadcrumb);
  const index = useViewerStore((s) => s.index);
  const unitStatus = useViewerStore((s) => s.unitStatus);
  const activeTab = useViewerStore((s) => s.activeTab);
  const isolatedNodeId = useViewerStore((s) => s.isolatedNodeId);
  if (!selectedNodeId) return null;
  const node = index.byId.get(selectedNodeId);
  if (!node) return null;
  const ctx: PanelContext = {
    node,
    breadcrumb,
    part: node.partNumber ? index.manifest.parts[node.partNumber] ?? null : null,
    unit: unitStatus?.byNodeId[selectedNodeId] ?? null,
    activeTab,
    setActiveTab: (t) => store.getState().setActiveTab(t),
    select: (id) => store.getState().selectNode(id),
    isolate: () => store.getState().toggleIsolate(),
    isolated: isolatedNodeId === selectedNodeId,
    close: () => store.getState().selectNode(null),
  };
  const content = renderPanel ? renderPanel(ctx) : <PartPanel ctx={ctx} partHref={partHref} />;
  if (!compact) return <>{content}</>;
  return (
    <div className={`rl-sheet${expanded ? ' is-expanded' : ''}`} onClick={(e) => {
      if ((e.target as HTMLElement).closest('.rl-panel-header')) onToggle();
    }}>
      {content}
    </div>
  );
}
