from datetime import date
from django.db import connection
from django.shortcuts import get_object_or_404
from lunarcalendar import Converter, Lunar, DateNotExist
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .models import (
    Clan,
    Branch,
    Member,
    Marriage,
    Event,
    User,
    generate_invite_code,
)
from .permissions import (
    IsAdminOrEditorForEdit,
    IsClanAdminOrEditor,
    IsClanAdminOnly,
)
from .serializers import (
    ClanSerializer,
    UserMeSerializer,
    RegisterSerializer,
    JoinClanSerializer,
    ClanMemberSerializer,
    BranchSerializer,
    MemberSerializer,
    MarriageSerializer,
    EventSerializer,
)
from .utils import analyze_relationship


def get_active_clan(request):
    """
    Xác định dòng họ đang được truy vấn để cô lập dữ liệu (Multi-Tenant):
    - Nếu có query ?demo=true: trả về dòng họ Demo (is_demo=True).
    - Nếu người dùng đã đăng nhập và được duyệt (APPROVED): trả về dòng họ của họ.
    - Nếu là Guest (chưa đăng nhập): chỉ cho xem dòng họ Demo.
    - Nếu đã đăng nhập nhưng chưa có dòng họ hoặc đang PENDING/REJECTED: trả về None.
    """
    if request.query_params.get('demo', '').lower() in ['true', '1']:
        return Clan.objects.filter(is_demo=True).first()

    user = request.user
    if user and user.is_authenticated:
        if user.clan_id and user.membership_status == User.MembershipStatusChoices.APPROVED:
            return user.clan
        return None

    return Clan.objects.filter(is_demo=True).first()


# ==============================================================================
# 1. NHÓM API XÁC THỰC & TÀI KHOẢN
# ==============================================================================

class RegisterView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        # Tự cấp luôn JWT Token để Frontend chuyển thẳng sang bước Onboarding
        refresh = RefreshToken.for_user(user)
        return Response(
            {
                'user': UserMeSerializer(user).data,
                'access': str(refresh.access_token),
                'refresh': str(refresh),
            },
            status=status.HTTP_201_CREATED,
        )


class UserMeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = UserMeSerializer(request.user)
        return Response(serializer.data)


# ==============================================================================
# 2. NHÓM API ĐA DÒNG HỌ & 3 LỚP BẢO VỆ (TASK 5.2)
# ==============================================================================

