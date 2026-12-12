import { useEffect, useMemo, useState } from 'react';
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
import { GitFork, Search, RotateCcw, Users, UserCheck } from 'lucide-react';
import axiosClient from '../api/axiosClient';
import CustomMemberNode from '../components/CustomMemberNode';
import SpouseEdge from '../components/SpouseEdge';
import CoupleBracketEdge from '../components/CoupleBracketEdge';
import MemberDetailDrawer from '../components/MemberDetailDrawer';
import MemberModal, { type MemberItem } from '../components/MemberModal';
import {
  MEMBER_NODE_HEIGHT,
  MEMBER_NODE_WIDTH,
  type FamilyMemberNode,
  type TreeGraphNode,
} from '../utils/treeLayout';
import {
  buildTreeByMode,
  type BranchInfo,
  type TreeRenderStyle,
  type TreeScope,
} from '../utils/treeTransformer';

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

  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedNodeId, setHighlightedNodeId] = useState<string | null>(null);
  const [selectedDrawerMemberId, setSelectedDrawerMemberId] = useState<string | null>(null);
  const [editingFullMember, setEditingFullMember] = useState<MemberItem | null>(null);

  // Tách độc lập 2 trục điều khiển: Kiểu vẽ (MAIN / FULL) và Phạm vi xem (ALL / ROOTED / BRANCH / BLOODLINE)
  const [treeStyle, setTreeStyle] = useState<TreeRenderStyle>('FULL');
  const [scope, setScope] = useState<TreeScope>('ALL');
  const [rootMemberId, setRootMemberId] = useState<string>('');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [centerMemberId, setCenterMemberId] = useState<string>('');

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

  // Chạy đường ống biến đổi 4 chế độ + bố cục FamilyUnit
  const transformed = useMemo(() => {
    return buildTreeByMode(baseNodes, baseEdges, {
      scope,
      style: treeStyle,
      rootMemberId: rootMemberId || null,
      branchId: selectedBranchId ? Number(selectedBranchId) : null,
      branches,
      bloodlineCenterId: centerMemberId || null,
    });
  }, [baseNodes, baseEdges, scope, treeStyle, rootMemberId, selectedBranchId, branches, centerMemberId]);

  // <--- SỬA: Cây chính chỉ cho chọn Nam trực hệ; Cây đầy đủ cho phép chọn tất cả mọi người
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

  // Gắn trạng thái highlight khi tìm kiếm hoặc đang mở Drawer
  const nodes: TreeGraphNode[] = useMemo(() => {
    return transformed.nodes.map((n) => {
      if (n.type !== 'customMemberNode') return n;
      return {
        ...n,
        data: {
          ...n.data,
          isHighlighted: n.id === highlightedNodeId || n.id === selectedDrawerMemberId,
        },
      };
    });
  }, [transformed.nodes, highlightedNodeId, selectedDrawerMemberId]);

  const edges = transformed.edges;

  const visibleMemberNodes = useMemo(
    () => nodes.filter((n): n is FamilyMemberNode => n.type === 'customMemberNode'),
    [nodes]
  );

  // Tự động căn giữa vừa khung hình mỗi khi người dùng đổi chế độ xem
  useEffect(() => {
    if (nodes.length === 0) return;
    const timer = setTimeout(() => {
      fitView({ duration: 400, padding: 0.18 });
    }, 60);
    return () => clearTimeout(timer);
  }, [scope, treeStyle, rootMemberId, selectedBranchId, centerMemberId, fitView, nodes.length]);

  const searchSuggestions = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    if (!keyword) return [];
    return visibleMemberNodes
      .filter((n) => n.data.full_name.toLowerCase().includes(keyword))
      .slice(0, 6);
  }, [visibleMemberNodes, searchQuery]);

  const handleFocusNode = (targetNode: FamilyMemberNode) => {
    setHighlightedNodeId(targetNode.id);
    setSearchQuery(targetNode.data.full_name);

    const centerX = targetNode.position.x + MEMBER_NODE_WIDTH / 2;
    const centerY = targetNode.position.y + MEMBER_NODE_HEIGHT / 2;
    setCenter(centerX, centerY, { zoom: 1.15, duration: 600 });
  };

  const handleNodeClick: NodeMouseHandler<TreeGraphNode> = (_, clickedNode) => {
    if (clickedNode.type === 'customMemberNode') {
      setSelectedDrawerMemberId(clickedNode.id);
    }
  };

  const handleResetFilters = () => {
    setScope('ALL');
    setTreeStyle('FULL');
    setRootMemberId('');
    setSelectedBranchId('');
    setCenterMemberId('');
    setHighlightedNodeId(null);
    setSearchQuery('');
  };

  const clanTitle = data?.clan?.name
    ? `Phả Đồ — ${data.clan.name}`
    : isDemo
      ? 'Phả Đồ Mẫu (Chế Độ Xem Thử)'
      : 'Phả Đồ Dòng Họ';

  return (
    <div className="space-y-4">
      {/* Thanh tiêu đề & Bộ điều khiển 4 chế độ */}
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
                  : 'Chế độ Cây đầy đủ: Hiển thị tất cả thành viên, cặp Cha–Mẹ liền khối nối dưới'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Trục 1: Chọn Kiểu vẽ (Độc lập với Phạm vi dữ liệu) */}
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

        {/* Trục 2: Tìm kiếm + Phạm vi dữ liệu + Điều kiện phụ */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-stone-100">
          {/* Ô tìm kiếm */}
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value.trim()) setHighlightedNodeId(null);
              }}
              placeholder="Tìm tên thành viên & focus camera..."
              className="w-full pl-9 pr-3 py-2 bg-parchment border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson outline-none"
            />
            {searchSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-gold rounded-lg shadow-lg max-h-56 overflow-y-auto">
                {searchSuggestions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleFocusNode(item)}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-parchment flex items-center justify-between border-b border-stone-100 last:border-b-0"
                  >
                    <span className="font-medium text-stone-800">{item.data.full_name}</span>
                    <span className="text-xs text-wood">Đời {item.data.generation}</span>
                  </button>
                ))}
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
                ({treeStyle === 'MAIN' ? 'chỉ Nam trực hệ' : 'đầy đủ cả Nam, Nữ & Vợ/Chồng'})
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Khung vẽ Sơ đồ Cây Gia Phả */}
      <div className="h-[620px] w-full rounded-xl border-2 border-gold/50 bg-parchment shadow-sm overflow-hidden">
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
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodeClick={handleNodeClick}
            fitView
          >
            <Background gap={20} color="#E7E0D3" />
            <Controls />
            <MiniMap />
          </ReactFlow>
        )}
      </div>

      {/* Slide-over Drawer chi tiết thành viên */}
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

      {/* Modal chỉnh sửa đầy đủ — chỉ hoạt động ở dòng họ thật */}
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