import dagre from 'dagre';
import { Position, type Edge, type Node } from '@xyflow/react';

export type MemberNodeVariant = 'horizontal' | 'vertical';
export type RelationHighlightRole = 'A' | 'B' | 'LCA' | 'PATH';
export interface MemberNodeData extends Record<string, unknown> {
  id?: number;
  full_name: string;
  alias_name?: string | null;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  generation: number;
  is_alive: boolean;
  branch_id?: number | null;
  branch_name?: string | null;
  father_id?: number | null;
  mother_id?: number | null;
  birth_order?: number | null;
  marriage_order?: number | null;
  birth_date_solar?: string | null;
  birth_year?: string | number | null;
  death_year?: string | number | null;
  avatar_url?: string | null;
  variant?: MemberNodeVariant;
  isHighlighted?: boolean;
  isAncestorSpine?: boolean;
  isRootFocus?: boolean;
  relationRole?: RelationHighlightRole | null; 
  isDimmed?: boolean;
}

export interface CoupleAnchorData extends Record<string, unknown> {
  coupleKey: string;
  leftNodeId: string;
  rightNodeId: string;
  unitId: string;
}

export type FamilyMemberNode = Node<MemberNodeData, 'customMemberNode'>;
export type CoupleAnchorNode = Node<CoupleAnchorData, 'coupleAnchor'>;
export type TreeGraphNode = FamilyMemberNode | CoupleAnchorNode;

export interface FamilyUnit {
  id: string;
  memberIds: string[];
  generation: number;
  sortOrder: number;
}

// Kích thước chuẩn 2 biến thể thẻ (Task 6.2)
export const MEMBER_NODE_WIDTH = 220;
export const MEMBER_NODE_HEIGHT = 96;
export const VERTICAL_NODE_WIDTH = 64;
export const VERTICAL_NODE_HEIGHT = 148;

export const COUPLE_GAP_HORIZONTAL = 12;
export const COUPLE_GAP_VERTICAL = 8;
export const UNIT_GAP_HORIZONTAL = 56;
export const UNIT_GAP_VERTICAL = 24;
export const ROW_VERTICAL_GAP = 96; // Khoảng thoáng giữa đáy tầng trên và đỉnh tầng dưới
export const ANCHOR_OFFSET_Y = 20;

export function getMemberNodeDimensions(variant?: MemberNodeVariant): {
  width: number;
  height: number;
} {
  if (variant === 'vertical') {
    return { width: VERTICAL_NODE_WIDTH, height: VERTICAL_NODE_HEIGHT };
  }
  return { width: MEMBER_NODE_WIDTH, height: MEMBER_NODE_HEIGHT };
}

/**
 * Tính lại tọa độ các điểm neo `coupleAnchor` theo vị trí hiện tại của thẻ Cha và Mẹ
 * (dùng cả khi layout tự động lẫn khi người dùng mở khóa kéo thả thủ công).
 */
export function recalculateCoupleAnchors(nodes: TreeGraphNode[]): TreeGraphNode[] {
  const memberMap = new Map<string, FamilyMemberNode>();
  nodes.forEach((n) => {
    if (n.type === 'customMemberNode') {
      memberMap.set(n.id, n);
    }
  });

  return nodes.map((node) => {
    if (node.type !== 'coupleAnchor') return node;

    const leftNode = memberMap.get(node.data.leftNodeId);
    const rightNode = memberMap.get(node.data.rightNodeId);
    if (!leftNode || !rightNode) return node;

    const leftDim = getMemberNodeDimensions(leftNode.data.variant);
    const rightDim = getMemberNodeDimensions(rightNode.data.variant);

    const leftCenterX = leftNode.position.x + leftDim.width / 2;
    const rightCenterX = rightNode.position.x + rightDim.width / 2;
    const bottomY = Math.max(
      leftNode.position.y + leftDim.height,
      rightNode.position.y + rightDim.height
    );

    return {
      ...node,
      position: {
        x: (leftCenterX + rightCenterX) / 2,
        y: bottomY + ANCHOR_OFFSET_Y,
      },
    };
  });
}

/**
 * Thuật toán bố cục theo Khối Gia đình (FamilyUnit / Super-Node) hỗ trợ kích thước động:
 * - Tầng đời trên: thẻ ngang 220x96px có ảnh đại diện.
 * - Tầng đời dưới (khi cây lớn hoặc bật chế độ thu gọn): thẻ dọc 64x148px tiết kiệm >3 lần bề ngang.
 */
