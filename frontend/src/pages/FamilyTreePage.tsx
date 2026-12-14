import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  ArrowLeftRight,
  X,
  Sparkles,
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
  type CoupleAnchorNode,
  type FamilyMemberNode,
  type RelationHighlightRole,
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

interface CompareRelationshipResponse {
  person_a_id?: number;
  person_b_id?: number;
  person_a: string;
  person_b: string;
  lca_logic: {
    person_a_calls_b: string;
    person_b_calls_a: string;
    message: string;
    lca_id?: number | null;
    lca_name?: string | null;
    path_node_ids?: number[];
    path_edge_pairs?: Array<[number, number]>;
  };
}

interface FamilyTreePageProps {
  isDemo?: boolean;
}

interface ManualDragState {
  layoutKey: string;
  positions: Record<string, { x: number; y: number }>;
}

function makeUndirectedPairKey(a: string, b: string): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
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
  const [searchParams, setSearchParams] = useSearchParams();

  const compareA = searchParams.get('compare_a') || '';
  const compareB = searchParams.get('compare_b') || '';
  const isCompareMode = Boolean(compareA && compareB);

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

  // Gọi API LCA khi đang ở chế độ Xem đường nối quan hệ (?compare_a=...&compare_b=...)
  const { data: compareData, isLoading: isLoadingCompare } =
    useQuery<CompareRelationshipResponse>({
      queryKey: ['tree-compare-relationship', compareA, compareB, isDemo ? 'demo' : 'private'],
      enabled: isCompareMode,
      queryFn: async () => {
        const res = await axiosClient.get('/members/relationship/', {
          params: {
            person_a: compareA,
            person_b: compareB,
            ...(isDemo ? { demo: true } : {}),
          },
        });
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

  // Khi đang xem đường nối quan hệ, tự động mở Toàn bộ + Cây đầy đủ để không bỏ sót thành viên trên tuyến
  const effectiveScope: TreeScope = isCompareMode ? 'ALL' : scope;
  const effectiveTreeStyle: TreeRenderStyle = isCompareMode ? 'FULL' : treeStyle;

  // Chạy đường ống biến đổi 4 chế độ + bố cục FamilyUnit + biến thể thẻ Ngang/Dọc
  const transformed = useMemo(() => {
    return buildTreeByMode(baseNodes, baseEdges, {
      scope: effectiveScope,
      style: effectiveTreeStyle,
      cardDensityMode,
      rootMemberId: rootMemberId || null,
      branchId: selectedBranchId ? Number(selectedBranchId) : null,
      branches,
      bloodlineCenterId: centerMemberId || null,
    });
  }, [
    baseNodes,
    baseEdges,
    effectiveScope,
    effectiveTreeStyle,
    cardDensityMode,
    rootMemberId,
    selectedBranchId,
    branches,
    centerMemberId,
  ]);

  // Tập node & cạnh thuộc tuyến quan hệ LCA (Task 6.3)
  const comparePathInfo = useMemo(() => {
    const rawIds = compareData?.lca_logic.path_node_ids || [];
    const rawPairs = compareData?.lca_logic.path_edge_pairs || [];

    const pathNodeIds = rawIds.map((id) => String(id));
    const pathNodeSet = new Set<string>(pathNodeIds);
    const pairSet = new Set<string>(
      rawPairs.map(([u, v]) => makeUndirectedPairKey(String(u), String(v)))
    );
    const lcaId =
      compareData?.lca_logic.lca_id !== null && compareData?.lca_logic.lca_id !== undefined
        ? String(compareData.lca_logic.lca_id)
        : null;

    return {
      hasActivePath: isCompareMode && pathNodeIds.length > 0,
      pathNodeIds,
      pathNodeSet,
      pairSet,
      lcaId,
    };
  }, [isCompareMode, compareData]);

  // Ánh xạ highlight cạnh (bao gồm Edge Bridging qua điểm neo coupleAnchor)
  const flowEdges: Edge[] = useMemo(() => {
    if (!comparePathInfo.hasActivePath) {
      return transformed.edges;
    }

    const anchorMap = new Map<string, CoupleAnchorNode>();
    transformed.nodes.forEach((n) => {
      if (n.type === 'coupleAnchor') {
        anchorMap.set(n.id, n);
      }
    });

    // Bước 1: Tìm các cạnh trực tiếp & các nhánh chữ U cần tô sáng
    const highlightedEdgeIds = new Set<string>();
    const highlightedBrackets = new Set<string>(); // key: `${parentId}->${anchorId}`

    // Kiểm tra các cặp hôn nhân nằm trực tiếp trên tuyến (VD: A là cháu, B là vợ cụ Tổ)
    anchorMap.forEach((anchor, anchorId) => {
      const couplePairKey = makeUndirectedPairKey(
        anchor.data.leftNodeId,
        anchor.data.rightNodeId
      );
      if (comparePathInfo.pairSet.has(couplePairKey)) {
        highlightedBrackets.add(`${anchor.data.leftNodeId}->${anchorId}`);
        highlightedBrackets.add(`${anchor.data.rightNodeId}->${anchorId}`);
      }
    });

    // Kiểm tra cạnh nối cha/mẹ -> con (cả cạnh thẳng lẫn cạnh qua coupleAnchor)
    transformed.edges.forEach((edge) => {
      const directKey = makeUndirectedPairKey(edge.source, edge.target);
      if (comparePathInfo.pairSet.has(directKey)) {
        highlightedEdgeIds.add(edge.id);
        return;
      }

      const sourceAnchor = anchorMap.get(edge.source);
      if (sourceAnchor) {
        const leftMatch = comparePathInfo.pairSet.has(
          makeUndirectedPairKey(sourceAnchor.data.leftNodeId, edge.target)
        );
        const rightMatch = comparePathInfo.pairSet.has(
          makeUndirectedPairKey(sourceAnchor.data.rightNodeId, edge.target)
        );

        if (leftMatch || rightMatch) {
          highlightedEdgeIds.add(edge.id);
          if (leftMatch) {
            highlightedBrackets.add(`${sourceAnchor.data.leftNodeId}->${sourceAnchor.id}`);
          }
          if (rightMatch) {
            highlightedBrackets.add(`${sourceAnchor.data.rightNodeId}->${sourceAnchor.id}`);
          }
        }
      }
    });

    // Bước 2: Gắn style nổi bật cho tuyến quan hệ và làm mờ nhẹ các cạnh còn lại
    return transformed.edges.map((edge) => {
      const isBracketHighlighted = highlightedBrackets.has(`${edge.source}->${edge.target}`);
      const isHighlighted = highlightedEdgeIds.has(edge.id) || isBracketHighlighted;

      if (isHighlighted) {
        return {
          ...edge,
          animated: true,
          zIndex: 20,
          style: {
            ...edge.style,
            stroke: '#DC2626',
            strokeWidth: 4,
            opacity: 1,
          },
        };
      }

      return {
        ...edge,
        animated: false,
        style: {
          ...edge.style,
          opacity: 0.22,
        },
      };
    });
  }, [transformed.edges, transformed.nodes, comparePathInfo]);

  // Khóa định danh cấu hình layout hiện tại
  const layoutKey = `${effectiveScope}|${effectiveTreeStyle}|${cardDensityMode}|${rootMemberId}|${selectedBranchId}|${centerMemberId}|${transformed.visibleMemberCount}|${relayoutNonce}`;

  const activeManualPositions = useMemo(
    () => (dragState.layoutKey === layoutKey ? dragState.positions : {}),
    [dragState, layoutKey]
  );

  const hasManualDrag = Object.keys(activeManualPositions).length > 0;

  // Gộp tọa độ layout tự động + kéo tay + highlight tìm kiếm + highlight tuyến LCA (0 setState trong useEffect)
  const flowNodes: TreeGraphNode[] = useMemo(() => {
    const merged: TreeGraphNode[] = transformed.nodes.map((n) => {
      if (n.type !== 'customMemberNode') return n;
      const manualPos = activeManualPositions[n.id];
      const shouldHighlight = n.id === highlightedNodeId || n.id === selectedDrawerMemberId;

      let relationRole: RelationHighlightRole | null = null;
      let isDimmed = false;

      if (comparePathInfo.hasActivePath) {
        if (n.id === compareA) {
          relationRole = 'A';
        } else if (n.id === compareB) {
          relationRole = 'B';
        } else if (comparePathInfo.lcaId && n.id === comparePathInfo.lcaId) {
          relationRole = 'LCA';
        } else if (comparePathInfo.pathNodeSet.has(n.id)) {
          relationRole = 'PATH';
        } else {
          isDimmed = true;
        }
      }

      return {
        ...n,
        position: manualPos ?? n.position,
        data: {
          ...n.data,
          isHighlighted: shouldHighlight,
          relationRole,
          isDimmed,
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
    comparePathInfo,
    compareA,
    compareB,
  ]);

  // Cập nhật tọa độ kéo tay qua onNodeDrag / onNodeDragStop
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

  // Tự động căn khung hình: ưu tiên zoom vừa trọn tuyến quan hệ LCA nếu đang so sánh
  useEffect(() => {
    if (transformed.nodes.length === 0) return;

    const timer = setTimeout(() => {
      if (comparePathInfo.hasActivePath) {
        fitView({
          nodes: comparePathInfo.pathNodeIds.map((id) => ({ id })),
          duration: 550,
          padding: 0.35,
        });
      } else {
        fitView({ duration: 400, padding: 0.18 });
      }
    }, 90);

    return () => clearTimeout(timer);
  }, [layoutKey, fitView, transformed.nodes.length, comparePathInfo]);

  // Cây chính chỉ cho chọn Nam trực hệ; Cây đầy đủ cho phép chọn tất cả mọi người
  const rootCandidateNodes = useMemo(() => {
    if (effectiveTreeStyle === 'MAIN') {
      const allowedSet = new Set(transformed.maleBloodlineMemberIds);
      return baseNodes.filter((n) => allowedSet.has(n.id));
    }
    return baseNodes;
  }, [baseNodes, effectiveTreeStyle, transformed.maleBloodlineMemberIds]);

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

  const handleCloseCompareMode = () => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('compare_a');
    nextParams.delete('compare_b');
    setSearchParams(nextParams);
  };

  const handleSwapCompareMode = () => {
    if (!compareA || !compareB) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('compare_a', compareB);
    nextParams.set('compare_b', compareA);
    setSearchParams(nextParams);
  };

  const handleAutoRelayout = () => {
    setDragState({ layoutKey: '', positions: {} });
    setRelayoutNonce((prev) => prev + 1);
  };

  const handleResetFilters = () => {
    if (isCompareMode) {
      handleCloseCompareMode();
    }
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
      {/* Thanh giải thích đường nối quan hệ 2 người (chỉ hiện khi vào từ nút "Xem trên Phả Đồ") */}
      {isCompareMode && (
        <div className="bg-amber-50 border-2 border-crimson/70 rounded-xl p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-crimson text-gold shrink-0 mt-0.5">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-serif font-bold text-crimson text-base">
                  Đang Tô Sáng Tuyến Quan Hệ Trên Phả Đồ
                </h3>
                {compareData?.lca_logic.lca_name && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500 text-white">
                    Tổ tiên chung (LCA): {compareData.lca_logic.lca_name}
                  </span>
                )}
              </div>

              {isLoadingCompare ? (
                <p className="text-xs text-wood">Đang truy vết đường nối quan hệ...</p>
              ) : compareData ? (
                <div className="text-xs sm:text-sm text-wood flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span>
                    <strong className="text-crimson">{compareData.person_a}</strong> gọi{' '}
                    <strong>{compareData.person_b}</strong> là{' '}
                    <span className="font-bold text-crimson underline">
                      {compareData.lca_logic.person_a_calls_b}
                    </span>
                  </span>
                  <span className="hidden sm:inline text-gold">•</span>
                  <span>
                    <strong>{compareData.person_b}</strong> gọi{' '}
                    <strong className="text-crimson">{compareData.person_a}</strong> là{' '}
                    <span className="font-bold text-wood underline">
                      {compareData.lca_logic.person_b_calls_a}
                    </span>
                  </span>
                </div>
              ) : (
                <p className="text-xs text-red-600">
                  Không tìm thấy đường nối quan hệ giữa 2 thành viên này.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSwapCompareMode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-parchment border border-gold text-wood text-xs font-semibold transition-colors"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-crimson" />
              <span>Đảo chiều A ↔ B</span>
            </button>
            <button
              type="button"
              onClick={handleCloseCompareMode}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-crimson hover:bg-crimson/90 text-white text-xs font-semibold transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              <span>Đóng so sánh</span>
            </button>
          </div>
        </div>
      )}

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
                {effectiveTreeStyle === 'MAIN'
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
                disabled={isCompareMode}
                onClick={() => setTreeStyle('MAIN')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors disabled:opacity-50 ${
                  effectiveTreeStyle === 'MAIN'
                    ? 'bg-crimson text-white shadow-sm'
                    : 'text-wood hover:bg-white/70'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Cây chính</span>
              </button>
              <button
                type="button"
                disabled={isCompareMode}
                onClick={() => setTreeStyle('FULL')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors disabled:opacity-50 ${
                  effectiveTreeStyle === 'FULL'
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

            {/* Công tắc Khóa / Mở kéo thả vị trí node */}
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

          <div>
            <select
              disabled={isCompareMode}
              value={effectiveScope}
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
              className="w-full px-3 py-2 bg-parchment border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson outline-none disabled:opacity-60"
            >
              <option value="ALL">Phạm vi: Toàn bộ dòng họ</option>
              <option value="ROOTED">Phạm vi: Chọn 1 người làm gốc</option>
              <option value="BRANCH">Phạm vi: Xem theo Chi nhánh (+ trục tổ tiên)</option>
              <option value="BLOODLINE">Phạm vi: Cây cận huyết (3 đời trên - 3 đời dưới)</option>
            </select>
          </div>

          <div>
            {effectiveScope === 'ROOTED' && (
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

            {effectiveScope === 'BRANCH' && (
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

            {effectiveScope === 'BLOODLINE' && (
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

            {effectiveScope === 'ALL' && (
              <div className="h-full flex items-center px-3 py-2 rounded-lg bg-parchment/60 border border-stone-200 text-xs text-stone-600">
                Đang hiển thị <strong className="mx-1 text-wood">{transformed.visibleMemberCount}</strong> thành viên
                {comparePathInfo.hasActivePath
                  ? ` • Tuyến quan hệ gồm ${comparePathInfo.pathNodeIds.length} người`
                  : transformed.verticalNodeCount > 0
                    ? ` (${transformed.verticalNodeCount} thẻ thu gọn dọc)`
                    : ` (${effectiveTreeStyle === 'MAIN' ? 'chỉ Nam trực hệ' : 'đầy đủ'})`}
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
            edges={flowEdges}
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