class ClanCreateView(APIView):
    """Tạo dòng họ mới — người dựng phả tự động trở thành ADMIN đã duyệt."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        if user.clan_id and user.membership_status == User.MembershipStatusChoices.APPROVED:
            return Response(
                {'error': 'Tài khoản của bạn đã thuộc một dòng họ.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = ClanSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        clan = serializer.save(created_by=user, is_demo=False)

        user.clan = clan
        user.role = User.RoleChoices.ADMIN
        user.membership_status = User.MembershipStatusChoices.APPROVED
        user.join_note = None
        user.managed_branch = None
        user.save()

        return Response(
            {
                'clan': ClanSerializer(clan).data,
                'user': UserMeSerializer(user).data,
            },
            status=status.HTTP_201_CREATED,
        )


class ClanCurrentView(APIView):
    """Xem thông tin dòng họ hiện tại & cập nhật cài đặt (tên, mô tả, bật/tắt duyệt)."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        if not user.clan_id or user.membership_status != User.MembershipStatusChoices.APPROVED:
            return Response(
                {'error': 'Bạn chưa thuộc dòng họ nào hoặc đang chờ duyệt.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        return Response(ClanSerializer(user.clan).data)

    def patch(self, request):
        user = request.user
        if (
            not user.clan_id
            or user.membership_status != User.MembershipStatusChoices.APPROVED
            or user.role != User.RoleChoices.ADMIN
        ):
            return Response(
                {'error': 'Chỉ Hội đồng Gia tộc (ADMIN) mới được thay đổi cài đặt dòng họ.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = ClanSerializer(user.clan, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class ClanJoinView(APIView):
    """Xin tham gia dòng họ bằng mã mời + lời nhắn xác minh huyết thống (Lớp bảo vệ 2)."""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        if user.clan_id and user.membership_status == User.MembershipStatusChoices.APPROVED:
            return Response(
                {'error': 'Tài khoản của bạn đã thuộc một dòng họ.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = JoinClanSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        raw_code = serializer.validated_data['invite_code'].strip()
        join_note = serializer.validated_data.get('join_note', '').strip()

        clan = Clan.objects.filter(invite_code__iexact=raw_code).first()
        if not clan:
            return Response(
                {'error': 'Mã gia phả không tồn tại hoặc đã bị thay đổi. Vui lòng hỏi lại Trưởng tộc.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        user.clan = clan
        user.role = User.RoleChoices.MEMBER
        user.managed_branch = None
        user.join_note = join_note

        if clan.require_approval:
            user.membership_status = User.MembershipStatusChoices.PENDING
            message = f"Đã gửi yêu cầu tham gia {clan.name}. Vui lòng chờ Quản trị viên duyệt."
        else:
            user.membership_status = User.MembershipStatusChoices.APPROVED
            message = f"Chào mừng bạn đã tham gia {clan.name}!"

        user.save()
        return Response(
            {
                'message': message,
                'membership_status': user.membership_status,
                'user': UserMeSerializer(user).data,
            },
            status=status.HTTP_200_OK,
        )


class ClanResetInviteCodeView(APIView):
    """Lớp bảo vệ 1: Đổi mã mời mới ngay lập tức (mã cũ lập tức vô hiệu)."""
    permission_classes = [IsClanAdminOrEditor]

    def post(self, request):
        clan = request.user.clan
        new_code = generate_invite_code()
        while Clan.objects.filter(invite_code=new_code).exists():
            new_code = generate_invite_code()

        clan.invite_code = new_code
        clan.save(update_fields=['invite_code'])
        return Response(
            {
                'message': 'Đã tạo mã mời gia phả mới thành công. Mã cũ không còn hiệu lực.',
                'invite_code': clan.invite_code,
            }
        )


class ClanMembersListView(APIView):
    """Danh sách tài khoản thành viên và yêu cầu chờ duyệt trong dòng họ."""
    permission_classes = [IsClanAdminOrEditor]

    def get(self, request):
        queryset = (
            User.objects.select_related('managed_branch')
            .filter(clan=request.user.clan)
            .order_by('-date_joined')
        )
        status_filter = request.query_params.get('status')
        if status_filter:
            queryset = queryset.filter(membership_status=status_filter.upper())

        serializer = ClanMemberSerializer(queryset, many=True)
        return Response(serializer.data)


class ClanMemberApproveView(APIView):
    """Lớp bảo vệ 2: Duyệt yêu cầu tham gia dòng họ (PENDING -> APPROVED)."""
    permission_classes = [IsClanAdminOrEditor]

    def post(self, request, user_id):
        target_user = get_object_or_404(User, id=user_id, clan=request.user.clan)
        target_user.membership_status = User.MembershipStatusChoices.APPROVED
        target_user.save(update_fields=['membership_status'])
        return Response(
            {
                'message': f"Đã duyệt tài khoản {target_user.username} vào dòng họ.",
                'member': ClanMemberSerializer(target_user).data,
            }
        )


class ClanMemberRejectView(APIView):
    """Lớp bảo vệ 2: Từ chối yêu cầu tham gia dòng họ (PENDING -> REJECTED)."""
    permission_classes = [IsClanAdminOrEditor]

    def post(self, request, user_id):
        target_user = get_object_or_404(User, id=user_id, clan=request.user.clan)
        if target_user.id == request.user.id:
            return Response({'error': 'Không thể tự từ chối chính mình.'}, status=status.HTTP_400_BAD_REQUEST)

        target_user.membership_status = User.MembershipStatusChoices.REJECTED
        target_user.save(update_fields=['membership_status'])
        return Response(
            {
                'message': f"Đã từ chối yêu cầu của tài khoản {target_user.username}.",
                'member': ClanMemberSerializer(target_user).data,
            }
        )


class ClanMemberRevokeView(APIView):
    """Lớp bảo vệ 3: Gỡ quyền truy cập (Kick/Revoke) ngay lập tức."""
    permission_classes = [IsClanAdminOnly]

    def post(self, request, user_id):
        target_user = get_object_or_404(User, id=user_id, clan=request.user.clan)
        if target_user.id == request.user.id:
            return Response(
                {'error': 'Không thể tự gỡ quyền của chính mình.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        target_user.clan = None
        target_user.role = User.RoleChoices.MEMBER
        target_user.managed_branch = None
        target_user.membership_status = User.MembershipStatusChoices.APPROVED
        target_user.join_note = None
        target_user.save()

        return Response({'message': f"Đã gỡ tài khoản {target_user.username} khỏi dòng họ."})


class ClanMemberRoleView(APIView):
    """Ủy quyền đồng quản trị (ADMIN / EDITOR phụ trách Chi / MEMBER)."""
    permission_classes = [IsClanAdminOnly]

    def patch(self, request, user_id):
        target_user = get_object_or_404(
            User,
            id=user_id,
            clan=request.user.clan,
            membership_status=User.MembershipStatusChoices.APPROVED,
        )

        new_role = request.data.get('role')
        managed_branch_id = request.data.get('managed_branch', None)

        valid_roles = [choice[0] for choice in User.RoleChoices.choices]
        if new_role not in valid_roles:
            return Response(
                {'error': f"Vai trò không hợp lệ. Chỉ chấp nhận: {', '.join(valid_roles)}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if target_user.id == request.user.id and new_role != User.RoleChoices.ADMIN:
            other_admins = User.objects.filter(
                clan=request.user.clan,
                role=User.RoleChoices.ADMIN,
                membership_status=User.MembershipStatusChoices.APPROVED,
            ).exclude(id=request.user.id)
            if not other_admins.exists():
                return Response(
                    {'error': 'Cần ủy quyền cho ít nhất 1 ADMIN khác trước khi hạ quyền chính mình.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        target_user.role = new_role
        if new_role == User.RoleChoices.EDITOR and managed_branch_id:
            branch = get_object_or_404(Branch, id=managed_branch_id, clan=request.user.clan)
            target_user.managed_branch = branch
        else:
            target_user.managed_branch = None

        target_user.save(update_fields=['role', 'managed_branch'])
        return Response(
            {
                'message': f"Đã cập nhật vai trò của {target_user.username} thành {new_role}.",
                'member': ClanMemberSerializer(target_user).data,
            }
        )


# ==============================================================================
# 3. NHÓM API CRUD GIA PHẢ (ĐÃ CÔ LẬP THEO CLAN)
# ==============================================================================

class BranchViewSet(viewsets.ModelViewSet):
    serializer_class = BranchSerializer
    permission_classes = [IsAdminOrEditorForEdit]

    def get_queryset(self):
        active_clan = get_active_clan(self.request)
        if not active_clan:
            return Branch.objects.none()
        return Branch.objects.select_related('founder').filter(clan=active_clan).order_by('id')

    def perform_create(self, serializer):
        serializer.save(clan=self.request.user.clan)


class MemberViewSet(viewsets.ModelViewSet):
    serializer_class = MemberSerializer
    permission_classes = [IsAdminOrEditorForEdit]

    def get_queryset(self):
        active_clan = get_active_clan(self.request)
        if not active_clan:
            return Member.objects.none()

        queryset = (
            Member.objects.select_related('branch', 'father', 'mother')
            .filter(clan=active_clan)
            .order_by('generation', 'birth_order', 'id')
        )
        branch_id = self.request.query_params.get('branch')
        generation = self.request.query_params.get('generation')
        is_alive = self.request.query_params.get('is_alive')

        if branch_id:
            queryset = queryset.filter(branch_id=branch_id)
        if generation:
            queryset = queryset.filter(generation=generation)
        if is_alive is not None:
            if is_alive.lower() in ['true', '1']:
                queryset = queryset.filter(is_alive=True)
            elif is_alive.lower() in ['false', '0']:
                queryset = queryset.filter(is_alive=False)

        return queryset

    def perform_create(self, serializer):
        serializer.save(clan=self.request.user.clan)


class MarriageViewSet(viewsets.ModelViewSet):
    serializer_class = MarriageSerializer
    permission_classes = [IsAdminOrEditorForEdit]

    def get_queryset(self):
        active_clan = get_active_clan(self.request)
        if not active_clan:
            return Marriage.objects.none()
        return (
            Marriage.objects.select_related('husband', 'wife')
            .filter(clan=active_clan)
            .order_by('husband_id', 'marriage_order')
        )

    def perform_create(self, serializer):
        serializer.save(clan=self.request.user.clan)


class EventViewSet(viewsets.ModelViewSet):
    serializer_class = EventSerializer
    permission_classes = [IsAdminOrEditorForEdit]

    def get_queryset(self):
        active_clan = get_active_clan(self.request)
        if not active_clan:
            return Event.objects.none()
        return (
            Event.objects.select_related('related_member')
            .filter(clan=active_clan)
            .order_by('id')
        )

    def perform_create(self, serializer):
        serializer.save(clan=self.request.user.clan)

    @action(detail=False, methods=['get'], url_path='upcoming-anniversaries', permission_classes=[AllowAny])
    def upcoming_anniversaries(self, request):
        active_clan = get_active_clan(request)
        if not active_clan:
            return Response([])

        today = date.today()
        current_year = today.year
        deceased_members = Member.objects.filter(
            clan=active_clan,
            is_alive=False,
            death_date_lunar_day__isnull=False,
            death_date_lunar_month__isnull=False,
        )

        anniversaries = []
        for member in deceased_members:
            try:
                lunar_this_year = Lunar(current_year, member.death_date_lunar_month, member.death_date_lunar_day)
                solar_date = Converter.Lunar2Solar(lunar_this_year)
                solar_py_date = date(solar_date.year, solar_date.month, solar_date.day)

                if solar_py_date < today:
                    lunar_next_year = Lunar(current_year + 1, member.death_date_lunar_month, member.death_date_lunar_day)
                    solar_date = Converter.Lunar2Solar(lunar_next_year)
                    solar_py_date = date(solar_date.year, solar_date.month, solar_date.day)

                days_left = (solar_py_date - today).days
                anniversaries.append({
                    'member_id': member.id,
                    'full_name': member.full_name,
                    'alias_name': member.alias_name,
                    'generation': member.generation,
                    'lunar_date': f"{member.death_date_lunar_day:02d}/{member.death_date_lunar_month:02d} (Âm lịch)",
                    'solar_anniversary_date': solar_py_date.isoformat(),
                    'days_left': days_left,
                })
            except DateNotExist:
                continue

        anniversaries.sort(key=lambda item: item['days_left'])
        return Response(anniversaries[:10])


# ==============================================================================
# 4. API VẼ CÂY GIA PHẢ (WITH RECURSIVE) & TRA CỨU XƯNG HÔ (LCA)
# ==============================================================================

class TreeView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        active_clan = get_active_clan(request)
        if not active_clan:
            return Response({'nodes': [], 'edges': [], 'clan': None})

        is_authorized_member = bool(
            request.user
            and request.user.is_authenticated
            and request.user.membership_status == User.MembershipStatusChoices.APPROVED
            and request.user.clan_id == active_clan.id
        )

        # Truy vấn đệ quy WITH RECURSIVE cô lập theo clan_id trong 1 lần gọi MySQL 8.0
        sql = """
            WITH RECURSIVE FamilyTree AS (
                SELECT id, full_name, alias_name, gender, generation, branch_id,
                       father_id, mother_id, birth_order, is_alive,
                       birth_date_solar, death_date_lunar_day, death_date_lunar_month, avatar_url
                FROM members
                WHERE clan_id = %s AND father_id IS NULL AND mother_id IS NULL
                UNION DISTINCT
                SELECT m.id, m.full_name, m.alias_name, m.gender, m.generation, m.branch_id,
                       m.father_id, m.mother_id, m.birth_order, m.is_alive,
                       m.birth_date_solar, m.death_date_lunar_day, m.death_date_lunar_month, m.avatar_url
                FROM members m
                INNER JOIN FamilyTree ft ON m.father_id = ft.id OR m.mother_id = ft.id
                WHERE m.clan_id = %s
            )
            SELECT * FROM FamilyTree ORDER BY generation ASC, birth_order ASC, id ASC;
        """

        with connection.cursor() as cursor:
            cursor.execute(sql, [active_clan.id, active_clan.id])
            columns = [col[0] for col in cursor.description]
            rows = [dict(zip(columns, row)) for row in cursor.fetchall()]

        # Phòng trường hợp có thành viên mồ côi/vợ dâu chưa nối vào Thủy tổ (vẫn trong cùng clan)
        found_ids = {r['id'] for r in rows}
        extra_members = Member.objects.filter(clan=active_clan).exclude(id__in=found_ids).values(
            'id', 'full_name', 'alias_name', 'gender', 'generation', 'branch_id',
            'father_id', 'mother_id', 'birth_order', 'is_alive',
            'birth_date_solar', 'death_date_lunar_day', 'death_date_lunar_month', 'avatar_url',
        )
        rows.extend(list(extra_members))

        nodes = []
        edges = []
        member_ids = [r['id'] for r in rows]

        for m in rows:
            birth_date_str = m['birth_date_solar'].isoformat() if m['birth_date_solar'] else None
            if not is_authorized_member and m['is_alive']:
                birth_date_str = None

            nodes.append({
                'id': str(m['id']),
                'type': 'customMemberNode',
                'position': {'x': 0, 'y': 0},
                'data': {
                    'id': m['id'],
                    'full_name': m['full_name'],
                    'alias_name': m['alias_name'],
                    'gender': m['gender'],
                    'generation': m['generation'],
                    'branch_id': m['branch_id'],
                    'father_id': m['father_id'],
                    'mother_id': m['mother_id'],
                    'birth_order': m['birth_order'],
                    'is_alive': bool(m['is_alive']),
                    'birth_date_solar': birth_date_str,
                    'death_date_lunar_day': m['death_date_lunar_day'],
                    'death_date_lunar_month': m['death_date_lunar_month'],
                    'avatar_url': m['avatar_url'],
                },
            })

            if m['father_id']:
                edges.append({
                    'id': f"e-father-{m['father_id']}-{m['id']}",
                    'source': str(m['father_id']),
                    'target': str(m['id']),
                    'type': 'smoothstep',
                })
            elif m['mother_id']:
                edges.append({
                    'id': f"e-mother-{m['mother_id']}-{m['id']}",
                    'source': str(m['mother_id']),
                    'target': str(m['id']),
                    'type': 'smoothstep',
                })

        marriages = Marriage.objects.filter(
            clan=active_clan,
            husband_id__in=member_ids,
            wife_id__in=member_ids,
        ).order_by('husband_id', 'marriage_order')

        for mar in marriages:
            edges.append({
                'id': f"e-spouse-{mar.husband_id}-{mar.wife_id}",
                'source': str(mar.husband_id),
                'target': str(mar.wife_id),
                'type': 'spouseEdge',
                'data': {
                    'marriage_order': mar.marriage_order,
                    'status': mar.status,
                },
            })

        return Response({
            'clan': {
                'id': active_clan.id,
                'name': active_clan.name,
                'is_demo': active_clan.is_demo,
            },
            'nodes': nodes,
            'edges': edges,
        })


class RelationshipView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        active_clan = get_active_clan(request)
        if not active_clan:
            return Response(
                {'error': 'Không xác định được dòng họ hợp lệ.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        person_a_id = request.query_params.get('person_a')
        person_b_id = request.query_params.get('person_b')

        if not person_a_id or not person_b_id:
            return Response(
                {'error': 'Thiếu tham số person_a hoặc person_b'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            member_a = Member.objects.get(id=person_a_id, clan=active_clan)
            member_b = Member.objects.get(id=person_b_id, clan=active_clan)
        except Member.DoesNotExist:
            return Response(
                {'error': 'Không tìm thấy thành viên thuộc dòng họ hiện tại.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        analysis_a_to_b = analyze_relationship(member_a.id, member_b.id)
        analysis_b_to_a = analyze_relationship(member_b.id, member_a.id)

        return Response({
            'person_a_id': member_a.id,
            'person_b_id': member_b.id,
            'person_a': member_a.full_name,
            'person_b': member_b.full_name,
            'lca_logic': {
                'person_a_calls_b': analysis_a_to_b['term'],
                'person_b_calls_a': analysis_b_to_a['term'],
                'message': (
                    f"Theo vai vế, {member_a.full_name} gọi "
                    f"{member_b.full_name} là {analysis_a_to_b['term']}."
                ),
                'lca_id': analysis_a_to_b['lca_id'],
                'lca_name': analysis_a_to_b['lca_name'],
                'path_node_ids': analysis_a_to_b['path_node_ids'],
                'path_edge_pairs': analysis_a_to_b['path_edge_pairs'],
            },
        })