export function layoutFamilyUnits(
  units: FamilyUnit[],
  memberNodes: FamilyMemberNode[],
  anchorNodes: CoupleAnchorNode[],
  edges: Edge[],
  unitEdges: Array<{ source: string; target: string }>
): { nodes: TreeGraphNode[]; edges: Edge[] } {
  if (memberNodes.length === 0) {
    return { nodes: [], edges: [] };
  }

  const memberNodeMap = new Map<string, FamilyMemberNode>(memberNodes.map((n) => [n.id, n]));

  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({
    rankdir: 'TB',
    nodesep: 40,
    ranksep: 100,
  });

  const unitSizeMap = new Map<string, { width: number; height: number; coupleGap: number }>();

  units.forEach((unit) => {
    const memberDims = unit.memberIds.map((id) =>
      getMemberNodeDimensions(memberNodeMap.get(id)?.data.variant)
    );
    const allVertical = unit.memberIds.every(
      (id) => memberNodeMap.get(id)?.data.variant === 'vertical'
    );
    const coupleGap = allVertical ? COUPLE_GAP_VERTICAL : COUPLE_GAP_HORIZONTAL;

    const totalWidth =
      memberDims.reduce((sum, dim) => sum + dim.width, 0) +
      Math.max(0, memberDims.length - 1) * coupleGap;
    const maxHeight = Math.max(...memberDims.map((dim) => dim.height), MEMBER_NODE_HEIGHT);

    unitSizeMap.set(unit.id, { width: totalWidth, height: maxHeight, coupleGap });
    dagreGraph.setNode(unit.id, { width: totalWidth, height: maxHeight });
  });

  const seenUnitEdge = new Set<string>();
  unitEdges.forEach(({ source, target }) => {
    if (source === target) return;
    if (!unitSizeMap.has(source) || !unitSizeMap.has(target)) return;
    const key = `${source}->${target}`;
    if (seenUnitEdge.has(key)) return;
    seenUnitEdge.add(key);
    dagreGraph.setEdge(source, target);
  });

  dagre.layout(dagreGraph);

  const unitsByGen = new Map<number, FamilyUnit[]>();
  units.forEach((u) => {
    const list = unitsByGen.get(u.generation) || [];
    list.push(u);
    unitsByGen.set(u.generation, list);
  });

  const sortedGenerations = Array.from(unitsByGen.keys()).sort((a, b) => a - b);
  const memberPositionMap = new Map<string, { x: number; y: number }>();

  // Tính tọa độ Y cộng dồn theo chiều cao thực tế của từng tầng thế hệ
  let currentY = 0;

  sortedGenerations.forEach((gen) => {
    const rowUnits = [...(unitsByGen.get(gen) || [])].sort((a, b) => {
      const ax = dagreGraph.node(a.id)?.x ?? 0;
      const bx = dagreGraph.node(b.id)?.x ?? 0;
      if (Math.abs(ax - bx) > 1) return ax - bx;
      return a.sortOrder - b.sortOrder;
    });

    const isRowMostlyVertical = rowUnits.every((u) =>
      u.memberIds.every((id) => memberNodeMap.get(id)?.data.variant === 'vertical')
    );
    const rowUnitGap = isRowMostlyVertical ? UNIT_GAP_VERTICAL : UNIT_GAP_HORIZONTAL;

    const placedUnits: Array<{ unit: FamilyUnit; left: number; width: number }> = [];
    let maxRowHeight = MEMBER_NODE_HEIGHT;

    rowUnits.forEach((unit) => {
      const size = unitSizeMap.get(unit.id) || {
        width: MEMBER_NODE_WIDTH,
        height: MEMBER_NODE_HEIGHT,
        coupleGap: COUPLE_GAP_HORIZONTAL,
      };
      if (size.height > maxRowHeight) {
        maxRowHeight = size.height;
      }

      const dagreCenterX = dagreGraph.node(unit.id)?.x ?? 0;
      let left = dagreCenterX - size.width / 2;

      if (placedUnits.length > 0) {
        const prev = placedUnits[placedUnits.length - 1];
        const minAllowedLeft = prev.left + prev.width + rowUnitGap;
        if (left < minAllowedLeft) {
          left = minAllowedLeft;
        }
      }

      placedUnits.push({ unit, left, width: size.width });
    });

    // Rã tọa độ cho từng thành viên trong mỗi FamilyUnit
    placedUnits.forEach(({ unit, left }) => {
      const size = unitSizeMap.get(unit.id);
      const coupleGap = size?.coupleGap ?? COUPLE_GAP_HORIZONTAL;
      let cursorX = left;

      unit.memberIds.forEach((memberId) => {
        const dim = getMemberNodeDimensions(memberNodeMap.get(memberId)?.data.variant);
        // Căn đáy hoặc giữa theo chiều dọc nếu cùng hàng có thẻ kích thước khác nhau
        const offsetY = Math.round((maxRowHeight - dim.height) / 2);
        memberPositionMap.set(memberId, {
          x: cursorX,
          y: currentY + offsetY,
        });
        cursorX += dim.width + coupleGap;
      });
    });

    currentY += maxRowHeight + ROW_VERTICAL_GAP;
  });

  const layoutedMembers: FamilyMemberNode[] = memberNodes.map((node) => ({
    ...node,
    targetPosition: Position.Top,
    sourcePosition: Position.Bottom,
    position: memberPositionMap.get(node.id) || { x: 0, y: 0 },
  }));

  const preparedAnchors: CoupleAnchorNode[] = anchorNodes.map((anchor) => ({
    ...anchor,
    selectable: false,
    draggable: false,
    focusable: false,
    position: { x: 0, y: 0 },
  }));

  const finalNodes = recalculateCoupleAnchors([...layoutedMembers, ...preparedAnchors]);

  return {
    nodes: finalNodes,
    edges,
  };
}