import type { ReactNode } from 'react';
import type { Manifest, ManifestNode, PartSummary, UnitStatus, ViewState, NodeUnitStatus } from '@robolens/shared';
import type { PanelTab } from './store';

export interface ViewerAssets {
  /** 기본 LOD GLB URL */
  low: string;
  /** topNodeId → 고해상도 GLB URL */
  hi: Record<string, string>;
}

export interface ViewerCapabilities {
  explode: boolean;
  section: boolean;
  measure: boolean;
  drawing: boolean;
  overlay: boolean;
}

export const DEFAULT_CAPABILITIES: ViewerCapabilities = {
  explode: true,
  section: false,
  measure: false,
  drawing: false,
  overlay: false,
};

/** 앱이 주입하는 패널 렌더러에 넘기는 컨텍스트 */
export interface PanelContext {
  node: ManifestNode;
  breadcrumb: ManifestNode[];
  part: PartSummary | null;
  unit: NodeUnitStatus | null;
  activeTab: PanelTab;
  setActiveTab(tab: PanelTab): void;
  select(nodeId: string | null): void;
  isolate(): void;
  isolated: boolean;
  close(): void;
}

export interface RobotViewerProps {
  manifest: Manifest;
  assets: ViewerAssets;
  unitStatus?: UnitStatus | null;
  initialState?: Partial<ViewState>;
  onStateChange?: (state: ViewState) => void;
  renderPanel?: (ctx: PanelContext) => ReactNode;
  capabilities?: Partial<ViewerCapabilities>;
  /** 부품 상세(S-05) 링크 생성. 없으면 버튼 숨김 */
  partHref?: (partNumber: string) => string;
  /** 공유 링크 복사 시 사용할 기준 URL (기본 location.href) */
  shareUrl?: (state: ViewState) => string;
  className?: string;
  /** 지정하면 window[debugGlobal]에 { store, sceneApi }를 노출한다 (E2E·디버그) */
  debugGlobal?: string;
}
