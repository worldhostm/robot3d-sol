import { useState } from 'react';
import { encodeViewState, type ViewState } from '@robolens/shared';
import { useViewerStore, useViewerStoreApi } from '../store.js';
import type { SceneApi } from '../scene/context.js';
import type { ViewerCapabilities } from '../types.js';

/**
 * 하단 툴바 (기획서 S-03): 시점 초기화, 정면/측면/윗면, 분해 슬라이더, 격리, 숨김 복원,
 * 체결 부품 포함, 상태 오버레이, 스크린샷, 공유 링크, 전체 화면.
 * 모바일은 자주 쓰는 4개(초기화·분해·격리·공유)만 노출하고 나머지는 더보기.
 */
export function Toolbar({
  sceneApi,
  capabilities,
  compact,
  containerRef,
  shareUrl,
}: {
  sceneApi: SceneApi;
  capabilities: ViewerCapabilities;
  compact: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
  shareUrl?: (state: ViewState) => string;
}) {
  const store = useViewerStoreApi();
  const explode = useViewerStore((s) => s.explode);
  const explodeScope = useViewerStore((s) => s.explodeScope);
  const selectedNodeId = useViewerStore((s) => s.selectedNodeId);
  const isolated = useViewerStore((s) => s.isolatedNodeId);
  const hiddenCount = useViewerStore((s) => s.hiddenNodeIds.size);
  const includeFasteners = useViewerStore((s) => s.includeFasteners);
  const overlayOn = useViewerStore((s) => s.overlayOn);
  const hasUnit = useViewerStore((s) => !!s.unitStatus);
  const [more, setMore] = useState(false);
  const [copied, setCopied] = useState(false);

  const s = () => store.getState();

  const share = async () => {
    const state = s().toViewState();
    const url = shareUrl ? shareUrl(state) : `${location.origin}${location.pathname}?${encodeViewState(state).toString()}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt('공유 링크', url);
    }
  };

  const screenshot = () => {
    const data = sceneApi.screenshot();
    if (!data) return;
    const a = document.createElement('a');
    a.href = data;
    a.download = `robolens-${Date.now()}.png`;
    a.click();
  };

  const fullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };

  const scopeName = explodeScope ? s().index.byId.get(explodeScope)?.name : null;

  return (
    <div className={`rl-toolbar${compact ? ' is-compact' : ''}`} role="toolbar" aria-label="뷰어 도구">
      <button type="button" className="rl-btn" onClick={() => s().requestCamera({ kind: 'reset' })} title="시점 초기화 (F)">
        ⟲<span className="rl-btn-label">초기화</span>
      </button>
      {!compact || more ? (
        <div className="rl-btn-group" aria-label="시점">
          <button type="button" className="rl-btn" onClick={() => s().requestCamera({ kind: 'preset', view: 'front' })}>정면</button>
          <button type="button" className="rl-btn" onClick={() => s().requestCamera({ kind: 'preset', view: 'side' })}>측면</button>
          <button type="button" className="rl-btn" onClick={() => s().requestCamera({ kind: 'preset', view: 'top' })}>윗면</button>
        </div>
      ) : null}
      {capabilities.explode ? (
        <label className="rl-explode" title={scopeName ? `${scopeName}만 분해 (E)` : '분해 (E)'}>
          <span className="rl-btn-label">분해{scopeName ? ` · ${scopeName}` : ''}</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(explode * 100)}
            onChange={(e) => s().setExplode(Number(e.target.value) / 100)}
            aria-label="분해 정도"
          />
          <span className="rl-explode-val">{Math.round(explode * 100)}%</span>
        </label>
      ) : null}
      <button
        type="button"
        className={`rl-btn${isolated ? ' is-active' : ''}`}
        disabled={!selectedNodeId && !isolated}
        onClick={() => s().toggleIsolate()}
        aria-pressed={!!isolated}
        title="이 부품만 보기 (I)"
      >
        ◧<span className="rl-btn-label">격리</span>
      </button>
      {hiddenCount > 0 ? (
        <button type="button" className="rl-btn" onClick={() => s().showAll()}>
          숨긴 부품 {hiddenCount}개 · 모두 보이기
        </button>
      ) : null}
      {!compact || more ? (
        <>
          <button
            type="button"
            className={`rl-btn${includeFasteners ? ' is-active' : ''}`}
            aria-pressed={includeFasteners}
            onClick={() => s().setIncludeFasteners(!includeFasteners)}
            title="볼트·와셔를 클릭 대상에 포함"
          >
            🔩<span className="rl-btn-label">체결 부품 포함</span>
          </button>
          {hasUnit && capabilities.overlay ? (
            <button
              type="button"
              className={`rl-btn${overlayOn ? ' is-active' : ''}`}
              aria-pressed={overlayOn}
              onClick={() => s().setOverlay(!overlayOn)}
              title="잔여 수명 색상 오버레이"
            >
              ●<span className="rl-btn-label">상태 색상</span>
            </button>
          ) : null}
          <button type="button" className="rl-btn" onClick={screenshot} title="스크린샷">
            📷<span className="rl-btn-label">스크린샷</span>
          </button>
        </>
      ) : null}
      <button type="button" className="rl-btn" onClick={share} title="공유 링크 복사">
        🔗<span className="rl-btn-label">{copied ? '복사됨' : '공유'}</span>
      </button>
      {!compact || more ? (
        <button type="button" className="rl-btn" onClick={fullscreen} title="전체 화면">
          ⛶<span className="rl-btn-label">전체 화면</span>
        </button>
      ) : null}
      {compact ? (
        <button type="button" className="rl-btn" onClick={() => setMore((m) => !m)} aria-expanded={more}>
          {more ? '접기' : '더보기'}
        </button>
      ) : null}
      <button type="button" className="rl-btn rl-btn-help" onClick={() => s().setHelpOpen(true)} title="단축키 안내 (?)">
        ?
      </button>
    </div>
  );
}
