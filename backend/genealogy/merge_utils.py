import unicodedata
from collections import deque
from datetime import date
from django.db import transaction
from django.utils import timezone

from .models import Marriage, Member, MergeRequest


COMPARABLE_FIELDS = [
    'full_name',
    'alias_name',
    'gender',
    'birth_order',
    'is_adopted',
    'birth_date_solar',
    'is_alive',
    'death_date_lunar_day',
    'death_date_lunar_month',
    'death_date_solar',
    'avatar_url',
    'burial_info',
    'biography',
]

FIELD_LABELS = {
    'full_name': 'Họ và tên',
    'alias_name': 'Tên tự / hiệu / thụy',
    'gender': 'Giới tính',
    'birth_order': 'Con thứ mấy',
    'is_adopted': 'Con nuôi',
    'birth_date_solar': 'Ngày sinh (Dương lịch)',
    'is_alive': 'Tình trạng sống/mất',
    'death_date_lunar_day': 'Ngày mất (Âm lịch)',
    'death_date_lunar_month': 'Tháng mất (Âm lịch)',
    'death_date_solar': 'Ngày mất (Dương lịch)',
    'avatar_url': 'Ảnh đại diện',
    'burial_info': 'Thông tin mộ phần',
    'biography': 'Tiểu sử / Công đức',
}

DATE_FIELDS = {'birth_date_solar', 'death_date_solar'}
INT_FIELDS = {'birth_order', 'death_date_lunar_day', 'death_date_lunar_month'}
BOOL_FIELDS = {'is_adopted', 'is_alive'}


def normalize_vietnamese(text: str) -> str:
    """Chuẩn hóa chuỗi tiếng Việt về chữ thường không dấu (đồng bộ với Frontend)."""
    if not text:
        return ''
    decomposed = unicodedata.normalize('NFD', str(text))
    no_marks = ''.join(ch for ch in decomposed if unicodedata.category(ch) != 'Mn')
    cleaned = no_marks.replace('đ', 'd').replace('Đ', 'd').lower().strip()
    return ' '.join(cleaned.split())


def levenshtein_distance(a: str, b: str) -> int:
    """Tính khoảng cách chỉnh sửa Levenshtein giữa 2 chuỗi."""
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)

    prev_row = list(range(len(b) + 1))
    for i, ch_a in enumerate(a, start=1):
        curr_row = [i]
        for j, ch_b in enumerate(b, start=1):
            insert_cost = curr_row[j - 1] + 1
            delete_cost = prev_row[j] + 1
            replace_cost = prev_row[j - 1] + (0 if ch_a == ch_b else 1)
            curr_row.append(min(insert_cost, delete_cost, replace_cost))
        prev_row = curr_row
    return prev_row[-1]

