from rest_framework import serializers
from .models import Clan, User, Branch, Member, Marriage, Event,MergeToken,MergeRequest


class ClanSerializer(serializers.ModelSerializer):
    class Meta:
        model = Clan
        fields = [
            'id',
            'name',
            'description',
            'invite_code',
            'require_approval',
            'created_by',
            'is_demo',
            'created_at',
        ]
        read_only_fields = ['id', 'invite_code', 'created_by', 'is_demo', 'created_at']


class UserMeSerializer(serializers.ModelSerializer):
    clan_info = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id',
            'username',
            'email',
            'first_name',
            'last_name',
            'role',
            'clan',
            'clan_info',
            'membership_status',
            'join_note',
            'linked_member',
            'managed_branch',
        ]

    def get_clan_info(self, obj):
        if not obj.clan:
            return None
        is_approved = obj.membership_status == User.MembershipStatusChoices.APPROVED
        return {
            'id': obj.clan.id,
            'name': obj.clan.name,
            'description': obj.clan.description,
            'invite_code': obj.clan.invite_code if is_approved else None,
            'require_approval': obj.clan.require_approval,
            'is_demo': obj.clan.is_demo,
        }


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6)

    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'password', 'first_name', 'last_name']

    def create(self, validated_data):
        password = validated_data.pop('password')
        user = User.objects.create_user(
            password=password,
            role=User.RoleChoices.MEMBER,
            clan=None,
            membership_status=User.MembershipStatusChoices.APPROVED,
            **validated_data,
        )
        return user


class JoinClanSerializer(serializers.Serializer):
    invite_code = serializers.CharField(max_length=32)
    join_note = serializers.CharField(required=False, allow_blank=True, default='')


class ClanMemberSerializer(serializers.ModelSerializer):
    managed_branch_name = serializers.CharField(source='managed_branch.name', read_only=True)

    class Meta:
        model = User
        fields = [
            'id',
            'username',
            'email',
            'first_name',
            'last_name',
            'role',
            'membership_status',
            'join_note',
            'managed_branch',
            'managed_branch_name',
            'linked_member',
            'date_joined',
        ]


class BranchSerializer(serializers.ModelSerializer):
    class Meta:
        model = Branch
        fields = '__all__'
        read_only_fields = ['clan']


class MarriageSerializer(serializers.ModelSerializer):
    class Meta:
        model = Marriage
        fields = '__all__'
        read_only_fields = ['clan']


class EventSerializer(serializers.ModelSerializer):
    class Meta:
        model = Event
        fields = '__all__'
        read_only_fields = ['clan']


class MemberSerializer(serializers.ModelSerializer):
    class Meta:
        model = Member
        fields = '__all__'
        read_only_fields = ['clan']

    def validate_branch(self, value):
        request = self.context.get('request')
        if (
            request
            and request.user.is_authenticated
            and request.user.role == User.RoleChoices.EDITOR
        ):
            if not request.user.managed_branch_id:
                raise serializers.ValidationError("Tài khoản Trưởng chi chưa được phân công Chi quản lý.")
            if value and value.id != request.user.managed_branch_id:
                raise serializers.ValidationError("Trưởng chi chỉ được thêm/sửa thành viên thuộc Chi mình quản lý.")
        return value

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')

        is_authorized_member = bool(
            request
            and request.user.is_authenticated
            and request.user.membership_status == User.MembershipStatusChoices.APPROVED
            and request.user.clan_id == instance.clan_id
        )

        # Ẩn thông tin nhạy cảm của người còn sống nếu là Guest, chưa duyệt hoặc đang xem Demo
        if not is_authorized_member and instance.is_alive:
            data['birth_date_solar'] = None
            data['burial_info'] = None
            data['biography'] = "Thông tin tiểu sử bị ẩn đối với người còn sống để bảo mật."

        return data
    

# ==============================================================================
# SERIALIZERS GHÉP NỐI GIA PHẢ & SO SÁNH DIFF (TASK 6.4)
# ==============================================================================

class MergeTokenCreateSerializer(serializers.Serializer):
    anchor_member_id = serializers.IntegerField()
    expires_in_hours = serializers.IntegerField(min_value=1, max_value=168, default=48)
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, default='')


class MergeTokenSerializer(serializers.ModelSerializer):
    anchor_member_name = serializers.CharField(source='anchor_member.full_name', read_only=True)
    anchor_generation = serializers.IntegerField(source='anchor_member.generation', read_only=True)
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)
    is_valid = serializers.BooleanField(read_only=True)
    is_expired = serializers.BooleanField(read_only=True)

    class Meta:
        model = MergeToken
        fields = [
            'id',
            'token_prefix',
            'anchor_member',
            'anchor_member_name',
            'anchor_generation',
            'note',
            'created_by',
            'created_by_username',
            'expires_at',
            'is_used',
            'used_at',
            'is_expired',
            'is_valid',
            'created_at',
        ]


class MergeVerifyTokenSerializer(serializers.Serializer):
    merge_token = serializers.CharField(max_length=64)


class MergeSubmitSerializer(serializers.Serializer):
    merge_token = serializers.CharField(max_length=64)
    mode = serializers.ChoiceField(choices=['CLAN', 'JSON'], default='JSON')
    source_anchor_member_id = serializers.IntegerField(required=False, allow_null=True)
    source_label = serializers.CharField(max_length=200, required=False, allow_blank=True, default='')
    note = serializers.CharField(required=False, allow_blank=True, default='')
    source_payload = serializers.JSONField(required=False, allow_null=True)


class MergeRequestListSerializer(serializers.ModelSerializer):
    anchor_member_name = serializers.CharField(source='anchor_member.full_name', read_only=True)
    anchor_generation = serializers.IntegerField(source='anchor_member.generation', read_only=True)
    submitted_by_username = serializers.CharField(source='submitted_by.username', read_only=True)
    reviewed_by_username = serializers.CharField(source='reviewed_by.username', read_only=True)
    diff_summary = serializers.SerializerMethodField()

    class Meta:
        model = MergeRequest
        fields = [
            'id',
            'target_clan',
            'source_clan',
            'anchor_member',
            'anchor_member_name',
            'anchor_generation',
            'source_label',
            'note',
            'status',
            'submitted_by',
            'submitted_by_username',
            'reviewed_by',
            'reviewed_by_username',
            'reviewed_at',
            'diff_summary',
            'created_at',
            'updated_at',
        ]

    def get_diff_summary(self, obj):
        return (obj.diff_payload or {}).get('summary', {})


class MergeRequestDetailSerializer(MergeRequestListSerializer):
    has_backup_snapshot = serializers.SerializerMethodField()

    class Meta(MergeRequestListSerializer.Meta):
        fields = MergeRequestListSerializer.Meta.fields + [
            'diff_payload',
            'resolution_payload',
            'has_backup_snapshot',
        ]

    def get_has_backup_snapshot(self, obj):
        return bool(obj.backup_snapshot)


class MergeApproveSerializer(serializers.Serializer):
    accept_added_keys = serializers.ListField(
        child=serializers.CharField(), required=False, allow_null=True
    )
    conflict_resolutions = serializers.ListField(
        child=serializers.DictField(), required=False, default=list
    )
    ambiguous_resolutions = serializers.ListField(
        child=serializers.DictField(), required=False, default=list
    )
    delete_target_ids = serializers.ListField(
        child=serializers.IntegerField(), required=False, default=list
    )