import type { Edge } from '@xyflow/react';
import {
  layoutFamilyUnits,
  type CoupleAnchorNode,
  type FamilyMemberNode,
  type FamilyUnit,
  type MemberNodeVariant,
  type TreeGraphNode,
} from './treeLayout';

export type TreeScope = 'ALL' | 'ROOTED' | 'BRANCH' | 'BLOODLINE';
export type TreeRenderStyle = 'MAIN' | 'FULL';
export type CardDensityMode = 'AUTO' | 'HORIZONTAL' | 'VERTICAL';

export interface BranchInfo {
  id: number;
  name: string;
  founder?: number | null;
}

interface MarriageRecord {
  husbandId: string;
  wifeId: string;
  marriageOrder: number;
}

export interface TransformTreeOptions {
  scope: TreeScope;
  style: TreeRenderStyle;
  cardDensityMode?: CardDensityMode;
  rootMemberId?: string | null;
  branchId?: number | null;
  branches: BranchInfo[];
  bloodlineCenterId?: string | null;
}

export interface TransformedTreeResult {
  nodes: TreeGraphNode[];
  edges: Edge[];
  visibleMemberCount: number;
  activeRootName: string | null;
  activeBranchName: string | null;
  maleBloodlineMemberIds: string[];
  verticalNodeCount: number;
}

function isRawSpouseEdge(edge: Edge): boolean {
  return (
    edge.type === 'spouseEdge' ||
    edge.id.startsWith('edge-h') ||
    edge.id.startsWith('e-spouse-') ||
    Boolean(edge.style?.strokeDasharray)
  );
}

/**
 * Biến đổi dữ liệu thô { nodes, edges } từ API /api/v1/tree/ thành đồ thị chuẩn
 * cho 4 chế độ hiển thị Phả đồ (Task 6.1) + Hiển thị thích ứng thẻ Ngang/Dọc (Task 6.2).
 */
