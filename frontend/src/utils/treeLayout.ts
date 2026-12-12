import dagre from 'dagre';
import { Position, type Edge, type Node } from '@xyflow/react';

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
  isHighlighted?: boolean;
  isAncestorSpine?: boolean;
  isRootFocus?: boolean;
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

export const MEMBER_NODE_WIDTH = 220;
export const MEMBER_NODE_HEIGHT = 96;
export const COUPLE_GAP = 12; // Khe hở nhỏ để cặp Cha - Mẹ đứng sát liền khối
export const UNIT_GAP = 56; // Khoảng cách thoáng giữa các gia đình khác nhau
export const GENERATION_ROW_GAP = 195;
export const ANCHOR_OFFSET_Y = 20;

/**
 * Thuật toán bố cục theo Khối Gia đình (FamilyUnit / Super-Node):
 * 1. Đưa mỗi FamilyUnit vào Dagre để giữ thứ tự nhánh không đan chéo.
 * 2. Căn thẳng hàng ngang theo tầng thế hệ (generation) và khử chồng lấn.
 * 3. Rã tọa độ thành viên trong từng khối và gắn coupleAnchor đúng trung điểm dưới cặp.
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

  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({
    rankdir: 'TB',
    nodesep: UNIT_GAP,
    ranksep: 110,
  });

  const unitWidthMap = new Map<string, number>();

  units.forEach((unit) => {
    const count = Math.max(1, unit.memberIds.length);
    const width = count * MEMBER_NODE_WIDTH + (count - 1) * COUPLE_GAP;
    unitWidthMap.set(unit.id, width);
    dagreGraph.setNode(unit.id, { width, height: MEMBER_NODE_HEIGHT });
  });

  const seenUnitEdge = new Set<string>();
  unitEdges.forEach(({ source, target }) => {
    if (source === target) return;
    if (!unitWidthMap.has(source) || !unitWidthMap.has(target)) return;
    const key = `${source}->${target}`;
    if (seenUnitEdge.has(key)) return;
    seenUnitEdge.add(key);
    dagreGraph.setEdge(source, target);
  });

  dagre.layout(dagreGraph);

  const minGen = Math.min(...units.map((u) => u.generation));
  const unitsByGen = new Map<number, FamilyUnit[]>();
  units.forEach((u) => {
    const list = unitsByGen.get(u.generation) || [];
    list.push(u);
    unitsByGen.set(u.generation, list);
  });

  const memberPositionMap = new Map<string, { x: number; y: number }>();

  // Căn từng tầng thế hệ theo vị trí Dagre X, đảm bảo không có 2 khối nào chạm nhau
  Array.from(unitsByGen.keys())
    .sort((a, b) => a - b)
    .forEach((gen) => {
      const rowUnits = [...(unitsByGen.get(gen) || [])].sort((a, b) => {
        const ax = dagreGraph.node(a.id)?.x ?? 0;
        const bx = dagreGraph.node(b.id)?.x ?? 0;
        if (Math.abs(ax - bx) > 1) return ax - bx;
        return a.sortOrder - b.sortOrder;
      });

      const placedUnits: Array<{ unit: FamilyUnit; left: number; width: number }> = [];
      rowUnits.forEach((unit) => {
        const width = unitWidthMap.get(unit.id) || MEMBER_NODE_WIDTH;
        const dagreCenterX = dagreGraph.node(unit.id)?.x ?? 0;
        let left = dagreCenterX - width / 2;

        if (placedUnits.length > 0) {
          const prev = placedUnits[placedUnits.length - 1];
          const minAllowedLeft = prev.left + prev.width + UNIT_GAP;
          if (left < minAllowedLeft) {
            left = minAllowedLeft;
          }
        }

        placedUnits.push({ unit, left, width });
      });

      const rowY = (gen - minGen) * GENERATION_ROW_GAP;
      placedUnits.forEach(({ unit, left }) => {
        unit.memberIds.forEach((memberId, index) => {
          memberPositionMap.set(memberId, {
            x: left + index * (MEMBER_NODE_WIDTH + COUPLE_GAP),
            y: rowY,
          });
        });
      });
    });

  // Gán tọa độ cho thẻ thành viên
  const layoutedMembers: FamilyMemberNode[] = memberNodes.map((node) => ({
    ...node,
    targetPosition: Position.Top,
    sourcePosition: Position.Bottom,
    position: memberPositionMap.get(node.id) || { x: 0, y: 0 },
  }));

  // Gán tọa độ cho từng điểm neo cặp đôi (coupleAnchor) ở đúng trung điểm dưới chân Cha–Mẹ
  const layoutedAnchors: CoupleAnchorNode[] = anchorNodes.map((anchor) => {
    const leftPos = memberPositionMap.get(anchor.data.leftNodeId);
    const rightPos = memberPositionMap.get(anchor.data.rightNodeId);

    if (leftPos && rightPos) {
      const leftCenterX = leftPos.x + MEMBER_NODE_WIDTH / 2;
      const rightCenterX = rightPos.x + MEMBER_NODE_WIDTH / 2;
      const baseY = Math.max(leftPos.y, rightPos.y);

      return {
        ...anchor,
        selectable: false,
        draggable: false,
        focusable: false,
        position: {
          x: (leftCenterX + rightCenterX) / 2,
          y: baseY + MEMBER_NODE_HEIGHT + ANCHOR_OFFSET_Y,
        },
      };
    }

    return {
      ...anchor,
      selectable: false,
      draggable: false,
      focusable: false,
      position: { x: 0, y: 0 },
    };
  });

  return {
    nodes: [...layoutedMembers, ...layoutedAnchors],
    edges,
  };
}