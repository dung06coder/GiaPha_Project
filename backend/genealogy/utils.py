from django.db import connection
from django.db.models import Q
from .models import Marriage, Member


def get_ancestor_path(member_id):
    """
    Sử dụng 1 câu lệnh WITH RECURSIVE duy nhất để truy vết ngược từ member_id lên Thủy tổ
    qua cả father_id và mother_id. Ghi kèm child_id để truy lại chính xác chuỗi đường đi.
    """
    query = """
        WITH RECURSIVE Ancestors AS (
            SELECT
                id,
                full_name,
                father_id,
                mother_id,
                generation,
                birth_order,
                gender,
                0 AS depth,
                CAST(NULL AS SIGNED) AS child_id
            FROM members
            WHERE id = %s

            UNION ALL

            SELECT
                m.id,
                m.full_name,
                m.father_id,
                m.mother_id,
                m.generation,
                m.birth_order,
                m.gender,
                a.depth + 1 AS depth,
                a.id AS child_id
            FROM members m
            INNER JOIN Ancestors a ON m.id = a.father_id OR m.id = a.mother_id
            WHERE a.depth < 25
        )
        SELECT id, full_name, father_id, mother_id, generation, birth_order, gender, depth, child_id
        FROM Ancestors
        ORDER BY depth ASC, id ASC;
    """
    with connection.cursor() as cursor:
        cursor.execute(query, [member_id])
        columns = [col[0] for col in cursor.description]
        rows = [dict(zip(columns, row)) for row in cursor.fetchall()]

    unique_nodes = []
    seen = set()
    for row in rows:
        if row['id'] not in seen:
            seen.add(row['id'])
            unique_nodes.append(row)
    return unique_nodes


def _get_spouses(member_id):
    """Lấy danh sách vợ/chồng của member_id trong 1 truy vấn select_related (không N+1)."""
    marriages = (
        Marriage.objects.select_related('husband', 'wife')
        .filter(Q(husband_id=member_id) | Q(wife_id=member_id))
        .order_by('marriage_order', 'id')
    )
    spouses = []
    for m in marriages:
        sp = m.wife if m.husband_id == member_id else m.husband
        spouses.append({
            'id': sp.id,
            'full_name': sp.full_name,
            'gender': sp.gender,
            'marriage_order': m.marriage_order or 1,
        })
    return spouses


def _build_chain_to_ancestor(ancestor_rows, target_ancestor_id):
    """Dựng chuỗi ID từ bản thân (depth=0) đi ngược lên target_ancestor_id."""
    by_id = {row['id']: row for row in ancestor_rows}
    if target_ancestor_id not in by_id:
        return []

    chain_down = []
    curr_id = target_ancestor_id
    guard = set()
    while curr_id is not None and curr_id not in guard:
        guard.add(curr_id)
        chain_down.append(curr_id)
        node = by_id.get(curr_id)
        curr_id = node['child_id'] if node else None

    chain_down.reverse()
    return chain_down


def _dedupe_consecutive(path_ids):
    result = []
    for node_id in path_ids:
        if not result or result[-1] != node_id:
            result.append(node_id)
    return result


def _pairs_from_path(path_node_ids):
    return [
        [path_node_ids[i], path_node_ids[i + 1]]
        for i in range(len(path_node_ids) - 1)
    ]


def _ancestor_term(dist, gender):
    if dist == 1:
        return "Cha" if gender == 'MALE' else "Mẹ"
    if dist == 2:
        return "Ông" if gender == 'MALE' else "Bà"
    if dist == 3:
        return "Cụ" if gender == 'MALE' else "Cụ bà"
    return f"Tổ tiên (trên {dist} đời)"


def _descendant_term(dist, gender):
    if dist == 1:
        return "Con trai" if gender == 'MALE' else "Con gái"
    if dist == 2:
        return "Cháu nội"
    return f"Cháu chắt (dưới {dist} đời)"


