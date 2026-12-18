from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from .models import Clan, Branch, Member, Marriage, Event, User, MergeRequest, MergeToken


@admin.register(Clan)
class ClanAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'invite_code', 'require_approval', 'is_demo', 'created_by', 'created_at')
    list_filter = ('require_approval', 'is_demo')
    search_fields = ('name', 'invite_code')


@admin.register(Branch)
class BranchAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'clan', 'founder')
    list_filter = ('clan',)
    search_fields = ('name',)


@admin.register(Member)
class MemberAdmin(admin.ModelAdmin):
    list_display = ('id', 'full_name', 'clan', 'gender', 'generation', 'branch', 'father', 'mother', 'is_alive')
    list_filter = ('clan', 'generation', 'gender', 'is_alive', 'branch')
    search_fields = ('full_name', 'alias_name')


@admin.register(Marriage)
class MarriageAdmin(admin.ModelAdmin):
    list_display = ('id', 'clan', 'husband', 'wife', 'marriage_order', 'status')
    list_filter = ('clan', 'status', 'marriage_order')


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ('id', 'title', 'clan', 'event_type', 'lunar_day', 'lunar_month', 'solar_date', 'related_member')
    list_filter = ('clan', 'event_type')


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    fieldsets = BaseUserAdmin.fieldsets + (
        (
            'Phân quyền & Dòng họ',
            {'fields': ('clan', 'role', 'membership_status', 'join_note', 'linked_member', 'managed_branch')},
        ),
    )
    list_display = ('username', 'email', 'clan', 'role', 'membership_status', 'managed_branch', 'is_staff')
    list_filter = ('clan', 'role', 'membership_status', 'is_staff', 'is_superuser')

@admin.register(MergeToken)
class MergeTokenAdmin(admin.ModelAdmin):
    list_display = ('id', 'token_prefix', 'clan', 'anchor_member', 'is_used', 'expires_at', 'created_by')
    list_filter = ('is_used', 'clan')
    search_fields = ('token_prefix', 'note', 'anchor_member__full_name')


@admin.register(MergeRequest)
class MergeRequestAdmin(admin.ModelAdmin):
    list_display = ('id', 'target_clan', 'anchor_member', 'source_label', 'status', 'submitted_by', 'created_at')
    list_filter = ('status', 'target_clan')
    search_fields = ('source_label', 'note')