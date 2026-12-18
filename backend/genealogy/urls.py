from django.urls import path, include
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from .views import (
    RegisterView,
    UserMeView,
    ClanCreateView,
    ClanCurrentView,
    ClanJoinView,
    ClanResetInviteCodeView,
    ClanMembersListView,
    ClanMemberApproveView,
    ClanMemberRejectView,
    ClanMemberRevokeView,
    ClanMemberRoleView,
    BranchViewSet,
    MemberViewSet,
    MarriageViewSet,
    EventViewSet,
    TreeView,
    RelationshipView,
    MergeTokenListCreateView,
    MergeTokenDeleteView,
    MergeVerifyTokenView,
    MergeExportSubtreeView,
    MergeSubmitView,
    MergeRequestListView,
    MergeRequestDetailView,
    MergeRequestApproveView,
    MergeRequestRejectView,
)

router = DefaultRouter()
router.register(r'branches', BranchViewSet, basename='branch')
router.register(r'members', MemberViewSet, basename='member')
router.register(r'marriages', MarriageViewSet, basename='marriage')
router.register(r'events', EventViewSet, basename='event')

urlpatterns = [
    # Cụm API Xác thực JWT & Đăng ký
    path('auth/register/', RegisterView.as_view(), name='auth_register'),
    path('auth/login/', TokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('auth/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('auth/me/', UserMeView.as_view(), name='user_me'),

    # Cụm API Đa Dòng Họ & 3 Lớp Bảo vệ (Task 5.2)
    path('clans/', ClanCreateView.as_view(), name='clan_create'),
    path('clans/current/', ClanCurrentView.as_view(), name='clan_current'),
    path('clans/join/', ClanJoinView.as_view(), name='clan_join'),
    path('clans/reset-invite-code/', ClanResetInviteCodeView.as_view(), name='clan_reset_invite_code'),
    path('clans/members/', ClanMembersListView.as_view(), name='clan_members_list'),
    path('clans/members/<int:user_id>/approve/', ClanMemberApproveView.as_view(), name='clan_member_approve'),
    path('clans/members/<int:user_id>/reject/', ClanMemberRejectView.as_view(), name='clan_member_reject'),
    path('clans/members/<int:user_id>/revoke/', ClanMemberRevokeView.as_view(), name='clan_member_revoke'),
    path('clans/members/<int:user_id>/role/', ClanMemberRoleView.as_view(), name='clan_member_role'),

    # Cụm API Ghép nối Nhánh & So sánh Diff (Task 6.4)
    path('merge/tokens/', MergeTokenListCreateView.as_view(), name='merge_token_list_create'),
    path('merge/tokens/<int:token_id>/', MergeTokenDeleteView.as_view(), name='merge_token_delete'),
    path('merge/verify-token/', MergeVerifyTokenView.as_view(), name='merge_verify_token'),
    path('merge/export-subtree/', MergeExportSubtreeView.as_view(), name='merge_export_subtree'),
    path('merge/submit/', MergeSubmitView.as_view(), name='merge_submit'),
    path('merge/requests/', MergeRequestListView.as_view(), name='merge_request_list'),
    path('merge/requests/<int:request_id>/', MergeRequestDetailView.as_view(), name='merge_request_detail'),
    path('merge/requests/<int:request_id>/approve/', MergeRequestApproveView.as_view(), name='merge_request_approve'),
    path('merge/requests/<int:request_id>/reject/', MergeRequestRejectView.as_view(), name='merge_request_reject'),
    
    # Cụm API Cây Gia Phả & Tra cứu Xưng hô (Đặt TRÊN router.urls)
    path('tree/', TreeView.as_view(), name='tree_data'),
    path('members/relationship/', RelationshipView.as_view(), name='member_relationship'),

    # Cụm API CRUD Gia Phả
    path('', include(router.urls)),
]