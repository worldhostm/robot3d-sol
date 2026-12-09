import { useEffect, useMemo, useRef, useState } from 'react';
import { ancestorsOf, type LifeStatus, type ManifestNode } from '@robolens/shared';
import { useViewerStore } from '../store.js';

/**
 * 부품 트리 (계획서 4.2 PartTree, 기획서 "트리와 3D 연동").
 * - 항목 hover → 3D 외곽선 (선택 아님), 클릭 → 선택 + 카메라 이동
 * - 3D에서 선택되면 경로를 펼치고 스크롤
 * - 검색: 이름·품번. 눈 아이콘: 숨김. 상태 점: 오버레이 켜짐 시
 * 0단계는 노드 수백 개 규모라 가상 스크롤 없이 구현. 수천 개 모델은 1단계에서 react-virtuoso로 교체.
 */

export function PartTree({ onNavigate }: { onNavigate?: () => void }) {
  const index = useViewerStore((s) => s.index);
  const selectedNodeId = useViewerStore((s) => s.selectedNodeId);
  const hiddenNodeIds = useViewerStore((s) => s.hiddenNodeIds);
  const statusByNode = useViewerStore((s) => s.statusByNode);
  const overlayOn = useViewerStore((s) => s.overlayOn);
  const selectNode = useViewerStore((s) => s.selectNode);
  const setHover = useViewerStore((s) => s.setHover);
  const toggleHidden = useViewerStore((s) => s.toggleHidden);
  const requestCamera = useViewerStore((s) => s.requestCamera);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(index.topLevelIds));
  const listRef = useRef<HTMLUListElement>(null);

  // 선택 경로 자동 펼침 + 스크롤
  useEffect(() => {
    if (!selectedNodeId) return;
    const path = ancestorsOf(index, selectedNodeId).map((n) => n.id);
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const id of path) next.add(id);
      return next;
    });
    requestAnimationFrame(() => {
      const el = listRef.current?.querySelector<HTMLElement>(`[data-node-id="${selectedNodeId}"]`);
      el?.scrollIntoView({ block: 'nearest' });
    });
  }, [selectedNodeId, index]);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q) return null;
    const set = new Set<string>();
    for (const n of index.manifest.nodes) {
      if (n.name.toLowerCase().includes(q) || n.partNumber?.toLowerCase().includes(q)) {
        for (const a of ancestorsOf(index, n.id)) set.add(a.id);
      }
    }
    return set;
  }, [q, index]);

  const root = index.byId.get(index.rootId)!;

  const renderNode = (node: ManifestNode): React.ReactNode => {
    if (matches && !matches.has(node.id)) return null;
    const kids = index.children.get(node.id) ?? [];
    const isOpen = matches ? true : expanded.has(node.id);
    const hidden = hiddenNodeIds.has(node.id);
    const status: LifeStatus | undefined = overlayOn ? statusByNode.get(node.id) : undefined;
    const selected = node.id === selectedNodeId;
    const isMatch = !!q && (node.name.toLowerCase().includes(q) || node.partNumber?.toLowerCase().includes(q));
    return (
      <li key={node.id} role="treeitem" aria-expanded={kids.length ? isOpen : undefined} aria-selected={selected}>
        <div
          className={`rl-tree-row${selected ? ' is-selected' : ''}${hidden ? ' is-hidden' : ''}${isMatch ? ' is-match' : ''}`}
          data-node-id={node.id}
          style={{ paddingLeft: 8 + (node.depth - 1) * 14 }}
          onMouseEnter={() => setHover(node.id, null)}
          onMouseLeave={() => setHover(null, null)}
        >
          {kids.length ? (
            <button
              type="button"
              className="rl-tree-toggle"
              aria-label={isOpen ? '접기' : '펼치기'}
              onClick={() =>
                setExpanded((prev) => {
                  const next = new Set(prev);
                  if (next.has(node.id)) next.delete(node.id);
                  else next.add(node.id);
                  return next;
                })
              }
            >
              {isOpen ? '▾' : '▸'}
            </button>
          ) : (
            <span className="rl-tree-toggle" aria-hidden />
          )}
          <button
            type="button"
            className="rl-tree-label"
            onClick={() => {
              selectNode(node.id);
              requestCamera({ kind: 'fit', nodeId: node.id });
              onNavigate?.();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                selectNode(node.id);
                requestCamera({ kind: 'fit', nodeId: node.id });
              }
            }}
          >
            {node.isFastener ? <span className="rl-tree-tag">체결</span> : null}
            <span className="rl-tree-name">{node.name}</span>
            {node.partNumber && !node.isFastener ? <span className="rl-tree-pn">{node.partNumber}</span> : null}
          </button>
          {status && status !== 'UNKNOWN' ? (
            <span className={`rl-dot rl-dot-${status.toLowerCase()}`} title={STATUS_LABEL[status]} aria-label={STATUS_LABEL[status]} />
          ) : null}
          <button
            type="button"
            className="rl-tree-eye"
            aria-label={hidden ? '보이기' : '숨기기'}
            aria-pressed={hidden}
            onClick={() => toggleHidden(node.id)}
          >
            {hidden ? '◌' : '◉'}
          </button>
        </div>
        {kids.length && isOpen ? (
          <ul role="group" className="rl-tree-group">
            {kids.map(renderNode)}
          </ul>
        ) : null}
      </li>
    );
  };

  return (
    <div className="rl-tree">
      <div className="rl-tree-search">
        <input
          type="search"
          placeholder="부품명·품번 검색"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="부품 트리 검색"
        />
      </div>
      <ul ref={listRef} role="tree" aria-label="부품 트리" className="rl-tree-list">
        <li role="treeitem" aria-expanded>
          <div className="rl-tree-row rl-tree-root">
            <span className="rl-tree-name">{root.name}</span>
          </div>
          <ul role="group" className="rl-tree-group">
            {(index.children.get(root.id) ?? []).map(renderNode)}
          </ul>
        </li>
      </ul>
    </div>
  );
}

export const STATUS_LABEL: Record<LifeStatus, string> = {
  OK: '정상',
  WARN: '주의',
  REPLACE: '교체 필요',
  UNKNOWN: '데이터 없음',
};
