import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  useReactFlow,
  type Edge,
  type NodeMouseHandler,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  GitFork,
  Search,
  RotateCcw,
  Users,
  UserCheck,
  Lock,
  Unlock,
  LayoutGrid,
} from 'lucide-react';
import axiosClient from '../api/axiosClient';
import CustomMemberNode from '../components/CustomMemberNode';
import SpouseEdge from '../components/SpouseEdge';
import CoupleBracketEdge from '../components/CoupleBracketEdge';
import MemberDetailDrawer from '../components/MemberDetailDrawer';
import MemberModal, { type MemberItem } from '../components/MemberModal';
import {
  getMemberNodeDimensions,
  recalculateCoupleAnchors,
  type FamilyMemberNode,
  type TreeGraphNode,
} from '../utils/treeLayout';
import {
  buildTreeByMode,
  type BranchInfo,
  type CardDensityMode,
  type TreeRenderStyle,
  type TreeScope,
} from '../utils/treeTransformer';
import { matchesVietnameseQuery } from '../utils/vietnameseSearch';

interface TreeApiResponse {
  clan?: {
    id: number;
    name: string;
    is_demo: boolean;
  } | null;
  nodes: FamilyMemberNode[];
  edges: Edge[];
}

interface FamilyTreePageProps {
  isDemo?: boolean;
}

interface ManualDragState {
  layoutKey: string;
  positions: Record<string, { x: number; y: number }>;
}

/** Điểm neo ẩn (1x1px) đặt dưới trung điểm cặp Cha–Mẹ để nối khung chữ U và thả dây xuống con */
function CoupleAnchorNodeComponent() {
  return (
    <div className="w-px h-px pointer-events-none relative">
      <Handle
        type="target"
        position={Position.Top}
        id="top"
        className="!w-0 !h-0 !min-w-0 !min-h-0 !border-0 !bg-transparent"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        className="!w-0 !h-0 !min-w-0 !min-h-0 !border-0 !bg-transparent"
      />
    </div>
  );
}

const nodeTypes = {
  customMemberNode: CustomMemberNode,
  coupleAnchor: CoupleAnchorNodeComponent,
};

const edgeTypes = {
  spouseEdge: SpouseEdge,
  coupleBracketEdge: CoupleBracketEdge,
};

