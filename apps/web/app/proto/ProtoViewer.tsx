'use client';
import { useEffect, useMemo, useState } from 'react';
import { Manifest, UnitStatus, decodeViewState, encodeViewState, type ViewState } from '@robolens/shared';
import { RobotViewer, type ViewerAssets } from '@robolens/viewer';

/**
 * 0단계 프로토타입 (계획서 13.1). 데이터 출처는 public/fixtures의 JSON·GLB.
 * 1단계에서는 이 컴포넌트가 api-client 훅 결과를 같은 props에 넣는 S-03으로 바뀐다.
 */

const BASE = '/fixtures/sample-arm';

type Loaded = { manifest: Manifest; unit: UnitStatus | null; assets: ViewerAssets };

export function ProtoViewer() {
  const [initial] = useState<ViewState>(() => decodeViewState(window.location.search.replace(/^\?/, '')));
  const [unitMode, setUnitMode] = useState<boolean>(() => !!initial.unitId);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        performance.mark?.('rl:fetch-start');
        const [mRes, sRes] = await Promise.all([fetch(`${BASE}/manifest.json`), unitMode ? fetch(`${BASE}/status.json`) : null]);
        if (!mRes.ok) throw new Error(`manifest ${mRes.status}`);
        const manifest = Manifest.parse(await mRes.json());
        const unit = sRes && sRes.ok ? UnitStatus.parse(await sRes.json()) : null;
        const hi: Record<string, string> = {};
        for (const n of manifest.nodes) if (n.hiAsset) hi[n.id] = `${BASE}/${n.hiAsset}`;
        if (!cancelled) {
          performance.mark?.('rl:manifest-loaded');
          setData({ manifest, unit, assets: { low: `${BASE}/low.glb`, hi } });
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [unitMode]);

  const onStateChange = useMemo(
    () => (state: ViewState) => {
      const q = encodeViewState(state);
      if (unitMode && !q.has('unit')) q.set('unit', '1');
      const next = `${window.location.pathname}${q.size ? `?${q}` : ''}`;
      if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', next);
    },
    [unitMode],
  );

  const initialState = useMemo<Partial<ViewState>>(() => {
    // S-08 진입(내 설비): 오버레이 기본 켬
    if (unitMode && !initial.overlayOn && !window.location.search.includes('overlay=0')) return { ...initial, overlayOn: true };
    return initial;
  }, [initial, unitMode]);

  return (
    <div className="proto-page">
      <div className="proto-bar">
        <strong>RoboLens</strong>
        <span>0단계 프로토타입 · {data?.manifest.robot.name ?? '…'}</span>
        <span className="spacer" />
        <label>
          <input
            type="checkbox"
            checked={unitMode}
            onChange={(e) => {
              const on = e.target.checked;
              setUnitMode(on);
              const q = new URLSearchParams(window.location.search);
              if (on) {
                q.set('unit', '1');
                q.set('overlay', '1');
              } else {
                q.delete('unit');
                q.delete('overlay');
              }
              window.history.replaceState(null, '', `${window.location.pathname}?${q}`);
            }}
            data-testid="unit-mode"
          />
          내 설비 모드 (실물 상태)
        </label>
        <a href="/">홈</a>
      </div>
      <div className="proto-viewer">
        {error ? (
          <p role="alert" style={{ padding: 16 }}>
            데이터를 불러오지 못했습니다: {error}. <code>pnpm fixtures</code>를 먼저 실행했는지 확인하세요.
          </p>
        ) : data ? (
          <RobotViewer
            key={unitMode ? 'unit' : 'catalog'}
            manifest={data.manifest}
            assets={data.assets}
            unitStatus={data.unit}
            initialState={initialState}
            onStateChange={onStateChange}
            partHref={(pn) => `/parts/${encodeURIComponent(pn)}`}
            debugGlobal="__rl"
          />
        ) : null}
      </div>
    </div>
  );
}