def _find_bloodline_relation(x_id, y_id, path_x=None, path_y=None):
    """
    Tìm quan hệ huyết thống thuần giữa x và y qua LCA.
    Trả về dict chi tiết gồm loại quan hệ (kind), khoảng cách đời và chuỗi đường đi.
    """
    path_x = path_x if path_x is not None else get_ancestor_path(x_id)
    path_y = path_y if path_y is not None else get_ancestor_path(y_id)

    if not path_x or not path_y:
        return None

    path_x_dict = {node['id']: node for node in path_x}
    path_y_dict = {node['id']: node for node in path_y}

    lca = None
    best_total_dist = None
    for node_x in path_x:
        if node_x['id'] in path_y_dict:
            total_dist = node_x['depth'] + path_y_dict[node_x['id']]['depth']
            if best_total_dist is None or total_dist < best_total_dist:
                best_total_dist = total_dist
                lca = node_x

    if not lca:
        return None

    chain_x = _build_chain_to_ancestor(path_x, lca['id'])
    chain_y = _build_chain_to_ancestor(path_y, lca['id'])
    full_path = chain_x + list(reversed(chain_y[:-1]))

    dist_x = len(chain_x) - 1
    dist_y = len(chain_y) - 1
    gender_y = path_y[0]['gender']
    is_y_senior = None

    if dist_y == 0:
        kind = 'ANCESTOR'
        term = _ancestor_term(dist_x, gender_y)
    elif dist_x == 0:
        kind = 'DESCENDANT'
        term = _descendant_term(dist_y, gender_y)
    else:
        branch_x_child_id = chain_x[-2]
        branch_y_child_id = chain_y[-2]
        order_x = path_x_dict[branch_x_child_id]['birth_order'] or 99
        order_y = path_y_dict[branch_y_child_id]['birth_order'] or 99
        is_y_senior = order_y < order_x

        if dist_x == dist_y:
            if dist_x == 1:
                kind = 'SIBLING'
                if is_y_senior:
                    term = "Anh" if gender_y == 'MALE' else "Chị"
                else:
                    term = "Em trai" if gender_y == 'MALE' else "Em gái"
            else:
                kind = 'COUSIN'
                if is_y_senior:
                    term = "Anh họ" if gender_y == 'MALE' else "Chị họ"
                else:
                    term = "Em họ"
        elif dist_x > dist_y:
            diff = dist_x - dist_y
            if diff == 1:
                kind = 'UNCLE_AUNT'
                if gender_y == 'MALE':
                    term = "Bác" if is_y_senior else "Chú"
                else:
                    term = "Bác gái" if is_y_senior else "Cô"
            elif diff == 2:
                kind = 'GRAND_UNCLE_AUNT'
                term = "Ông trẻ" if gender_y == 'MALE' else "Bà trẻ"
            else:
                kind = 'SENIOR_RELATIVE'
                term = f"Bậc cha chú (cách {diff} đời)"
        else:
            kind = 'NEPHEW_NIECE'
            term = "Cháu họ"

    return {
        'term': term,
        'kind': kind,
        'dist_x': dist_x,
        'dist_y': dist_y,
        'is_y_senior': is_y_senior,
        'y_gender': gender_y,
        'lca_id': lca['id'],
        'lca_name': lca['full_name'],
        'path_node_ids': full_path,
    }


def _map_term_for_spouse_of_b(rel_a_to_sb, b_gender, sb_gender):
    """
    Suy luận cách A gọi B khi B là vợ/chồng của S_b (người có huyết thống với A).
    VD: A gọi S_b là Con trai -> A gọi B (vợ S_b) là Con dâu.
    """
    kind = rel_a_to_sb['kind']
    dist_x = rel_a_to_sb['dist_x']
    dist_y = rel_a_to_sb['dist_y']
    is_senior = rel_a_to_sb['is_y_senior']

    if kind == 'DESCENDANT':
        if dist_y == 1:
            return "Con dâu" if b_gender == 'FEMALE' else "Con rể"
        if dist_y == 2:
            return "Cháu dâu" if b_gender == 'FEMALE' else "Cháu rể"
        return (
            f"Cháu dâu (dưới {dist_y} đời)"
            if b_gender == 'FEMALE'
            else f"Cháu rể (dưới {dist_y} đời)"
        )

    if kind == 'ANCESTOR':
        return _ancestor_term(dist_x, b_gender)

    if kind == 'SIBLING':
        if is_senior:
            return "Chị dâu" if b_gender == 'FEMALE' else "Anh rể"
        return "Em dâu" if b_gender == 'FEMALE' else "Em rể"

    if kind == 'COUSIN':
        if is_senior:
            return "Chị dâu họ" if b_gender == 'FEMALE' else "Anh rể họ"
        return "Em dâu họ" if b_gender == 'FEMALE' else "Em rể họ"

    if kind == 'UNCLE_AUNT':
        if is_senior:
            return "Bác gái" if b_gender == 'FEMALE' else "Bác rể"
        if sb_gender == 'MALE':
            return "Thím" if b_gender == 'FEMALE' else "Chú rể"
        return "Chú rể (Dượng)" if b_gender == 'MALE' else "Cô"

    if kind == 'GRAND_UNCLE_AUNT':
        return "Bà trẻ" if b_gender == 'FEMALE' else "Ông trẻ"

    if kind == 'NEPHEW_NIECE':
        return "Cháu dâu họ" if b_gender == 'FEMALE' else "Cháu rể họ"

    return f"Bậc cha chú (cách {dist_x - dist_y} đời)"