export function buildTreeByMode(
  rawNodes: FamilyMemberNode[],
  rawEdges: Edge[],
  options: TransformTreeOptions
): TransformedTreeResult {
  if (rawNodes.length === 0) {
    return {
      nodes: [],
      edges: [],
      visibleMemberCount: 0,
      activeRootName: null,
      activeBranchName: null,
      maleBloodlineMemberIds: [],
      verticalNodeCount: 0,
    };
  }

  const cardDensityMode: CardDensityMode = options.cardDensityMode || 'AUTO';
  const nodeMap = new Map<string, FamilyMemberNode>(rawNodes.map((n) => [n.id, n]));

  // 1. Trích xuất danh sách hôn nhân (kèm marriage_order) & quan hệ cha-mẹ-con
  const marriages: MarriageRecord[] = [];
  const seenMarriageKeys = new Set<string>();
  const parentsMap = new Map<string, { fatherId?: string; motherId?: string }>();
  const childrenOf = new Map<string, Set<string>>();

  rawNodes.forEach((node) => {
    const fId = node.data.father_id ? String(node.data.father_id) : undefined;
    const mId = node.data.mother_id ? String(node.data.mother_id) : undefined;
    const validFather = fId && nodeMap.has(fId) ? fId : undefined;
    const validMother = mId && nodeMap.has(mId) ? mId : undefined;

    if (validFather || validMother) {
      parentsMap.set(node.id, { fatherId: validFather, motherId: validMother });
    }
    if (validFather) {
      const set = childrenOf.get(validFather) || new Set<string>();
      set.add(node.id);
      childrenOf.set(validFather, set);
    }
    if (validMother) {
      const set = childrenOf.get(validMother) || new Set<string>();
      set.add(node.id);
      childrenOf.set(validMother, set);
    }
  });

  rawEdges.forEach((edge) => {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) return;
    if (edge.source === edge.target) return;

    if (isRawSpouseEdge(edge)) {
      const pairKey = [edge.source, edge.target].sort().join('_');
      if (seenMarriageKeys.has(pairKey)) return;
      seenMarriageKeys.add(pairKey);

      const srcNode = nodeMap.get(edge.source)!;
      const tgtNode = nodeMap.get(edge.target)!;
      const orderVal = Number(
        (edge.data as Record<string, unknown> | undefined)?.marriage_order ?? 1
      );

      const isSrcFemaleAndTgtMale =
        srcNode.data.gender === 'FEMALE' && tgtNode.data.gender === 'MALE';

      marriages.push({
        husbandId: isSrcFemaleAndTgtMale ? edge.target : edge.source,
        wifeId: isSrcFemaleAndTgtMale ? edge.source : edge.target,
        marriageOrder: Number.isFinite(orderVal) ? orderVal : 1,
      });
    } else {
      const parentNode = nodeMap.get(edge.source)!;
      const existing = parentsMap.get(edge.target) || {};
      if (parentNode.data.gender === 'FEMALE' && !existing.motherId) {
        existing.motherId = edge.source;
      } else if (!existing.fatherId) {
        existing.fatherId = edge.source;
      }
      parentsMap.set(edge.target, existing);

      const set = childrenOf.get(edge.source) || new Set<string>();
      set.add(edge.target);
      childrenOf.set(edge.source, set);
    }
  });

  marriages.sort((a, b) => a.marriageOrder - b.marriageOrder);

  const spousesOf = new Map<string, Array<{ spouseId: string; marriageOrder: number }>>();
  const addSpouseLink = (a: string, b: string, order: number) => {
    const list = spousesOf.get(a) || [];
    if (!list.some((item) => item.spouseId === b)) {
      list.push({ spouseId: b, marriageOrder: order });
      spousesOf.set(a, list);
    }
  };
  marriages.forEach((m) => {
    addSpouseLink(m.husbandId, m.wifeId, m.marriageOrder);
    addSpouseLink(m.wifeId, m.husbandId, m.marriageOrder);
  });

  // 2. Xác định người ngoại tộc (con dâu / con rể / vợ Cụ Tổ không có cha mẹ trong cây)
  const externalSpouseIds = new Set<string>();
  rawNodes.forEach((node) => {
    const parents = parentsMap.get(node.id);
    const hasParentInTree = Boolean(parents?.fatherId || parents?.motherId);
    if (hasParentInTree) return;

    const mySpouses = spousesOf.get(node.id) || [];
    if (mySpouses.length === 0) return;

    const marriedToDescendant = mySpouses.some(({ spouseId }) => {
      const spParents = parentsMap.get(spouseId);
      return Boolean(spParents?.fatherId || spParents?.motherId);
    });

    if (marriedToDescendant) {
      externalSpouseIds.add(node.id);
      return;
    }

    const isWifeOfRootCouple = marriages.some((m) => m.wifeId === node.id);
    if (isWifeOfRootCouple) {
      externalSpouseIds.add(node.id);
    }
  });

  const isMaleBloodline = (id: string): boolean => {
    const node = nodeMap.get(id);
    return Boolean(node && !externalSpouseIds.has(id) && node.data.gender === 'MALE');
  };

  const maleBloodlineMemberIds = rawNodes
    .filter((n) => isMaleBloodline(n.id))
    .map((n) => n.id);

  const collectDescendants = (startId: string, maleOnly = false): Set<string> => {
    const visited = new Set<string>([startId]);
    const queue: string[] = [startId];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const kids = childrenOf.get(curr);
      if (!kids) continue;
      kids.forEach((kidId) => {
        if (visited.has(kidId)) return;
        if (maleOnly && !isMaleBloodline(kidId)) return;
        visited.add(kidId);
        queue.push(kidId);
      });
    }
    return visited;
  };

  // 3. Lọc tập thành viên theo Phạm vi (Scope)
  let visibleIds = new Set<string>();
  const ancestorSpineIds = new Set<string>();
  let activeRootId: string | null = null;
  let activeRootName: string | null = null;
  let activeBranchName: string | null = null;

  if (options.scope === 'ROOTED') {
    let chosenRoot: string;
    if (options.style === 'MAIN') {
      const fallbackMaleRoot = maleBloodlineMemberIds[0] || rawNodes[0].id;
      chosenRoot =
        options.rootMemberId && isMaleBloodline(options.rootMemberId)
          ? options.rootMemberId
          : fallbackMaleRoot;
    } else {
      chosenRoot =
        options.rootMemberId && nodeMap.has(options.rootMemberId)
          ? options.rootMemberId
          : rawNodes[0].id;
    }

    activeRootId = chosenRoot;
    activeRootName = nodeMap.get(chosenRoot)?.data.full_name || null;

    visibleIds = collectDescendants(chosenRoot, options.style === 'MAIN');
    if (options.style === 'FULL') {
      const expanded = new Set<string>(visibleIds);
      visibleIds.forEach((id) => {
        (spousesOf.get(id) || []).forEach(({ spouseId }) => expanded.add(spouseId));
      });
      visibleIds = expanded;
    }
  } else if (options.scope === 'BRANCH' && options.branchId) {
    const targetBranch = options.branches.find((b) => b.id === options.branchId);
    activeBranchName = targetBranch?.name || null;

    let founderId: string | null =
      targetBranch?.founder && nodeMap.has(String(targetBranch.founder))
        ? String(targetBranch.founder)
        : null;

    if (!founderId) {
      const branchCandidates = rawNodes
        .filter((n) =>
          options.style === 'MAIN'
            ? n.data.branch_id === options.branchId && isMaleBloodline(n.id)
            : n.data.branch_id === options.branchId && !externalSpouseIds.has(n.id)
        )
        .sort((a, b) => {
          if (a.data.generation !== b.data.generation) {
            return a.data.generation - b.data.generation;
          }
          return Number(a.data.birth_order ?? 99) - Number(b.data.birth_order ?? 99);
        });
      founderId = branchCandidates[0]?.id || null;
    }

    if (founderId) {
      activeRootId = founderId;
      const branchSubtree = collectDescendants(founderId, options.style === 'MAIN');
      branchSubtree.forEach((id) => visibleIds.add(id));

      rawNodes.forEach((n) => {
        if (n.data.branch_id === options.branchId && !externalSpouseIds.has(n.id)) {
          if (options.style === 'FULL' || n.data.gender === 'MALE') {
            visibleIds.add(n.id);
          }
        }
      });

      if (options.style === 'FULL') {
        const branchWithSpouses = new Set<string>(visibleIds);
        visibleIds.forEach((id) => {
          (spousesOf.get(id) || []).forEach(({ spouseId }) => branchWithSpouses.add(spouseId));
        });
        visibleIds = branchWithSpouses;
      }

      let cursor: string | undefined = founderId;
      const guard = new Set<string>([founderId]);
      while (cursor) {
        const p = parentsMap.get(cursor);
        const nextParent =
          p?.fatherId && !externalSpouseIds.has(p.fatherId)
            ? p.fatherId
            : p?.motherId && !externalSpouseIds.has(p.motherId)
              ? p.motherId
              : p?.fatherId || p?.motherId;

        if (!nextParent || guard.has(nextParent)) break;
        guard.add(nextParent);
        ancestorSpineIds.add(nextParent);
        visibleIds.add(nextParent);
        cursor = nextParent;
      }
    } else {
      rawNodes.forEach((n) => visibleIds.add(n.id));
    }
  } else if (options.scope === 'BLOODLINE') {
    const centerId =
      options.bloodlineCenterId && nodeMap.has(options.bloodlineCenterId)
        ? options.bloodlineCenterId
        : rawNodes[0].id;
    const centerNode = nodeMap.get(centerId)!;
    activeRootId = centerId;
    activeRootName = centerNode.data.full_name;

    const included = new Set<string>([centerId]);

    let upLayer = new Set<string>([centerId]);
    for (let step = 0; step < 3; step++) {
      const nextUp = new Set<string>();
      upLayer.forEach((id) => {
        const p = parentsMap.get(id);
        [p?.fatherId, p?.motherId].forEach((pid) => {
          if (!pid || included.has(pid)) return;
          const pNode = nodeMap.get(pid);
          if (pNode && centerNode.data.generation - pNode.data.generation <= 3) {
            included.add(pid);
            nextUp.add(pid);
          }
        });
      });
      if (nextUp.size === 0) break;
      upLayer = nextUp;
    }

    let downLayer = new Set<string>([centerId]);
    for (let step = 0; step < 3; step++) {
      const nextDown = new Set<string>();
      downLayer.forEach((id) => {
        const kids = childrenOf.get(id);
        if (!kids) return;
        kids.forEach((kidId) => {
          if (included.has(kidId)) return;
          const kNode = nodeMap.get(kidId);
          if (kNode && kNode.data.generation - centerNode.data.generation <= 3) {
            included.add(kidId);
            nextDown.add(kidId);
          }
        });
      });
      if (nextDown.size === 0) break;
      downLayer = nextDown;
    }

    if (options.style === 'FULL') {
      const expanded = new Set<string>(included);
      included.forEach((id) => {
        (spousesOf.get(id) || []).forEach(({ spouseId }) => expanded.add(spouseId));
      });
      visibleIds = expanded;
    } else {
      visibleIds = included;
    }
  } else {
    rawNodes.forEach((n) => visibleIds.add(n.id));
  }

  // 4. Với Chế độ 1 (Cây chính): chỉ giữ Nam giới thuộc huyết thống trực hệ
  if (options.style === 'MAIN') {
    const maleOnlySet = new Set<string>();
    visibleIds.forEach((id) => {
      if (isMaleBloodline(id)) {
        maleOnlySet.add(id);
      }
    });
    visibleIds = maleOnlySet;
  }

  // 4B. Tính biến thể hiển thị thẻ Ngang / Dọc thích ứng (Task 6.2)
  const filteredRawMembers = rawNodes.filter((n) => visibleIds.has(n.id));
  const minVisibleGen =
    filteredRawMembers.length > 0
      ? Math.min(...filteredRawMembers.map((n) => Math.max(1, Number(n.data.generation) || 1)))
      : 1;

  const countByGen = new Map<number, number>();
  filteredRawMembers.forEach((n) => {
    const g = Math.max(1, Number(n.data.generation) || 1);
    countByGen.set(g, (countByGen.get(g) || 0) + 1);
  });

  const isLargeTree = filteredRawMembers.length > 25;
  let verticalNodeCount = 0;

  const resolveVariant = (node: FamilyMemberNode): MemberNodeVariant => {
    if (cardDensityMode === 'HORIZONTAL') return 'horizontal';
    if (cardDensityMode === 'VERTICAL') {
      return ancestorSpineIds.has(node.id) ? 'horizontal' : 'vertical';
    }

    // Chế độ AUTO: <= 25 người & hàng <= 8 người HOẶC 3 đời trên cùng -> thẻ ngang; từ đời 4 trở xuống khi cây lớn/đông -> thẻ dọc
    const gen = Math.max(1, Number(node.data.generation) || 1);
    const relativeDepth = gen - minVisibleGen;
    const isCrowdedRow = (countByGen.get(gen) || 0) > 8;

    if (!ancestorSpineIds.has(node.id) && relativeDepth >= 3 && (isLargeTree || isCrowdedRow)) {
      return 'vertical';
    }
    return 'horizontal';
  };

  const visibleMembers: FamilyMemberNode[] = filteredRawMembers.map((n) => {
    const variant = resolveVariant(n);
    if (variant === 'vertical') verticalNodeCount += 1;

    return {
      ...n,
      type: 'customMemberNode',
      data: {
        ...n.data,
        variant,
        isAncestorSpine: ancestorSpineIds.has(n.id),
        isRootFocus: Boolean(activeRootId && n.id === activeRootId && options.scope !== 'ALL'),
      },
    };
  });

  const visibleMemberMap = new Map<string, FamilyMemberNode>(
    visibleMembers.map((n) => [n.id, n])
  );

  // 5. Xây dựng FamilyUnit, CoupleAnchor và Edges theo Kiểu vẽ (MAIN vs FULL)
  const units: FamilyUnit[] = [];
  const memberToUnitId = new Map<string, string>();
  const anchorNodes: CoupleAnchorNode[] = [];
  const coupleKeyToAnchorId = new Map<string, string>();
  const personToAnchorIds = new Map<string, string[]>();
  const builtEdges: Edge[] = [];

  if (options.style === 'MAIN') {
    visibleMembers.forEach((member) => {
      const unitId = `unit-${member.id}`;
      units.push({
        id: unitId,
        memberIds: [member.id],
        generation: Math.max(1, Number(member.data.generation) || 1),
        sortOrder: Number(member.data.birth_order ?? 99) * 1000 + Number(member.id),
      });
      memberToUnitId.set(member.id, unitId);
    });

    const unitEdges: Array<{ source: string; target: string }> = [];
    visibleMembers.forEach((child) => {
      const p = parentsMap.get(child.id);
      if (!p) return;

      const parentId =
        p.fatherId && visibleMemberMap.has(p.fatherId)
          ? p.fatherId
          : p.motherId && visibleMemberMap.has(p.motherId)
            ? p.motherId
            : null;

      if (!parentId) return;

      const isSpineEdge = ancestorSpineIds.has(parentId);
      builtEdges.push({
        id: `e-main-${parentId}-${child.id}`,
        source: parentId,
        sourceHandle: 'bottom',
        target: child.id,
        targetHandle: 'top',
        type: 'smoothstep',
        style: isSpineEdge
          ? { stroke: '#A8A29E', strokeWidth: 2, strokeDasharray: '5,4' }
          : { stroke: '#78716C', strokeWidth: 2 },
      });

      const parentUnit = memberToUnitId.get(parentId);
      const childUnit = memberToUnitId.get(child.id);
      if (parentUnit && childUnit) {
        unitEdges.push({ source: parentUnit, target: childUnit });
      }
    });

    const layouted = layoutFamilyUnits(units, visibleMembers, [], builtEdges, unitEdges);
    return {
      nodes: layouted.nodes,
      edges: layouted.edges,
      visibleMemberCount: visibleMembers.length,
      activeRootName,
      activeBranchName,
      maleBloodlineMemberIds,
      verticalNodeCount,
    };
  }

  // CHẾ ĐỘ 2 (FULL): Gom khối Gia đình (Cha–Mẹ liền khối, con nối từ trung điểm phía dưới)
  const assignedMembers = new Set<string>();

  const orderedPrimaries = [...visibleMembers].sort((a, b) => {
    const aExt = externalSpouseIds.has(a.id) ? 1 : 0;
    const bExt = externalSpouseIds.has(b.id) ? 1 : 0;
    if (aExt !== bExt) return aExt - bExt;
    if (a.data.generation !== b.data.generation) return a.data.generation - b.data.generation;
    return Number(a.data.birth_order ?? 99) - Number(b.data.birth_order ?? 99);
  });

  orderedPrimaries.forEach((primary) => {
    if (assignedMembers.has(primary.id)) return;

    const unitId = `unit-${primary.id}`;
    const generation = Math.max(1, Number(primary.data.generation) || 1);

    const candidateSpouses = ancestorSpineIds.has(primary.id)
      ? []
      : (spousesOf.get(primary.id) || [])
          .filter(
            ({ spouseId }) =>
              visibleMemberMap.has(spouseId) &&
              !assignedMembers.has(spouseId) &&
              !ancestorSpineIds.has(spouseId)
          )
          .sort((a, b) => a.marriageOrder - b.marriageOrder);

    let memberIds: string[];
    if (candidateSpouses.length === 0) {
      memberIds = [primary.id];
    } else {
      const leftSpouses = candidateSpouses
        .filter((_, idx) => idx % 2 === 0)
        .map((s) => s.spouseId);
      const rightSpouses = candidateSpouses
        .filter((_, idx) => idx % 2 === 1)
        .map((s) => s.spouseId);
      memberIds = [...leftSpouses, primary.id, ...rightSpouses];
    }

    memberIds.forEach((id) => {
      assignedMembers.add(id);
      memberToUnitId.set(id, unitId);
    });

    units.push({
      id: unitId,
      memberIds,
      generation,
      sortOrder: Number(primary.data.birth_order ?? 99) * 1000 + Number(primary.id),
    });

    candidateSpouses.forEach(({ spouseId }) => {
      const idxA = memberIds.indexOf(primary.id);
      const idxB = memberIds.indexOf(spouseId);
      const leftNodeId = idxA < idxB ? primary.id : spouseId;
      const rightNodeId = idxA < idxB ? spouseId : primary.id;

      const pairKey = [primary.id, spouseId].sort().join('_');
      const anchorId = `anchor-${pairKey}`;

      coupleKeyToAnchorId.set(pairKey, anchorId);
      personToAnchorIds.set(primary.id, [
        ...(personToAnchorIds.get(primary.id) || []),
        anchorId,
      ]);
      personToAnchorIds.set(spouseId, [
        ...(personToAnchorIds.get(spouseId) || []),
        anchorId,
      ]);

      anchorNodes.push({
        id: anchorId,
        type: 'coupleAnchor',
        position: { x: 0, y: 0 },
        data: {
          coupleKey: pairKey,
          leftNodeId,
          rightNodeId,
          unitId,
        },
      });

      builtEdges.push({
        id: `e-bracket-${leftNodeId}-${anchorId}`,
        source: leftNodeId,
        sourceHandle: 'bottom',
        target: anchorId,
        targetHandle: 'top',
        type: 'coupleBracketEdge',
      });

      builtEdges.push({
        id: `e-bracket-${rightNodeId}-${anchorId}`,
        source: rightNodeId,
        sourceHandle: 'bottom',
        target: anchorId,
        targetHandle: 'top',
        type: 'coupleBracketEdge',
      });
    });
  });

  // 6. Nối các con từ đúng `coupleAnchor` của cặp Cha–Mẹ (hoặc từ cha/mẹ đơn) đi xuống
  const unitEdges: Array<{ source: string; target: string }> = [];

  visibleMembers.forEach((child) => {
    const p = parentsMap.get(child.id);
    if (!p) return;

    const visibleFather = p.fatherId && visibleMemberMap.has(p.fatherId) ? p.fatherId : null;
    const visibleMother = p.motherId && visibleMemberMap.has(p.motherId) ? p.motherId : null;

    let sourceId: string | null = null;
    let sourceUnitId: string | undefined;

    if (visibleFather && visibleMother) {
      const pairKey = [visibleFather, visibleMother].sort().join('_');
      const anchorId = coupleKeyToAnchorId.get(pairKey);
      if (anchorId) {
        sourceId = anchorId;
        sourceUnitId = memberToUnitId.get(visibleFather);
      }
    }

    if (!sourceId) {
      const singleParent = visibleFather || visibleMother;
      if (singleParent) {
        const anchors = personToAnchorIds.get(singleParent) || [];
        if (anchors.length === 1) {
          sourceId = anchors[0];
        } else {
          sourceId = singleParent;
        }
        sourceUnitId = memberToUnitId.get(singleParent);
      }
    }

    if (!sourceId) return;

    const isSpineEdge = Boolean(
      (visibleFather && ancestorSpineIds.has(visibleFather)) ||
        (visibleMother && ancestorSpineIds.has(visibleMother))
    );

    builtEdges.push({
      id: `e-child-${sourceId}-${child.id}`,
      source: sourceId,
      sourceHandle: 'bottom',
      target: child.id,
      targetHandle: 'top',
      type: 'smoothstep',
      style: isSpineEdge
        ? { stroke: '#A8A29E', strokeWidth: 2, strokeDasharray: '5,4' }
        : { stroke: '#78716C', strokeWidth: 2 },
    });

    const childUnitId = memberToUnitId.get(child.id);
    if (sourceUnitId && childUnitId) {
      unitEdges.push({ source: sourceUnitId, target: childUnitId });
    }
  });

  const layouted = layoutFamilyUnits(
    units,
    visibleMembers,
    anchorNodes,
    builtEdges,
    unitEdges
  );

  return {
    nodes: layouted.nodes,
    edges: layouted.edges,
    visibleMemberCount: visibleMembers.length,
    activeRootName,
    activeBranchName,
    maleBloodlineMemberIds,
    verticalNodeCount,
  };
}