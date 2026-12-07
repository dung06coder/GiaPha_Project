from rest_framework.permissions import BasePermission, SAFE_METHODS

def _is_approved_in_clan(user):
    return bool(user and user.is_authenticated 
                and user.clan_id is not None
                and user.membership_status == 'APPROVED')
class IsAdminUser(BasePermission):
    def has_permission(self, request, view):
        return _is_approved_in_clan(request.user) and request.user.role == 'ADMIN'

class IsEditorUser(BasePermission):
    def has_permission(self, request, view):
        return bool(_is_approved_in_clan(request.user) and request.user.role in ['ADMIN', 'EDITOR'])

class IsMemberUser(BasePermission):
    def has_permission(self, request, view):
        return _is_approved_in_clan(request.user)


class IsClanAdminOrEditor(BasePermission):
    """Dùng cho Lớp bảo vệ 1 & 2: Đổi mã mời, xem danh sách chờ và duyệt/từ chối."""
    def has_permission(self, request, view):
        return _is_approved_in_clan(request.user) and request.user.role in ['ADMIN', 'EDITOR']

class IsClanAdminOnly(BasePermission):
    """Dùng cho Lớp bảo vệ 3 & Cài đặt nhạy cảm: Gỡ thành viên, ủy quyền, bật/tắt duyệt."""
    def has_permission(self, request, view):
        return _is_approved_in_clan(request.user) and request.user.role == 'ADMIN'
    

class ReadOnlyOrHideAliveData(BasePermission):
    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return _is_approved_in_clan(request.user)
    
class IsAdminOrEditorForEdit(BasePermission):
    """
    Phân quyền cho các CRUD API (Branches, Members, Marriages, Events):
    - GET, HEAD, OPTIONS: Cho phép đi qua (ViewSet.get_queryset sẽ cô lập theo clan hoặc Demo).
    - POST, PUT, PATCH, DELETE: Chỉ ADMIN và EDITOR đã được duyệt (APPROVED) trong dòng họ mới được phép.
      + ADMIN: Toàn quyền trong dòng họ của mình.
      + EDITOR: Chỉ chỉnh sửa dữ liệu thuộc Chi/Phái mình quản lý (managed_branch_id) trong cùng dòng họ.
    """
    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return _is_approved_in_clan(request.user) and request.user.role in ['ADMIN', 'EDITOR']

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True

        if not _is_approved_in_clan(request.user):
            return False

        # Chặn tuyệt đối thao tác chéo sang dòng họ khác
        if getattr(obj, 'clan_id', None) != request.user.clan_id:
            return False

        if request.user.role == 'ADMIN':
            return True

        if request.user.role == 'EDITOR':
            managed_branch = request.user.managed_branch_id
            if not managed_branch:
                return False

            model_name = obj.__class__.__name__
            if model_name == 'Branch':
                return obj.id == managed_branch
            elif model_name == 'Member':
                return obj.branch_id == managed_branch
            elif model_name == 'Marriage':
                return (
                    obj.husband.branch_id == managed_branch
                    or obj.wife.branch_id == managed_branch
                )
            elif model_name == 'Event':
                return (
                    obj.related_member is None
                    or obj.related_member.branch_id == managed_branch
                )

        return False