def _map_term_when_a_is_spouse(rel_sa_to_b, sa_gender, b_gender):
    """
    Suy luận cách A gọi B khi A là vợ/chồng của S_a (người có huyết thống với B).
    VD: S_a (chồng) gọi B là Cha -> A (vợ) gọi B là Bố chồng.
    """
    side = "chồng" if sa_gender == 'MALE' else "vợ"
    kind = rel_sa_to_b['kind']
    dist_x = rel_sa_to_b['dist_x']
    dist_y = rel_sa_to_b['dist_y']
    is_senior = rel_sa_to_b['is_y_senior']

    if kind == 'ANCESTOR':
        if dist_x == 1:
            return f"Bố {side}" if b_gender == 'MALE' else f"Mẹ {side}"
        if dist_x == 2:
            return f"Ông {side}" if b_gender == 'MALE' else f"Bà {side}"
        if dist_x == 3:
            return f"Cụ {side}" if b_gender == 'MALE' else f"Cụ bà {side}"
        return f"Tổ tiên bên {side} (trên {dist_x} đời)"

    if kind == 'DESCENDANT':
        return _descendant_term(dist_y, b_gender)

    if kind == 'SIBLING':
        if is_senior:
            return f"Anh {side}" if b_gender == 'MALE' else f"Chị {side}"
        return f"Em {side}"

    if kind == 'COUSIN':
        if is_senior:
            return f"Anh họ {side}" if b_gender == 'MALE' else f"Chị họ {side}"
        return f"Em họ {side}"

    return rel_sa_to_b['term']


def _map_term_both_spouses(rel_sa_to_sb, sa_gender, sb_gender, b_gender):
    """Suy luận cách A gọi B khi cả hai đều là dâu/rể (VD: Mẹ chồng-Con dâu, Chị em dâu)."""
    if rel_sa_to_sb['kind'] == 'ANCESTOR':
        return _map_term_when_a_is_spouse(rel_sa_to_sb, sa_gender, b_gender)
    return _map_term_for_spouse_of_b(rel_sa_to_sb, b_gender, sb_gender)