function FamilyTreeCanvas({ isDemo = false }: FamilyTreePageProps) {
  const { setCenter, fitView } = useReactFlow();

  // Trạng thái tìm kiếm + điều hướng bàn phím (Task 6.2)
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(0);
  const suggestionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Trạng thái chọn / highlight / Drawer / Modal
  const [highlightedNodeId, setHighlightedNodeId] = useState<string | null>(null);
  const [selectedDrawerMemberId, setSelectedDrawerMemberId] = useState<string | null>(null);
  const [editingFullMember, setEditingFullMember] = useState<MemberItem | null>(null);

  // Điều khiển 4 chế độ (Task 6.1) + Mật độ thẻ Ngang/Dọc & Khóa kéo thả (Task 6.2)
  const [treeStyle, setTreeStyle] = useState<TreeRenderStyle>('FULL');
  const [scope, setScope] = useState<TreeScope>('ALL');
  const [cardDensityMode, setCardDensityMode] = useState<CardDensityMode>('AUTO');
  const [rootMemberId, setRootMemberId] = useState<string>('');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [centerMemberId, setCenterMemberId] = useState<string>('');
  const [isDragUnlocked, setIsDragUnlocked] = useState(false);
  const [relayoutNonce, setRelayoutNonce] = useState(0);
  const [dragState, setDragState] = useState<ManualDragState>({
    layoutKey: '',
    positions: {},
  });

  const { data: branches = [] } = useQuery<BranchInfo[]>({
    queryKey: ['branches', isDemo ? 'demo' : 'private'],
    queryFn: async () => {
      const res = await axiosClient.get(isDemo ? '/branches/?demo=true' : '/branches/');
      return Array.isArray(res.data) ? res.data : res.data?.results || [];
    },
  });

  const { data, isLoading, isError } = useQuery<TreeApiResponse>({
    queryKey: ['family-tree', isDemo ? 'demo' : 'private'],
    queryFn: async () => {
      const res = await axiosClient.get(isDemo ? '/tree/?demo=true' : '/tree/');
      return res.data;
    },
  });

  const branchNameMap = useMemo(
    () => new Map<number, string>(branches.map((b) => [b.id, b.name])),
    [branches]
  );

  // Dữ liệu gốc (chưa lọc) dùng chung cho Drawer & danh sách dropdown
  const { baseNodes, baseEdges } = useMemo(() => {
    const rawNodes: FamilyMemberNode[] = (data?.nodes || []).map((node) => ({
      ...node,
      type: 'customMemberNode',
      data: {
        ...node.data,
        branch_name:
          node.data.branch_name ||
          (node.data.branch_id ? branchNameMap.get(node.data.branch_id) || null : null),
      },
    }));

    const validIds = new Set(rawNodes.map((n) => n.id));
    const rawEdges: Edge[] = (data?.edges || [])
      .filter((e) => validIds.has(e.source) && validIds.has(e.target))
      .map((e) => {
        const isSpouse =
          e.type === 'spouseEdge' ||
          e.id.startsWith('edge-h') ||
          e.id.startsWith('e-spouse-') ||
          Boolean(e.style?.strokeDasharray);
        return isSpouse ? { ...e, type: 'spouseEdge' } : e;
      });

    return { baseNodes: rawNodes, baseEdges: rawEdges };
  }, [data, branchNameMap]);

  // Chạy đường ống biến đổi 4 chế độ + bố cục FamilyUnit + biến thể thẻ Ngang/Dọc
  const transformed = useMemo(() => {
    return buildTreeByMode(baseNodes, baseEdges, {
      scope,
      style: treeStyle,
      cardDensityMode,
      rootMemberId: rootMemberId || null,
      branchId: selectedBranchId ? Number(selectedBranchId) : null,
      branches,
      bloodlineCenterId: centerMemberId || null,
    });
  }, [
    baseNodes,
    baseEdges,
    scope,
    treeStyle,
    cardDensityMode,
    rootMemberId,
    selectedBranchId,
    branches,
    centerMemberId,
  ]);

  const edges = transformed.edges;

  // Khóa định danh cấu hình layout hiện tại: khi đổi chế độ hoặc bấm Sắp xếp lại, tọa độ kéo tay tự reset
  const layoutKey = `${scope}|${treeStyle}|${cardDensityMode}|${rootMemberId}|${selectedBranchId}|${centerMemberId}|${transformed.visibleMemberCount}|${relayoutNonce}`;

  const activeManualPositions = useMemo(
    () => (dragState.layoutKey === layoutKey ? dragState.positions : {}),
    [dragState, layoutKey]
  );

  const hasManualDrag = Object.keys(activeManualPositions).length > 0;

  // Gộp tọa độ layout tự động + tọa độ kéo tay + trạng thái highlight hoàn toàn bằng useMemo (0 setState trong useEffect)
  const flowNodes: TreeGraphNode[] = useMemo(() => {
    const merged: TreeGraphNode[] = transformed.nodes.map((n) => {
      if (n.type !== 'customMemberNode') return n;
      const manualPos = activeManualPositions[n.id];
      const shouldHighlight = n.id === highlightedNodeId || n.id === selectedDrawerMemberId;

      return {
        ...n,
        position: manualPos ?? n.position,
        data: {
          ...n.data,
          isHighlighted: shouldHighlight,
        },
      };
    });

    return hasManualDrag ? recalculateCoupleAnchors(merged) : merged;
  }, [
    transformed.nodes,
    activeManualPositions,
    hasManualDrag,
    highlightedNodeId,
    selectedDrawerMemberId,
  ]);

  // Bắt sự kiện kéo thả thẻ khi đã mở khóa vị trí (không cần applyNodeChanges)
  const handleNodeDragPosition = useCallback(
    (draggedNode: TreeGraphNode) => {
      if (draggedNode.type !== 'customMemberNode') return;
      setDragState((prev) => ({
        layoutKey,
        positions: {
          ...(prev.layoutKey === layoutKey ? prev.positions : {}),
          [draggedNode.id]: {
            x: draggedNode.position.x,
            y: draggedNode.position.y,
          },
        },
      }));
    },
    [layoutKey]
  );

  // Tự động căn giữa vừa khung hình khi đổi chế độ xem hoặc bấm Sắp xếp lại tự động
  useEffect(() => {
    if (transformed.nodes.length === 0) return;
    const timer = setTimeout(() => {
      fitView({ duration: 400, padding: 0.18 });
    }, 70);
    return () => clearTimeout(timer);
  }, [layoutKey, fitView, transformed.nodes.length]);

  // Cây chính chỉ cho chọn Nam trực hệ; Cây đầy đủ cho phép chọn tất cả mọi người
  const rootCandidateNodes = useMemo(() => {
    if (treeStyle === 'MAIN') {
      const allowedSet = new Set(transformed.maleBloodlineMemberIds);
      return baseNodes.filter((n) => allowedSet.has(n.id));
    }
    return baseNodes;
  }, [baseNodes, treeStyle, transformed.maleBloodlineMemberIds]);

  const activeRootSelectValue = rootCandidateNodes.some((n) => n.id === rootMemberId)
    ? rootMemberId
    : rootCandidateNodes[0]?.id || '';

  const visibleMemberNodes = useMemo(
    () => flowNodes.filter((n): n is FamilyMemberNode => n.type === 'customMemberNode'),
    [flowNodes]
  );

  // Tìm kiếm tiếng Việt có dấu & không dấu trên cả full_name và alias_name
  const searchSuggestions = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return visibleMemberNodes
      .filter((n) => matchesVietnameseQuery(searchQuery, n.data.full_name, n.data.alias_name))
      .slice(0, 8);
  }, [visibleMemberNodes, searchQuery]);

  const safeActiveSuggestionIndex =
    searchSuggestions.length > 0
      ? Math.min(activeSuggestionIndex, searchSuggestions.length - 1)
      : 0;

  // Tự cuộn mục gợi ý đang chọn vào vùng nhìn thấy khi bấm ArrowDown / ArrowUp
  useEffect(() => {
    if (!isSearchOpen || searchSuggestions.length === 0) return;
    suggestionRefs.current[safeActiveSuggestionIndex]?.scrollIntoView({
      block: 'nearest',
    });
  }, [safeActiveSuggestionIndex, isSearchOpen, searchSuggestions.length]);

  const handleFocusNode = (targetNode: FamilyMemberNode) => {
    setHighlightedNodeId(targetNode.id);
    setSearchQuery(targetNode.data.full_name);
    setIsSearchOpen(false);

    const { width, height } = getMemberNodeDimensions(targetNode.data.variant);
    const centerX = targetNode.position.x + width / 2;
    const centerY = targetNode.position.y + height / 2;
    setCenter(centerX, centerY, { zoom: 1.15, duration: 600 });
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsSearchOpen(false);
      return;
    }

    if (searchSuggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIsSearchOpen(true);
      setActiveSuggestionIndex((prev) => (prev + 1) % searchSuggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIsSearchOpen(true);
      setActiveSuggestionIndex(
        (prev) => (prev - 1 + searchSuggestions.length) % searchSuggestions.length
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = searchSuggestions[safeActiveSuggestionIndex];
      if (chosen) {
        handleFocusNode(chosen);
      }
    }
  };

  const handleNodeClick: NodeMouseHandler<TreeGraphNode> = (_, clickedNode) => {
    if (clickedNode.type === 'customMemberNode') {
      setSelectedDrawerMemberId(clickedNode.id);
    }
  };

  const handleAutoRelayout = () => {
    setDragState({ layoutKey: '', positions: {} });
    setRelayoutNonce((prev) => prev + 1);
  };

  const handleResetFilters = () => {
    setScope('ALL');
    setTreeStyle('FULL');
    setCardDensityMode('AUTO');
    setRootMemberId('');
    setSelectedBranchId('');
    setCenterMemberId('');
    setHighlightedNodeId(null);
    setSearchQuery('');
    setIsSearchOpen(false);
    setIsDragUnlocked(false);
    setDragState({ layoutKey: '', positions: {} });
    setRelayoutNonce((prev) => prev + 1);
  };

  const clanTitle = data?.clan?.name
    ? `Phả Đồ — ${data.clan.name}`
    : isDemo
      ? 'Phả Đồ Mẫu (Chế Độ Xem Thử)'
      : 'Phả Đồ Dòng Họ';

  return (
    <div className="space-y-4">
      {/* Thanh tiêu đề & Bộ điều khiển Phả đồ */}
      <div className="flex flex-col gap-3 bg-white p-4 rounded-xl shadow-sm border border-gold/50">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-crimson/10 rounded-lg border border-gold/40">
              <GitFork className="w-6 h-6 text-crimson" />
            </div>
            <div>
              <h2 className="text-xl font-serif font-bold text-wood">{clanTitle}</h2>
              <p className="text-xs text-stone-500">
                {treeStyle === 'MAIN'
                  ? 'Chế độ Cây chính: Chỉ hiển thị Nam giới thuộc huyết thống trực hệ'
                  : 'Chế độ Cây đầy đủ: Cặp Cha–Mẹ liền khối nối dưới • Bấm vào thẻ để xem ảnh & hồ sơ bên trái'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Trục 1: Chọn Kiểu vẽ (Cây chính / Cây đầy đủ) */}
            <div className="inline-flex rounded-lg bg-parchment p-1 border border-gold/60">
              <button
                type="button"
                onClick={() => setTreeStyle('MAIN')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  treeStyle === 'MAIN'
                    ? 'bg-crimson text-white shadow-sm'
                    : 'text-wood hover:bg-white/70'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Cây chính</span>
              </button>
              <button
                type="button"
                onClick={() => setTreeStyle('FULL')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  treeStyle === 'FULL'
                    ? 'bg-crimson text-white shadow-sm'
                    : 'text-wood hover:bg-white/70'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Cây đầy đủ</span>
              </button>
            </div>

            {/* Gạt chế độ hiển thị thẻ (Tự động / Đầy đủ ngang / Thu gọn dọc) */}
            <div
              className="inline-flex rounded-lg bg-parchment p-1 border border-gold/60"
              title="Chế độ hiển thị thẻ: Tự động thu gọn đời dưới khi cây lớn"
            >
              {(
                [
                  { key: 'AUTO', label: 'Thẻ tự động' },
                  { key: 'HORIZONTAL', label: 'Đầy đủ' },
                  { key: 'VERTICAL', label: 'Thu gọn' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setCardDensityMode(item.key)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    cardDensityMode === item.key
                      ? 'bg-wood text-parchment shadow-sm'
                      : 'text-wood hover:bg-white/70'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Công tắc Khóa / Mở kéo thả vị trí node (mặc định KHÓA) */}
            <button
              type="button"
              onClick={() => setIsDragUnlocked((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                isDragUnlocked
                  ? 'bg-amber-100 border-crimson text-crimson shadow-sm'
                  : 'bg-white border-stone-300 text-wood hover:bg-parchment'
              }`}
              title={
                isDragUnlocked
                  ? 'Đang mở khóa: có thể kéo thả chỉnh vị trí từng thẻ (không đổi quan hệ cha–con)'
                  : 'Đang khóa vị trí thẻ để tránh xô lệch; vẫn kéo bản đồ và thu phóng bình thường'
              }
            >
              {isDragUnlocked ? (
                <>
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Đang mở khóa vị trí</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Mở khóa chỉnh vị trí</span>
                </>
              )}
            </button>

            {/* Nút Sắp xếp lại tự động (nổi bật khi người dùng đã kéo thủ công) */}
            <button
              type="button"
              onClick={handleAutoRelayout}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                hasManualDrag
                  ? 'bg-crimson text-white border-crimson shadow-sm hover:bg-crimson/90'
                  : 'bg-white border-stone-300 text-wood hover:bg-parchment'
              }`}
              title="Đưa toàn bộ sơ đồ về lại vị trí sắp xếp tự động"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Sắp xếp lại</span>
            </button>

            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 text-xs font-medium text-wood hover:bg-parchment transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Mặc định</span>
            </button>
          </div>
        </div>

        {/* Trục 2: Tìm kiếm không dấu + Phạm vi dữ liệu + Điều kiện phụ */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-stone-100">
          {/* Ô tìm kiếm hỗ trợ không dấu & phím mũi tên / Enter / Esc */}
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setIsSearchOpen(true)}
              onBlur={() => {
                setTimeout(() => setIsSearchOpen(false), 150);
              }}
              onChange={(e) => {
                const nextVal = e.target.value;
                setSearchQuery(nextVal);
                setActiveSuggestionIndex(0);
                setIsSearchOpen(Boolean(nextVal.trim()));
                if (!nextVal.trim()) setHighlightedNodeId(null);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Tìm tên (có dấu / không dấu) • ↑↓ Enter..."
              className="w-full pl-9 pr-3 py-2 bg-parchment border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson outline-none"
            />

            {isSearchOpen && searchQuery.trim() && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-gold rounded-lg shadow-lg max-h-60 overflow-y-auto">
                {searchSuggestions.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-stone-500 italic">
                    Không tìm thấy thành viên khớp &ldquo;{searchQuery.trim()}&rdquo; trong phạm vi đang xem.
                  </div>
                ) : (
                  searchSuggestions.map((item, idx) => {
                    const isActive = idx === safeActiveSuggestionIndex;
                    return (
                      <button
                        key={item.id}
                        ref={(el) => {
                          suggestionRefs.current[idx] = el;
                        }}
                        type="button"
                        onMouseEnter={() => setActiveSuggestionIndex(idx)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleFocusNode(item);
                        }}
                        className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2 border-b border-stone-100 last:border-b-0 transition-colors ${
                          isActive ? 'bg-amber-100/90 text-crimson' : 'hover:bg-parchment'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-stone-900 truncate">
                            {item.data.full_name}
                          </p>
                          {item.data.alias_name && (
                            <p className="text-[11px] text-stone-500 italic truncate">
                              Tự / hiệu: {item.data.alias_name}
                            </p>
                          )}
                        </div>
                        <span className="text-xs text-wood font-semibold shrink-0">
                          Đời {item.data.generation}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Chọn Phạm vi hiển thị */}
          <div>
            <select
              value={scope}
              onChange={(e) => {
                const nextScope = e.target.value as TreeScope;
                setScope(nextScope);
                if (nextScope === 'ROOTED' && !rootMemberId && rootCandidateNodes[0]) {
                  setRootMemberId(rootCandidateNodes[0].id);
                }
                if (nextScope === 'BRANCH' && !selectedBranchId && branches[0]) {
                  setSelectedBranchId(String(branches[0].id));
                }
                if (nextScope === 'BLOODLINE' && !centerMemberId && baseNodes[0]) {
                  setCenterMemberId(baseNodes[0].id);
                }
              }}
              className="w-full px-3 py-2 bg-parchment border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson outline-none"
            >
              <option value="ALL">Phạm vi: Toàn bộ dòng họ</option>
              <option value="ROOTED">Phạm vi: Chọn 1 người làm gốc</option>
              <option value="BRANCH">Phạm vi: Xem theo Chi nhánh (+ trục tổ tiên)</option>
              <option value="BLOODLINE">Phạm vi: Cây cận huyết (3 đời trên - 3 đời dưới)</option>
            </select>
          </div>

          {/* Ô chọn tham số phụ theo Phạm vi */}
          <div>
            {scope === 'ROOTED' && (
              <select
                value={activeRootSelectValue}
                onChange={(e) => setRootMemberId(e.target.value)}
                className="w-full px-3 py-2 bg-parchment border border-gold rounded-lg text-sm focus:ring-2 focus:ring-crimson outline-none"
              >
                {rootCandidateNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    Gốc: {n.data.full_name} (Đời {n.data.generation})
                  </option>
                ))}
              </select>
            )}

            {scope === 'BRANCH' && (
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="w-full px-3 py-2 bg-parchment border border-gold rounded-lg text-sm focus:ring-2 focus:ring-crimson outline-none"
              >
                <option value="">-- Chọn Chi / Nhánh --</option>
                {branches.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}

            {scope === 'BLOODLINE' && (
              <select
                value={centerMemberId || baseNodes[0]?.id || ''}
                onChange={(e) => setCenterMemberId(e.target.value)}
                className="w-full px-3 py-2 bg-parchment border border-gold rounded-lg text-sm focus:ring-2 focus:ring-crimson outline-none"
              >
                {baseNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    Trung tâm: {n.data.full_name} (Đời {n.data.generation})
                  </option>
                ))}
              </select>
            )}

            {scope === 'ALL' && (
              <div className="h-full flex items-center px-3 py-2 rounded-lg bg-parchment/60 border border-stone-200 text-xs text-stone-600">
                Đang hiển thị <strong className="mx-1 text-wood">{transformed.visibleMemberCount}</strong> thành viên
                {transformed.verticalNodeCount > 0
                  ? ` (${transformed.verticalNodeCount} thẻ thu gọn dọc)`
                  : ` (${treeStyle === 'MAIN' ? 'chỉ Nam trực hệ' : 'đầy đủ'})`}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Khung vẽ Sơ đồ Cây Gia Phả */}
      <div className="h-[620px] w-full rounded-xl border-2 border-gold/50 bg-parchment shadow-sm overflow-hidden relative">
        {isDragUnlocked && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-amber-100/95 border border-crimson/60 text-[11px] font-semibold text-crimson shadow-sm pointer-events-none">
            Chế độ chỉnh vị trí đang MỞ — Kéo từng thẻ để căn chỉnh • Bấm &ldquo;Sắp xếp lại&rdquo; để khôi phục
          </div>
        )}

        {isLoading && (
          <div className="h-full flex items-center justify-center text-wood text-sm">
            Đang dựng sơ đồ cây gia phả...
          </div>
        )}
        {isError && (
          <div className="h-full flex items-center justify-center text-red-600 text-sm">
            Không thể tải dữ liệu cây từ API {isDemo ? '/api/v1/tree/?demo=true' : '/api/v1/tree/'}.
          </div>
        )}
        {!isLoading && !isError && (
          <ReactFlow
            nodes={flowNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodeDrag={(_, node) => handleNodeDragPosition(node)}
            onNodeDragStop={(_, node) => handleNodeDragPosition(node)}
            onNodeClick={handleNodeClick}
            nodesDraggable={isDragUnlocked}
            panOnDrag
            fitView
           
            style={{ backgroundColor: '#FDFBF7' }}
          >
            <Background bgColor="#FDFBF7" gap={20} color="#D6CFC2" />
            <Controls />
            <MiniMap />
          </ReactFlow>
        )}
      </div>

      {/* Slide-over Drawer chi tiết thành viên (trượt từ cạnh TRÁI màn hình) */}
      <MemberDetailDrawer
        memberId={selectedDrawerMemberId}
        onClose={() => setSelectedDrawerMemberId(null)}
        onSelectMember={(nextId) => setSelectedDrawerMemberId(nextId)}
        allNodes={baseNodes}
        allEdges={baseEdges}
        isDemo={isDemo}
        onEditFullMember={
          isDemo
            ? undefined
            : (memberDetail) => {
                setEditingFullMember({
                  id: memberDetail.id,
                  full_name: memberDetail.full_name,
                  alias_name: memberDetail.alias_name,
                  gender: memberDetail.gender,
                  generation: memberDetail.generation,
                  branch: memberDetail.branch,
                  birth_order: memberDetail.birth_order,
                  is_alive: memberDetail.is_alive,
                  birth_date_solar: memberDetail.birth_date_solar,
                  biography: memberDetail.biography,
                });
              }
        }
      />

      {!isDemo && (
        <MemberModal
          key={editingFullMember ? `drawer-edit-${editingFullMember.id}` : 'drawer-edit-closed'}
          isOpen={Boolean(editingFullMember)}
          onClose={() => setEditingFullMember(null)}
          editingMember={editingFullMember}
          branches={branches}
        />
      )}
    </div>
  );
}

export default function FamilyTreePage({ isDemo = false }: FamilyTreePageProps) {
  return (
    <ReactFlowProvider>
      <FamilyTreeCanvas isDemo={isDemo} />
    </ReactFlowProvider>
  );
}