def name_similarity(name_a: str, name_b: str) -> float:
    """
    Tính độ tương đồng tên người Việt (0.0 -> 1.0):
    Ưu tiên Tên chính (từ cuối cùng, trọng số 65%) kết hợp toàn họ tên (35%)
    để tránh việc các anh em cùng Họ + Tên đệm (VD: 'Nguyễn Văn ...') bị tính nhầm là nghi ngờ trùng.
    """
    na = normalize_vietnamese(name_a)
    nb = normalize_vietnamese(name_b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0

    full_max_len = max(len(na), len(nb))
    full_sim = max(0.0, 1.0 - (levenshtein_distance(na, nb) / full_max_len))

    tokens_a = na.split()
    tokens_b = nb.split()
    given_a = tokens_a[-1]
    given_b = tokens_b[-1]

    given_max_len = max(len(given_a), len(given_b))
    given_sim = max(0.0, 1.0 - (levenshtein_distance(given_a, given_b) / given_max_len))

    return (0.65 * given_sim) + (0.35 * full_sim)


def _normalize_empty(value):
    """Coi chuỗi rỗng và None là tương đương nhau khi so sánh khác biệt."""
    if value is None:
        return None
    if isinstance(value, str):
        stripped = value.strip()
        return stripped if stripped != '' else None
    return value


def _serialize_date(value):
    if value is None:
        return None
    if isinstance(value, date):
        return value.isoformat()
    return str(value)


def _parse_field_value(field: str, value):
    """Chuyển đổi giá trị JSON về đúng kiểu Python của Django Model."""
    cleaned = _normalize_empty(value)
    if field in BOOL_FIELDS:
        if isinstance(cleaned, bool):
            return cleaned
        if isinstance(cleaned, str):
            return cleaned.lower() in {'true', '1', 'yes'}
        return bool(cleaned) if cleaned is not None else (field == 'is_alive')

    if cleaned is None:
        return None

    if field in INT_FIELDS:
        try:
            return int(cleaned)
        except (TypeError, ValueError):
            return None

    if field in DATE_FIELDS:
        if isinstance(cleaned, date):
            return cleaned
        try:
            return date.fromisoformat(str(cleaned)[:10])
        except ValueError:
            return None

    return str(cleaned)


def _extract_year(date_val):
    if not date_val:
        return None
    text = str(date_val)
    if len(text) >= 4 and text[:4].isdigit():
        return int(text[:4])
    return None


def serialize_member_for_merge(member: Member) -> dict:
    """Chuyển 1 bản ghi Member sang dict chuẩn phục vụ so sánh Diff & backup_snapshot."""
    return {
        'source_key': str(member.id),
        'db_id': member.id,
        'sync_uuid': str(member.sync_uuid) if member.sync_uuid else None,
        'full_name': member.full_name,
        'alias_name': member.alias_name,
        'gender': member.gender,
        'generation': member.generation,
        'branch_id': member.branch_id,
        'father_key': str(member.father_id) if member.father_id else None,
        'mother_key': str(member.mother_id) if member.mother_id else None,
        'is_adopted': bool(member.is_adopted),
        'birth_order': member.birth_order,
        'birth_date_solar': _serialize_date(member.birth_date_solar),
        'is_alive': bool(member.is_alive),
        'death_date_lunar_day': member.death_date_lunar_day,
        'death_date_lunar_month': member.death_date_lunar_month,
        'death_date_solar': _serialize_date(member.death_date_solar),
        'avatar_url': member.avatar_url,
        'burial_info': member.burial_info,
        'biography': member.biography,
    }


def export_subtree_payload(clan, anchor_member: Member) -> dict:
    """
    Xuất toàn bộ nhánh con bắt đầu từ anchor_member (hậu duệ theo BFS + vợ/chồng của họ)
    thành cấu trúc payload chuẩn dùng cho cả So sánh Diff, Gửi nhánh và Backup Snapshot.
    """
    all_clan_members = list(Member.objects.filter(clan=clan).order_by('generation', 'birth_order', 'id'))
    member_by_id = {m.id: m for m in all_clan_members}

    children_by_parent = {}
    for m in all_clan_members:
        if m.father_id:
            children_by_parent.setdefault(m.father_id, []).append(m.id)
        if m.mother_id:
            children_by_parent.setdefault(m.mother_id, []).append(m.id)

    # 1. BFS đi xuống từ anchor_member lấy toàn bộ hậu duệ
    included_ids = {anchor_member.id}
    queue = deque([anchor_member.id])
    while queue:
        curr_id = queue.popleft()
        for child_id in children_by_parent.get(curr_id, []):
            if child_id not in included_ids and child_id in member_by_id:
                included_ids.add(child_id)
                queue.append(child_id)

    # 2. Kéo thêm vợ/chồng của mọi thành viên trong nhánh từ bảng marriages
    all_marriages = list(
        Marriage.objects.filter(clan=clan)
        .select_related('husband', 'wife')
        .order_by('husband_id', 'marriage_order')
    )
    subtree_marriages = []
    spouse_extra_ids = set()
    for mar in all_marriages:
        if mar.husband_id in included_ids or mar.wife_id in included_ids:
            subtree_marriages.append(mar)
            if mar.husband_id in member_by_id:
                spouse_extra_ids.add(mar.husband_id)
            if mar.wife_id in member_by_id:
                spouse_extra_ids.add(mar.wife_id)

    included_ids.update(spouse_extra_ids)

    members_list = []
    for m in all_clan_members:
        if m.id not in included_ids:
            continue
        item = serialize_member_for_merge(m)
        # Chỉ giữ father_key / mother_key nếu cha/mẹ cũng nằm trong nhánh xuất
        if m.father_id not in included_ids:
            item['father_key'] = None
        if m.mother_id not in included_ids:
            item['mother_key'] = None
        members_list.append(item)

    marriages_list = [
        {
            'sync_uuid': str(mar.sync_uuid) if mar.sync_uuid else None,
            'husband_key': str(mar.husband_id),
            'wife_key': str(mar.wife_id),
            'marriage_order': mar.marriage_order,
            'marriage_date': _serialize_date(mar.marriage_date),
            'status': mar.status,
        }
        for mar in subtree_marriages
        if mar.husband_id in included_ids and mar.wife_id in included_ids
    ]

    return {
        'anchor_source_key': str(anchor_member.id),
        'anchor_generation': anchor_member.generation,
        'members': members_list,
        'marriages': marriages_list,
    }


def normalize_incoming_source_payload(raw_payload: dict) -> dict:
    """
    Chuẩn hóa dữ liệu JSON người dùng gửi lên (hỗ trợ cả key 'source_key' lẫn 'id')
    và kiểm tra tính hợp lệ cơ bản trước khi chạy Tree Alignment.
    """
    raw_members = raw_payload.get('members') or []
    raw_marriages = raw_payload.get('marriages') or []

    if not isinstance(raw_members, list) or len(raw_members) == 0:
        raise ValueError("Dữ liệu nhánh gửi lên phải có ít nhất 1 thành viên trong mảng 'members'.")

    members = []
    seen_keys = set()
    for idx, item in enumerate(raw_members):
        if not isinstance(item, dict):
            continue
        key = str(item.get('source_key') or item.get('id') or f'src-{idx + 1}')
        if key in seen_keys:
            raise ValueError(f"Trùng mã thành viên '{key}' trong dữ liệu gửi lên.")
        seen_keys.add(key)

        full_name = str(item.get('full_name') or '').strip()
        if not full_name:
            raise ValueError(f"Thành viên '{key}' bị thiếu họ tên (full_name).")

        father_key = item.get('father_key') if item.get('father_key') is not None else item.get('father_id')
        mother_key = item.get('mother_key') if item.get('mother_key') is not None else item.get('mother_id')

        members.append({
            'source_key': key,
            'sync_uuid': str(item['sync_uuid']) if item.get('sync_uuid') else None,
            'full_name': full_name,
            'alias_name': _normalize_empty(item.get('alias_name')),
            'gender': str(item.get('gender') or 'MALE').upper(),
            'generation': int(item.get('generation') or 1),
            'father_key': str(father_key) if father_key not in (None, '') else None,
            'mother_key': str(mother_key) if mother_key not in (None, '') else None,
            'is_adopted': bool(item.get('is_adopted', False)),
            'birth_order': int(item['birth_order']) if item.get('birth_order') not in (None, '') else None,
            'birth_date_solar': _normalize_empty(item.get('birth_date_solar')),
            'is_alive': bool(item.get('is_alive', True)),
            'death_date_lunar_day': (
                int(item['death_date_lunar_day'])
                if item.get('death_date_lunar_day') not in (None, '')
                else None
            ),
            'death_date_lunar_month': (
                int(item['death_date_lunar_month'])
                if item.get('death_date_lunar_month') not in (None, '')
                else None
            ),
            'death_date_solar': _normalize_empty(item.get('death_date_solar')),
            'avatar_url': _normalize_empty(item.get('avatar_url')),
            'burial_info': _normalize_empty(item.get('burial_info')),
            'biography': _normalize_empty(item.get('biography')),
        })

    # Xác định Điểm Neo của Bản B
    anchor_key = raw_payload.get('anchor_source_key')
    anchor_key = str(anchor_key) if anchor_key not in (None, '') else None
    if not anchor_key or anchor_key not in seen_keys:
        # Mặc định chọn thành viên đời cao nhất (generation nhỏ nhất) không có cha mẹ trong nhánh
        root_candidates = sorted(
            members,
            key=lambda m: (
                0 if (not m['father_key'] and not m['mother_key']) else 1,
                m['generation'],
                m['birth_order'] or 99,
            ),
        )
        anchor_key = root_candidates[0]['source_key']

    anchor_member_dict = next(m for m in members if m['source_key'] == anchor_key)

    marriages = []
    for mar in raw_marriages:
        if not isinstance(mar, dict):
            continue
        h_key = mar.get('husband_key') if mar.get('husband_key') is not None else mar.get('husband_id')
        w_key = mar.get('wife_key') if mar.get('wife_key') is not None else mar.get('wife_id')
        if h_key in (None, '') or w_key in (None, ''):
            continue
        h_str, w_str = str(h_key), str(w_key)
        if h_str in seen_keys and w_str in seen_keys and h_str != w_str:
            marriages.append({
                'sync_uuid': str(mar['sync_uuid']) if mar.get('sync_uuid') else None,
                'husband_key': h_str,
                'wife_key': w_str,
                'marriage_order': int(mar.get('marriage_order') or 1),
                'marriage_date': _normalize_empty(mar.get('marriage_date')),
                'status': str(mar.get('status') or 'MARRIED').upper(),
            })

    return {
        'anchor_source_key': anchor_key,
        'anchor_generation': anchor_member_dict['generation'],
        'members': members,
        'marriages': marriages,
    }


def compute_match_score(target_m: dict, source_m: dict) -> tuple[int, str]:
    """
    Tính điểm tương đồng (0..100) giữa 1 thành viên Bản A và 1 thành viên Bản B:
    - Trùng sync_uuid -> 100 điểm ngay lập tức.
    - Nhập độc lập -> cộng trọng số từ tên (Levenshtein không dấu), giới tính, thứ tự sinh và năm sinh/ngày mất.
    """
    t_uuid = target_m.get('sync_uuid')
    s_uuid = source_m.get('sync_uuid')
    if t_uuid and s_uuid and str(t_uuid) == str(s_uuid):
        return 100, 'sync_uuid'

    sim = name_similarity(target_m.get('full_name', ''), source_m.get('full_name', ''))
    score = sim * 65.0

    # Giới tính (tối đa +15; khác giới tính trừ mạnh để tránh ghép nhầm anh/chị em)
    t_gender = target_m.get('gender')
    s_gender = source_m.get('gender')
    if t_gender and s_gender:
        if t_gender == s_gender:
            score += 15.0
        else:
            score -= 25.0

    # Thứ tự sinh (tối đa +10)
    t_order = target_m.get('birth_order')
    s_order = source_m.get('birth_order')
    if t_order is not None and s_order is not None:
        if int(t_order) == int(s_order):
            score += 10.0
        else:
            score -= 5.0
    else:
        # Không có dữ liệu birth_order để so -> không phạt, cộng điểm trung hòa nhẹ nếu tên rất giống
        if sim >= 0.85:
            score += 5.0

    # Năm sinh / Ngày mất Âm lịch (tối đa +10)
    t_birth_year = _extract_year(target_m.get('birth_date_solar'))
    s_birth_year = _extract_year(source_m.get('birth_date_solar'))
    date_bonus_applied = False

    if t_birth_year and s_birth_year:
        date_bonus_applied = True
        if t_birth_year == s_birth_year:
            score += 10.0
        elif abs(t_birth_year - s_birth_year) <= 1:
            score += 5.0
        else:
            score -= 10.0
    elif (
        target_m.get('death_date_lunar_day')
        and source_m.get('death_date_lunar_day')
        and target_m.get('death_date_lunar_month')
        and source_m.get('death_date_lunar_month')
    ):
        date_bonus_applied = True
        if (
            target_m['death_date_lunar_day'] == source_m['death_date_lunar_day']
            and target_m['death_date_lunar_month'] == source_m['death_date_lunar_month']
        ):
            score += 10.0

    if not date_bonus_applied and sim >= 0.90:
        score += 10.0

    final_score = max(0, min(100, int(round(score))))
    return final_score, 'heuristic'


def compute_field_diffs(target_m: dict, source_m: dict) -> list[dict]:
    """Liệt kê chính xác các trường bị khác nhau giữa 2 bản ghi đã khớp."""
    diffs = []
    for field in COMPARABLE_FIELDS:
        t_val = _normalize_empty(target_m.get(field))
        s_val = _normalize_empty(source_m.get(field))
        if t_val != s_val:
            diffs.append({
                'field': field,
                'label': FIELD_LABELS.get(field, field),
                'target_value': t_val,
                'source_value': s_val,
            })
    return diffs


def _build_graph_indices(payload: dict):
    members_map = {m['source_key']: m for m in payload.get('members', [])}
    children_map = {}
    spouses_map = {}

    for m in payload.get('members', []):
        key = m['source_key']
        if m.get('father_key') and m['father_key'] in members_map:
            children_map.setdefault(m['father_key'], set()).add(key)
        if m.get('mother_key') and m['mother_key'] in members_map:
            children_map.setdefault(m['mother_key'], set()).add(key)

    for mar in payload.get('marriages', []):
        h = mar['husband_key']
        w = mar['wife_key']
        if h in members_map and w in members_map:
            spouses_map.setdefault(h, set()).add(w)
            spouses_map.setdefault(w, set()).add(h)

    return members_map, children_map, spouses_map


def _match_candidate_pools(
    target_keys: list[str],
    source_keys: list[str],
    target_map: dict,
    source_map: dict,
    matched_target: set,
    matched_source: set,
) -> list[tuple[str, str, int, str]]:
    """
    Ghép cặp tham lam theo điểm tương đồng cao nhất từ trên xuống trong cùng 1 nhóm
    (VD: các con cùng cha/mẹ, hoặc vợ/chồng cùng một người).
    """
    avail_t = [tk for tk in target_keys if tk not in matched_target]
    avail_s = [sk for sk in source_keys if sk not in matched_source]
    if not avail_t or not avail_s:
        return []

    scored_pairs = []
    for tk in avail_t:
        for sk in avail_s:
            score, reason = compute_match_score(target_map[tk], source_map[sk])
            if score >= 50:
                scored_pairs.append((score, tk, sk, reason))

    scored_pairs.sort(key=lambda item: item[0], reverse=True)

    chosen = []
    local_used_t = set()
    local_used_s = set()
    for score, tk, sk, reason in scored_pairs:
        if tk in local_used_t or sk in local_used_s:
            continue
        local_used_t.add(tk)
        local_used_s.add(sk)
        chosen.append((tk, sk, score, reason))

    return chosen


def compute_tree_diff(target_payload: dict, source_payload: dict) -> dict:
    """
    Thuật toán Tree Alignment duyệt BFS song song từ Điểm Neo đi xuống từng đời.
    Phân loại kết quả thành 4 nhóm chính + nhóm nghi ngờ trùng:
      - added: Chỉ có ở Bản B (thêm mới)
      - conflicts: Khớp chắc chắn (>=85% hoặc sync_uuid) nhưng khác chi tiết trường
      - ambiguous: Nghi ngờ trùng (50% - 84%) để Admin tự xác nhận
      - only_in_target: Chỉ có ở Bản gốc A
      - matched: Giống hệt nhau (ẩn mặc định trên UI)
    """
    t_map, t_children, t_spouses = _build_graph_indices(target_payload)
    s_map, s_children, s_spouses = _build_graph_indices(source_payload)

    t_anchor = target_payload['anchor_source_key']
    s_anchor = source_payload['anchor_source_key']

    matched_target = set()
    matched_source = set()
    confirmed_pairs = []  # (t_key, s_key, score, reason)
    ambiguous_pairs = []  # (t_key, s_key, score, reason)

    # Bước 1: Ghép trước mọi bản ghi trùng sync_uuid tuyệt đối
    target_by_uuid = {
        m['sync_uuid']: k for k, m in t_map.items() if m.get('sync_uuid')
    }
    for s_key, s_m in s_map.items():
        s_uuid = s_m.get('sync_uuid')
        if s_uuid and s_uuid in target_by_uuid:
            t_key = target_by_uuid[s_uuid]
            if t_key not in matched_target and s_key not in matched_source:
                matched_target.add(t_key)
                matched_source.add(s_key)
                confirmed_pairs.append((t_key, s_key, 100, 'sync_uuid'))

    # Bước 2: Ghép Điểm Neo (Anchor) bắt buộc làm gốc BFS
    if t_anchor not in matched_target and s_anchor not in matched_source:
        matched_target.add(t_anchor)
        matched_source.add(s_anchor)
        confirmed_pairs.append((t_anchor, s_anchor, 100, 'anchor'))

    # Bước 3: Duyệt BFS từ các cặp đã khớp đi xuống vợ/chồng và con cái
    bfs_queue = deque([(tk, sk) for tk, sk, _, _ in confirmed_pairs])
    visited_queue_pairs = set(bfs_queue)

    while bfs_queue:
        curr_t, curr_s = bfs_queue.popleft()

        # 3a. So khớp vợ/chồng của cặp đang xét
        spouse_matches = _match_candidate_pools(
            list(t_spouses.get(curr_t, [])),
            list(s_spouses.get(curr_s, [])),
            t_map,
            s_map,
            matched_target,
            matched_source,
        )
        for tk, sk, score, reason in spouse_matches:
            matched_target.add(tk)
            matched_source.add(sk)
            if score >= 85:
                confirmed_pairs.append((tk, sk, score, reason))
                if (tk, sk) not in visited_queue_pairs:
                    visited_queue_pairs.add((tk, sk))
                    bfs_queue.append((tk, sk))
            else:
                ambiguous_pairs.append((tk, sk, score, reason))

        # 3b. So khớp các con trực tiếp của cặp đang xét
        child_matches = _match_candidate_pools(
            list(t_children.get(curr_t, [])),
            list(s_children.get(curr_s, [])),
            t_map,
            s_map,
            matched_target,
            matched_source,
        )
        for tk, sk, score, reason in child_matches:
            matched_target.add(tk)
            matched_source.add(sk)
            if score >= 85:
                confirmed_pairs.append((tk, sk, score, reason))
                if (tk, sk) not in visited_queue_pairs:
                    visited_queue_pairs.add((tk, sk))
                    bfs_queue.append((tk, sk))
            else:
                ambiguous_pairs.append((tk, sk, score, reason))

    # Bước 4: Quét dự phòng cùng thế hệ tương đối (phòng trường hợp nhánh B bỏ sót 1 đời cha/mẹ trung gian)
    t_anchor_gen = t_map[t_anchor]['generation']
    s_anchor_gen = s_map[s_anchor]['generation']

    remaining_t_by_rel_gen = {}
    for tk, tm in t_map.items():
        if tk not in matched_target:
            rel = tm['generation'] - t_anchor_gen
            remaining_t_by_rel_gen.setdefault(rel, []).append(tk)

    remaining_s_by_rel_gen = {}
    for sk, sm in s_map.items():
        if sk not in matched_source:
            rel = sm['generation'] - s_anchor_gen
            remaining_s_by_rel_gen.setdefault(rel, []).append(sk)

    for rel_gen, s_keys in remaining_s_by_rel_gen.items():
        t_keys = remaining_t_by_rel_gen.get(rel_gen, [])
        fallback_matches = _match_candidate_pools(
            t_keys, s_keys, t_map, s_map, matched_target, matched_source
        )
        for tk, sk, score, reason in fallback_matches:
            matched_target.add(tk)
            matched_source.add(sk)
            if score >= 85:
                confirmed_pairs.append((tk, sk, score, f'{reason}_same_gen'))
            else:
                ambiguous_pairs.append((tk, sk, score, f'{reason}_same_gen'))

    # Bước 5: Phân loại thành các nhóm hiển thị cho MergeReviewPage (Task 6.5)
    conflicts = []
    matched = []
    source_to_target_map = {}

    for tk, sk, score, reason in confirmed_pairs:
        t_m = t_map[tk]
        s_m = s_map[sk]
        source_to_target_map[sk] = t_m['db_id']
        field_diffs = compute_field_diffs(t_m, s_m)
        pair_entry = {
            'target_member_id': t_m['db_id'],
            'target_key': tk,
            'source_key': sk,
            'match_score': score,
            'match_reason': reason,
            'target_member': t_m,
            'source_member': s_m,
            'field_diffs': field_diffs,
        }
        if field_diffs:
            conflicts.append(pair_entry)
        else:
            matched.append(pair_entry)

    ambiguous = []
    for tk, sk, score, reason in ambiguous_pairs:
        t_m = t_map[tk]
        s_m = s_map[sk]
        ambiguous.append({
            'target_member_id': t_m['db_id'],
            'target_key': tk,
            'source_key': sk,
            'match_score': score,
            'match_reason': reason,
            'target_member': t_m,
            'source_member': s_m,
            'field_diffs': compute_field_diffs(t_m, s_m),
        })

    added = []
    for sk, s_m in s_map.items():
        if sk not in matched_source:
            rel_gen = s_m['generation'] - s_anchor_gen
            added.append({
                'source_key': sk,
                'computed_target_generation': max(1, t_anchor_gen + rel_gen),
                'member': s_m,
                'father_name': s_map[s_m['father_key']]['full_name'] if s_m.get('father_key') in s_map else None,
                'mother_name': s_map[s_m['mother_key']]['full_name'] if s_m.get('mother_key') in s_map else None,
            })
    added.sort(key=lambda item: (item['computed_target_generation'], item['member'].get('birth_order') or 99))

    only_in_target = [
        {
            'target_member_id': t_m['db_id'],
            'target_key': tk,
            'member': t_m,
        }
        for tk, t_m in t_map.items()
        if tk not in matched_target
    ]

    # Phát hiện hôn nhân mới từ Bản B chưa có ở Bản A
    existing_marriage_pairs = {
        (int(mar['husband_key']), int(mar['wife_key']))
        for mar in target_payload.get('marriages', [])
    }
    new_marriages = []
    for mar in source_payload.get('marriages', []):
        h_target = source_to_target_map.get(mar['husband_key'])
        w_target = source_to_target_map.get(mar['wife_key'])
        if h_target and w_target and (h_target, w_target) in existing_marriage_pairs:
            continue
        new_marriages.append({
            **mar,
            'husband_name': s_map[mar['husband_key']]['full_name'],
            'wife_name': s_map[mar['wife_key']]['full_name'],
        })

    return {
        'summary': {
            'added_count': len(added),
            'conflicts_count': len(conflicts),
            'ambiguous_count': len(ambiguous),
            'only_in_target_count': len(only_in_target),
            'matched_count': len(matched),
            'new_marriages_count': len(new_marriages),
        },
        'anchor': {
            'target_member_id': t_map[t_anchor]['db_id'],
            'target_name': t_map[t_anchor]['full_name'],
            'target_generation': t_anchor_gen,
            'source_key': s_anchor,
            'source_name': s_map[s_anchor]['full_name'],
            'source_generation': s_anchor_gen,
        },
        'added': added,
        'conflicts': conflicts,
        'ambiguous': ambiguous,
        'only_in_target': only_in_target,
        'matched': matched,
        'new_marriages': new_marriages,
    }


def apply_merge_resolutions(merge_request: MergeRequest, resolutions: dict, reviewer) -> dict:
    """
    Thực thi hợp nhất Bản B vào Bản gốc A theo lựa chọn của Admin.
    Toàn bộ thao tác Insert/Update/Delete được bọc trong transaction.atomic()
    và lưu backup_snapshot trước khi ghi để đảm bảo an toàn dữ liệu tuyệt đối.

    Cấu trúc resolutions (tất cả đều có mặc định an toàn nếu không truyền):
    {
      "accept_added_keys": ["src-3", ...],         # Mặc định: chấp nhận toàn bộ trong diff.added
      "conflict_resolutions": [
        {
          "target_member_id": 2,
          "source_key": "src-2",
          "field_choices": {"biography": "SOURCE", "burial_info": "TARGET"},
          "custom_values": {"alias_name": "Cụ Hai (nhập tay)"}
        }
      ],
      "ambiguous_resolutions": [
        {
          "target_member_id": 5,
          "source_key": "src-5",
          "action": "MERGE" | "KEEP_SEPARATE" | "SKIP",
          "field_choices": {...},
          "custom_values": {...}
        }
      ],
      "delete_target_ids": []                      # Mặc định rỗng (giữ nguyên toàn bộ Bản A)
    }
    """
    if merge_request.status != MergeRequest.StatusChoices.PENDING:
        raise ValueError("Yêu cầu ghép nối này đã được xử lý trước đó.")

    target_clan = merge_request.target_clan
    anchor_member = merge_request.anchor_member
    if not anchor_member or anchor_member.clan_id != target_clan.id:
        raise ValueError("Không tìm thấy Điểm Neo hợp lệ trong dòng họ gốc.")

    diff_payload = merge_request.diff_payload or {}
    source_payload = merge_request.source_payload or {}
    source_members_map = {m['source_key']: m for m in source_payload.get('members', [])}

    t_anchor_gen = anchor_member.generation
    s_anchor_gen = int(source_payload.get('anchor_generation') or 1)

    with transaction.atomic():
        # 1. Lưu bản chụp nhánh gốc trước khi thay đổi bất kỳ dòng nào
        backup_snapshot = export_subtree_payload(target_clan, anchor_member)

        # Map ánh xạ source_key (Bản B) -> Member.id thật trong MySQL (Bản A)
        source_key_to_target_id: dict[str, int] = {}
        for item in diff_payload.get('matched', []):
            source_key_to_target_id[item['source_key']] = int(item['target_member_id'])
        for item in diff_payload.get('conflicts', []):
            source_key_to_target_id[item['source_key']] = int(item['target_member_id'])

        # 2. Xử lý nhóm Xung đột (Conflicts)
        conflict_choice_map = {
            str(entry.get('source_key')): entry
            for entry in (resolutions.get('conflict_resolutions') or [])
        }
        updated_members_count = 0

        def _apply_member_updates(target_id: int, source_key: str, choice_entry: dict):
            nonlocal updated_members_count
            member_obj = Member.objects.filter(id=target_id, clan=target_clan).first()
            source_m = source_members_map.get(source_key)
            if not member_obj or not source_m:
                return

            field_choices = choice_entry.get('field_choices') or {}
            custom_values = choice_entry.get('custom_values') or {}
            changed = False

            for field in COMPARABLE_FIELDS:
                if field in custom_values:
                    new_val = _parse_field_value(field, custom_values[field])
                    setattr(member_obj, field, new_val)
                    changed = True
                elif str(field_choices.get(field, 'TARGET')).upper() == 'SOURCE':
                    new_val = _parse_field_value(field, source_m.get(field))
                    setattr(member_obj, field, new_val)
                    changed = True

            if changed:
                member_obj.save()
                updated_members_count += 1

        for conflict_item in diff_payload.get('conflicts', []):
            sk = conflict_item['source_key']
            tid = int(conflict_item['target_member_id'])
            entry = conflict_choice_map.get(sk)
            if entry:
                _apply_member_updates(tid, sk, entry)

        # 3. Xử lý nhóm Nghi ngờ trùng (Ambiguous 50% - 84%)
        ambiguous_choice_map = {
            str(entry.get('source_key')): entry
            for entry in (resolutions.get('ambiguous_resolutions') or [])
        }
        keys_to_insert: list[str] = []

        for amb_item in diff_payload.get('ambiguous', []):
            sk = amb_item['source_key']
            tid = int(amb_item['target_member_id'])
            entry = ambiguous_choice_map.get(sk) or {'action': 'SKIP'}
            action = str(entry.get('action') or 'SKIP').upper()

            if action == 'MERGE':
                source_key_to_target_id[sk] = tid
                _apply_member_updates(tid, sk, entry)
            elif action == 'KEEP_SEPARATE':
                keys_to_insert.append(sk)

        # 4. Xác định danh sách thành viên Thêm mới (Added) được Admin tích chọn
        all_added_keys = [item['source_key'] for item in diff_payload.get('added', [])]
        if 'accept_added_keys' in resolutions and resolutions['accept_added_keys'] is not None:
            accepted_set = {str(k) for k in resolutions['accept_added_keys']}
            selected_added = [k for k in all_added_keys if k in accepted_set]
        else:
            selected_added = all_added_keys

        keys_to_insert.extend(selected_added)

        # Sắp xếp tăng dần theo generation để luôn tạo Cha/Mẹ đời trên trước Con đời dưới
        unique_insert_keys = list(dict.fromkeys(keys_to_insert))
        unique_insert_keys.sort(
            key=lambda sk: (
                int(source_members_map[sk].get('generation') or 1),
                int(source_members_map[sk].get('birth_order') or 99),
            )
            if sk in source_members_map
            else (999, 999)
        )

        created_members_count = 0
        default_branch = anchor_member.branch

        for sk in unique_insert_keys:
            source_m = source_members_map.get(sk)
            if not source_m:
                continue

            father_id = source_key_to_target_id.get(source_m.get('father_key'))
            mother_id = source_key_to_target_id.get(source_m.get('mother_key'))

            rel_gen = int(source_m.get('generation') or s_anchor_gen) - s_anchor_gen
            computed_gen = max(1, t_anchor_gen + rel_gen)

            new_member = Member.objects.create(
                clan=target_clan,
                branch=default_branch,
                full_name=source_m['full_name'],
                alias_name=_parse_field_value('alias_name', source_m.get('alias_name')),
                gender=source_m.get('gender') or Member.GenderChoices.MALE,
                generation=computed_gen,
                father_id=father_id,
                mother_id=mother_id,
                is_adopted=_parse_field_value('is_adopted', source_m.get('is_adopted')),
                birth_order=_parse_field_value('birth_order', source_m.get('birth_order')),
                birth_date_solar=_parse_field_value('birth_date_solar', source_m.get('birth_date_solar')),
                is_alive=_parse_field_value('is_alive', source_m.get('is_alive')),
                death_date_lunar_day=_parse_field_value(
                    'death_date_lunar_day', source_m.get('death_date_lunar_day')
                ),
                death_date_lunar_month=_parse_field_value(
                    'death_date_lunar_month', source_m.get('death_date_lunar_month')
                ),
                death_date_solar=_parse_field_value('death_date_solar', source_m.get('death_date_solar')),
                avatar_url=_parse_field_value('avatar_url', source_m.get('avatar_url')),
                burial_info=_parse_field_value('burial_info', source_m.get('burial_info')),
                biography=_parse_field_value('biography', source_m.get('biography')),
            )
            source_key_to_target_id[sk] = new_member.id
            created_members_count += 1

        # 5. Đồng bộ quan hệ hôn nhân (Marriages) cho các cặp đều đã có mặt trên Bản chính
        created_marriages_count = 0
        for mar in source_payload.get('marriages', []):
            h_id = source_key_to_target_id.get(mar['husband_key'])
            w_id = source_key_to_target_id.get(mar['wife_key'])
            if not h_id or not w_id or h_id == w_id:
                continue

            _, created = Marriage.objects.get_or_create(
                husband_id=h_id,
                wife_id=w_id,
                defaults={
                    'clan': target_clan,
                    'marriage_order': int(mar.get('marriage_order') or 1),
                    'marriage_date': _parse_field_value('birth_date_solar', mar.get('marriage_date')),
                    'status': mar.get('status') or Marriage.StatusChoices.MARRIED,
                },
            )
            if created:
                created_marriages_count += 1

        # 6. Xử lý xóa thành viên dư thừa ở Bản A (chỉ khi Admin chủ động tick xóa, bảo vệ Điểm Neo)
        deleted_members_count = 0
        only_target_ids = {
            int(item['target_member_id']) for item in diff_payload.get('only_in_target', [])
        }
        requested_deletes = [
            int(mid)
            for mid in (resolutions.get('delete_target_ids') or [])
            if int(mid) in only_target_ids and int(mid) != anchor_member.id
        ]
        if requested_deletes:
            deleted_members_count, _ = Member.objects.filter(
                clan=target_clan, id__in=requested_deletes
            ).delete()

        # 7. Lưu dấu vết hợp nhất vào MergeRequest
        merge_request.backup_snapshot = backup_snapshot
        merge_request.resolution_payload = resolutions
        merge_request.status = MergeRequest.StatusChoices.MERGED
        merge_request.reviewed_by = reviewer
        merge_request.reviewed_at = timezone.now()
        merge_request.save(
            update_fields=[
                'backup_snapshot',
                'resolution_payload',
                'status',
                'reviewed_by',
                'reviewed_at',
                'updated_at',
            ]
        )

    return {
        'created_members': created_members_count,
        'updated_members': updated_members_count,
        'created_marriages': created_marriages_count,
        'deleted_members': deleted_members_count,
    }