def analyze_relationship(person_a_id, person_b_id):
    """
    Phân tích toàn diện quan hệ giữa A và B (hỗ trợ cả huyết thống trực tiếp,
    con dâu/con rể, bố mẹ chồng/vợ, chị em dâu và vợ cả - vợ hai).
    """
    a_id = int(person_a_id)
    b_id = int(person_b_id)

    if a_id == b_id:
        member = Member.objects.filter(id=a_id).first()
        return {
            'term': "Bản thân",
            'lca_id': a_id,
            'lca_name': member.full_name if member else None,
            'path_node_ids': [a_id],
            'path_edge_pairs': [],
        }

    path_a = get_ancestor_path(a_id)
    path_b = get_ancestor_path(b_id)

    if not path_a or not path_b:
        return {
            'term': "Không xác định",
            'lca_id': None,
            'lca_name': None,
            'path_node_ids': [],
            'path_edge_pairs': [],
        }

    gender_b = path_b[0]['gender']
    spouses_a = _get_spouses(a_id)
    spouses_b = _get_spouses(b_id)

    # TẦNG 0: A và B là Vợ - Chồng trực tiếp
    if any(sp['id'] == b_id for sp in spouses_a):
        path_ids = [a_id, b_id]
        return {
            'term': "Chồng" if gender_b == 'MALE' else "Vợ",
            'lca_id': None,
            'lca_name': None,
            'path_node_ids': path_ids,
            'path_edge_pairs': _pairs_from_path(path_ids),
        }

    # TẦNG 1: Huyết thống trực tiếp qua LCA
    direct_rel = _find_bloodline_relation(a_id, b_id, path_x=path_a, path_y=path_b)
    if direct_rel:
        path_ids = _dedupe_consecutive(direct_rel['path_node_ids'])
        return {
            'term': direct_rel['term'],
            'lca_id': direct_rel['lca_id'],
            'lca_name': direct_rel['lca_name'],
            'path_node_ids': path_ids,
            'path_edge_pairs': _pairs_from_path(path_ids),
        }

    # TẦNG 2: Bắc cầu qua 1 bước hôn nhân (1 trong 2 người là dâu/rể/vợ của người trong họ)
    best_one_hop = None

    # 2A: B là vợ/chồng của S_b có quan hệ huyết thống với A (VD: Nguyễn Văn Tổ -> Lê Thị Cả)
    for sp_b in spouses_b:
        rel_a_to_sb = _find_bloodline_relation(a_id, sp_b['id'], path_x=path_a)
        if not rel_a_to_sb:
            continue
        path_ids = _dedupe_consecutive(rel_a_to_sb['path_node_ids'] + [b_id])
        candidate = {
            'term': _map_term_for_spouse_of_b(rel_a_to_sb, gender_b, sp_b['gender']),
            'lca_id': rel_a_to_sb['lca_id'],
            'lca_name': rel_a_to_sb['lca_name'],
            'path_node_ids': path_ids,
            'path_edge_pairs': _pairs_from_path(path_ids),
        }
        if best_one_hop is None or len(path_ids) < len(best_one_hop['path_node_ids']):
            best_one_hop = candidate

    # 2B: A là vợ/chồng của S_a có quan hệ huyết thống với B (VD: Lê Thị Cả -> Nguyễn Văn Tổ)
    for sp_a in spouses_a:
        rel_sa_to_b = _find_bloodline_relation(sp_a['id'], b_id, path_y=path_b)
        if not rel_sa_to_b:
            continue
        path_ids = _dedupe_consecutive([a_id] + rel_sa_to_b['path_node_ids'])
        candidate = {
            'term': _map_term_when_a_is_spouse(rel_sa_to_b, sp_a['gender'], gender_b),
            'lca_id': rel_sa_to_b['lca_id'],
            'lca_name': rel_sa_to_b['lca_name'],
            'path_node_ids': path_ids,
            'path_edge_pairs': _pairs_from_path(path_ids),
        }
        if best_one_hop is None or len(path_ids) < len(best_one_hop['path_node_ids']):
            best_one_hop = candidate

    if best_one_hop:
        return best_one_hop

    # TẦNG 3A: Chung chồng / chung vợ (VD: Vợ cả Lê Thị Cả <-> Vợ hai Phạm Thị Hai)
    spouses_b_by_id = {sp['id']: sp for sp in spouses_b}
    for sp_a in spouses_a:
        if sp_a['id'] in spouses_b_by_id:
            sp_b_match = spouses_b_by_id[sp_a['id']]
            if sp_b_match['marriage_order'] < sp_a['marriage_order']:
                term = "Chị (Vợ cả)" if gender_b == 'FEMALE' else "Anh"
            elif sp_b_match['marriage_order'] > sp_a['marriage_order']:
                term = "Em (Vợ hai)" if gender_b == 'FEMALE' else "Em"
            else:
                term = "Đồng phối ngẫu"

            path_ids = [a_id, sp_a['id'], b_id]
            return {
                'term': term,
                'lca_id': sp_a['id'],
                'lca_name': sp_a['full_name'],
                'path_node_ids': path_ids,
                'path_edge_pairs': _pairs_from_path(path_ids),
            }

    # TẦNG 3B: Bắc cầu qua 2 bước hôn nhân (VD: Mẹ chồng - Con dâu khi thiếu mother_id, Chị em dâu)
    best_two_hop = None
    for sp_a in spouses_a:
        for sp_b in spouses_b:
            rel_sa_to_sb = _find_bloodline_relation(sp_a['id'], sp_b['id'])
            if not rel_sa_to_sb:
                continue
            path_ids = _dedupe_consecutive([a_id] + rel_sa_to_sb['path_node_ids'] + [b_id])
            candidate = {
                'term': _map_term_both_spouses(
                    rel_sa_to_sb, sp_a['gender'], sp_b['gender'], gender_b
                ),
                'lca_id': rel_sa_to_sb['lca_id'],
                'lca_name': rel_sa_to_sb['lca_name'],
                'path_node_ids': path_ids,
                'path_edge_pairs': _pairs_from_path(path_ids),
            }
            if best_two_hop is None or len(path_ids) < len(best_two_hop['path_node_ids']):
                best_two_hop = candidate

    if best_two_hop:
        return best_two_hop

    return {
        'term': "Không cùng huyết thống (Khác họ/nhánh)",
        'lca_id': None,
        'lca_name': None,
        'path_node_ids': [],
        'path_edge_pairs': [],
    }


def calculate_relationship(person_a_id, person_b_id):
    """Hàm tương thích ngược: chỉ trả về chuỗi cách A gọi B."""
    return analyze_relationship(person_a_id, person_b_id)['term']