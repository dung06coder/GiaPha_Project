import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  UserCheck,
  UserX,
  Users,
  Clock,
  Lock,
  Save,
  AlertTriangle,
  ArrowLeft,
  Loader2,
  XCircle,
} from 'lucide-react';
import axiosClient from '../api/axiosClient';
import { ROLE_LABELS, useCurrentUser, type ClanInfo } from '../hooks/useCurrentUser';

interface ClanMemberItem {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  role: 'ADMIN' | 'EDITOR' | 'MEMBER';
  membership_status: 'APPROVED' | 'PENDING' | 'REJECTED';
  join_note?: string | null;
  managed_branch: number | null;
  managed_branch_name?: string | null;
  linked_member: number | null;
  date_joined: string;
}

interface BranchOption {
  id: number;
  name: string;
}

interface RoleDraft {
  role: 'ADMIN' | 'EDITOR' | 'MEMBER';
  managed_branch: string;
}

interface ApiErrorShape {
  response?: {
    data?: {
      error?: string;
      detail?: string;
    };
  };
}

function getApiErrorMessage(err: unknown, fallback: string): string {
  const data = (err as ApiErrorShape)?.response?.data;
  return data?.error || data?.detail || fallback;
}

function formatDisplayName(member: ClanMemberItem): string {
  const fullName = `${member.last_name || ''} ${member.first_name || ''}`.trim();
  return fullName || member.username;
}

function formatDate(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return isoDate;
  }
}

export default function ClanSettingsPage() {
  const queryClient = useQueryClient();
  const { data: currentUser, isLoading: isLoadingUser } = useCurrentUser();

  const isAdmin = currentUser?.role === 'ADMIN';
  const isAdminOrEditor = currentUser?.role === 'ADMIN' || currentUser?.role === 'EDITOR';

  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [roleDrafts, setRoleDrafts] = useState<Record<number, RoleDraft>>({});

  // Lấy thông tin chi tiết dòng họ hiện tại
  const {
    data: clan,
    isLoading: isLoadingClan,
    isError: isErrorClan,
  } = useQuery<ClanInfo>({
    queryKey: ['clan-current'],
    enabled: Boolean(isAdminOrEditor),
    queryFn: async () => {
      const res = await axiosClient.get('/clans/current/');
      return res.data;
    },
  });

  // Lấy toàn bộ danh sách tài khoản trong dòng họ (PENDING, APPROVED, REJECTED)
  const {
    data: members = [],
    isLoading: isLoadingMembers,
    isError: isErrorMembers,
  } = useQuery<ClanMemberItem[]>({
    queryKey: ['clan-members'],
    enabled: Boolean(isAdminOrEditor),
    queryFn: async () => {
      const res = await axiosClient.get('/clans/members/');
      return Array.isArray(res.data) ? res.data : res.data?.results || [];
    },
  });

  // Lấy danh sách Chi/Phái để ADMIN chọn gán cho EDITOR
  const { data: branches = [] } = useQuery<BranchOption[]>({
    queryKey: ['branches', 'private'],
    enabled: Boolean(isAdmin),
    queryFn: async () => {
      const res = await axiosClient.get('/branches/');
      return Array.isArray(res.data) ? res.data : res.data?.results || [];
    },
  });

  const refreshClanQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['clan-current'] });
    queryClient.invalidateQueries({ queryKey: ['clan-members'] });
    queryClient.invalidateQueries({ queryKey: ['clan-pending-count'] });
    queryClient.invalidateQueries({ queryKey: ['current-user'] });
  };

  // Lớp bảo vệ 1: Đổi mã mời mới
  const resetCodeMutation = useMutation({
    mutationFn: async () => {
      const res = await axiosClient.post('/clans/reset-invite-code/');
      return res.data;
    },
    onSuccess: (data) => {
      refreshClanQueries();
      setFeedback({
        type: 'success',
        text: data?.message || 'Đã tạo mã mời gia phả mới thành công.',
      });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể đổi mã mời. Vui lòng thử lại.'),
      });
    },
  });

  // Công tắc bật/tắt chế độ duyệt (chỉ ADMIN)
  const toggleApprovalMutation = useMutation({
    mutationFn: async (nextRequireApproval: boolean) => {
      const res = await axiosClient.patch('/clans/current/', {
        require_approval: nextRequireApproval,
      });
      return res.data;
    },
    onSuccess: (updatedClan: ClanInfo) => {
      refreshClanQueries();
      setFeedback({
        type: 'success',
        text: updatedClan.require_approval
          ? 'Đã BẬT chế độ duyệt thành viên mới (An toàn tối đa).'
          : 'Đã TẮT chế độ duyệt (Người có mã sẽ vào thẳng quyền Thành viên — nhớ bật lại sau khi họp họ).',
      });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        text: getApiErrorMessage(err, 'Chỉ Quản trị viên (ADMIN) mới được đổi cài đặt này.'),
      });
    },
  });

  // Lớp bảo vệ 2: Duyệt yêu cầu tham gia
  const approveMutation = useMutation({
    mutationFn: async (userId: number) => {
      const res = await axiosClient.post(`/clans/members/${userId}/approve/`);
      return res.data;
    },
    onSuccess: (data) => {
      refreshClanQueries();
      setFeedback({
        type: 'success',
        text: data?.message || 'Đã duyệt thành viên vào dòng họ.',
      });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể duyệt tài khoản này.'),
      });
    },
  });

  // Lớp bảo vệ 2: Từ chối yêu cầu tham gia
  const rejectMutation = useMutation({
    mutationFn: async (userId: number) => {
      const res = await axiosClient.post(`/clans/members/${userId}/reject/`);
      return res.data;
    },
    onSuccess: (data) => {
      refreshClanQueries();
      setFeedback({
        type: 'success',
        text: data?.message || 'Đã từ chối yêu cầu tham gia.',
      });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể từ chối tài khoản này.'),
      });
    },
  });

  // Lớp bảo vệ 3: Gỡ quyền truy cập (Revoke / Kick)
  const revokeMutation = useMutation({
    mutationFn: async (userId: number) => {
      const res = await axiosClient.post(`/clans/members/${userId}/revoke/`);
      return res.data;
    },
    onSuccess: (data) => {
      refreshClanQueries();
      setFeedback({
        type: 'success',
        text: data?.message || 'Đã gỡ tài khoản khỏi dòng họ.',
      });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể gỡ quyền tài khoản này.'),
      });
    },
  });

  // Ủy quyền đồng quản trị (ADMIN / EDITOR phụ trách Chi / MEMBER)
  const updateRoleMutation = useMutation({
    mutationFn: async ({
      userId,
      role,
      managedBranchId,
    }: {
      userId: number;
      role: 'ADMIN' | 'EDITOR' | 'MEMBER';
      managedBranchId: number | null;
    }) => {
      const res = await axiosClient.patch(`/clans/members/${userId}/role/`, {
        role,
        managed_branch: role === 'EDITOR' ? managedBranchId : null,
      });
      return res.data;
    },
    onSuccess: (data, variables) => {
      refreshClanQueries();
      setRoleDrafts((prev) => {
        const next = { ...prev };
        delete next[variables.userId];
        return next;
      });
      setFeedback({
        type: 'success',
        text: data?.message || 'Đã cập nhật vai trò thành công.',
      });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể cập nhật vai trò.'),
      });
    },
  });

  const handleCopy = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(type);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      setFeedback({ type: 'error', text: 'Trình duyệt không hỗ trợ copy tự động.' });
    }
  };

  const handleResetInviteCode = () => {
    const confirmed = window.confirm(
      'Bạn có chắc muốn đổi Mã mời Gia phả mới?\n\nMã cũ sẽ lập tức mất hiệu lực và không thể dùng để xin vào họ nữa.'
    );
    if (!confirmed) return;
    setFeedback(null);
    resetCodeMutation.mutate();
  };

  const handleRevokeMember = (member: ClanMemberItem) => {
    const confirmed = window.confirm(
      `Gỡ tài khoản "${member.username}" khỏi dòng họ?\n\nNgười này sẽ lập tức mất quyền xem Phả đồ và Sổ Đinh của dòng họ.`
    );
    if (!confirmed) return;
    setFeedback(null);
    revokeMutation.mutate(member.id);
  };

  const getDraftForMember = (member: ClanMemberItem): RoleDraft => {
    return (
      roleDrafts[member.id] || {
        role: member.role,
        managed_branch: member.managed_branch ? String(member.managed_branch) : '',
      }
    );
  };

  const handleChangeRoleDraft = (
    member: ClanMemberItem,
    nextRole: 'ADMIN' | 'EDITOR' | 'MEMBER'
  ) => {
    const currentDraft = getDraftForMember(member);
    setRoleDrafts((prev) => ({
      ...prev,
      [member.id]: {
        role: nextRole,
        managed_branch: nextRole === 'EDITOR' ? currentDraft.managed_branch : '',
      },
    }));
  };

  const handleChangeBranchDraft = (member: ClanMemberItem, branchId: string) => {
    const currentDraft = getDraftForMember(member);
    setRoleDrafts((prev) => ({
      ...prev,
      [member.id]: {
        ...currentDraft,
        managed_branch: branchId,
      },
    }));
  };

  const handleSaveRole = (member: ClanMemberItem) => {
    const draft = getDraftForMember(member);
    setFeedback(null);
    updateRoleMutation.mutate({
      userId: member.id,
      role: draft.role,
      managedBranchId:
        draft.role === 'EDITOR' && draft.managed_branch ? Number(draft.managed_branch) : null,
    });
  };

  if (isLoadingUser) {
    return (
      <div className="py-16 text-center text-wood text-sm">
        Đang kiểm tra quyền quản trị dòng họ...
      </div>
    );
  }

  // Chặn tài khoản MEMBER không có quyền quản trị
  if (!isAdminOrEditor) {
    return (
      <div className="max-w-lg mx-auto bg-white rounded-2xl border-2 border-gold/60 shadow-sm p-8 text-center space-y-4">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-red-50 border border-red-200 text-crimson">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-serif font-bold text-wood">
          Khu Vực Dành Cho Hội Đồng Gia Tộc
        </h2>
        <p className="text-sm text-stone-600 leading-relaxed">
          Chỉ tài khoản <strong className="text-crimson">Quản trị viên (ADMIN)</strong> hoặc{' '}
          <strong className="text-wood">Trưởng chi (EDITOR)</strong> mới có quyền quản lý mã mời và
          duyệt thành viên dòng họ.
        </p>
        <Link
          to="/tree"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-crimson text-white text-sm font-semibold hover:bg-crimson/90"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Quay về Phả Đồ</span>
        </Link>
      </div>
    );
  }

  const pendingMembers = members.filter((m) => m.membership_status === 'PENDING');
  const approvedMembers = members.filter((m) => m.membership_status === 'APPROVED');
  const rejectedMembers = members.filter((m) => m.membership_status === 'REJECTED');

  const inviteCode = clan?.invite_code || '';
  const inviteLink = inviteCode
    ? `${window.location.origin}/join?code=${encodeURIComponent(inviteCode)}`
    : '';

  return (
    <div className="space-y-6">
      {/* Tiêu đề trang */}
      <div className="bg-white p-5 rounded-xl shadow-sm border border-gold/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-crimson/10 rounded-xl border border-gold/50">
            <ShieldCheck className="w-7 h-7 text-crimson" />
          </div>
          <div>
            <h2 className="text-xl md:text-2xl font-serif font-bold text-wood">
              Quản Trị Dòng Họ &amp; 3 Lớp Bảo Vệ
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              {clan?.name ? `${clan.name} • ` : ''}
              Quyền của bạn:{' '}
              <span className="font-semibold text-crimson">
                {currentUser ? ROLE_LABELS[currentUser.role] : ''}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="px-3 py-1.5 rounded-full bg-amber-50 border border-gold text-wood font-semibold">
            {approvedMembers.length} thành viên chính thức
          </span>
          {pendingMembers.length > 0 && (
            <span className="px-3 py-1.5 rounded-full bg-crimson text-white font-bold animate-pulse">
              {pendingMembers.length} yêu cầu chờ duyệt
            </span>
          )}
        </div>
      </div>

      {/* Thông báo kết quả thao tác */}
      {feedback && (
        <div
          className={`sticky top-20 z-30 shadow-md p-3.5 rounded-xl border text-sm flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : 'bg-red-50 border-red-300 text-red-700'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline shrink-0"
          >
            Đóng
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* KHU VỰC 1: LỚP BẢO VỆ 1 — MÃ MỜI, LINK MỜI & CÔNG TẮC DUYỆT       */}
      {/* ================================================================= */}
      <section className="bg-white rounded-xl border border-gold/60 shadow-sm overflow-hidden">
        <div className="bg-parchment px-5 py-3.5 border-b border-gold/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-crimson" />
            <h3 className="font-serif font-bold text-wood text-base">
              Lớp Bảo Vệ 1: Mã Gia Phả, Link Mời &amp; Chế Độ Duyệt
            </h3>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {isLoadingClan && (
            <p className="text-sm text-stone-500">Đang tải thông tin cấu hình dòng họ...</p>
          )}
          {isErrorClan && (
            <p className="text-sm text-red-600">
              Không thể tải thông tin dòng họ hiện tại từ API /clans/current/.
            </p>
          )}

          {clan && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Khối Mã mời & Link mời */}
              <div className="p-4 rounded-xl bg-parchment/80 border border-gold/50 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-wood mb-1.5">
                    Mã Gia Phả hiện tại
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="flex-1 min-w-[140px] px-3.5 py-2.5 rounded-lg bg-white border border-stone-300 font-mono font-bold text-crimson text-base tracking-widest">
                      {inviteCode}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(inviteCode, 'code')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-wood hover:bg-wood/90 text-parchment text-xs font-semibold transition-colors"
                    >
                      {copiedField === 'code' ? (
                        <>
                          <Check className="w-4 h-4 text-gold" />
                          <span>Đã chép</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4 text-gold" />
                          <span>Chép mã</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-wood mb-1.5">
                    Link mời tự điền mã (gửi qua Zalo / Facebook nhóm họ)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={inviteLink}
                      className="flex-1 min-w-[180px] px-3 py-2 rounded-lg bg-white border border-stone-300 text-xs text-stone-600"
                    />
                    <button
                      type="button"
                      onClick={() => handleCopy(inviteLink, 'link')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-gold bg-amber-50 hover:bg-amber-100 text-wood text-xs font-semibold transition-colors"
                    >
                      {copiedField === 'link' ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-700" />
                          <span>Đã chép</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Chép link</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="pt-2 border-t border-gold/30 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-stone-600">
                    Nghi ngờ mã bị lộ ra ngoài? Tạo mã mới để vô hiệu hóa mã cũ ngay lập tức.
                  </p>
                  <button
                    type="button"
                    onClick={handleResetInviteCode}
                    disabled={resetCodeMutation.isPending}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-crimson hover:bg-crimson/90 text-white text-xs font-semibold shadow-sm disabled:opacity-60 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-gold ${
                        resetCodeMutation.isPending ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {resetCodeMutation.isPending ? 'Đang đổi mã...' : 'Đổi mã mời mới'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Khối Công tắc Bật/Tắt chế độ duyệt */}
              <div className="p-4 rounded-xl bg-parchment/80 border border-gold/50 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h4 className="font-serif font-bold text-wood text-sm">
                        Công tắc Yêu Cầu Duyệt Thành Viên Mới
                      </h4>
                      <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                        Khi <strong>BẬT</strong>, người mới nhập mã phải chờ Quản trị viên/Trưởng
                        chi duyệt xác minh huyết thống. Có thể tạm <strong>TẮT</strong> trong ngày
                        Giỗ Tổ / Họp họ để bà con vào xem nhanh rồi bật lại và đổi mã mới.
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={clan.require_approval}
                      disabled={!isAdmin || toggleApprovalMutation.isPending}
                      onClick={() => toggleApprovalMutation.mutate(!clan.require_approval)}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors border ${
                        clan.require_approval
                          ? 'bg-crimson border-crimson'
                          : 'bg-stone-300 border-stone-400'
                      } ${!isAdmin ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                          clan.require_approval ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div
                  className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                    clan.require_approval
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-100 border-amber-300 text-amber-900'
                  }`}
                >
                  {clan.require_approval ? (
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-semibold">
                      Trạng thái hiện tại:{' '}
                      {clan.require_approval
                        ? 'ĐANG BẬT DUYỆT (Khuyên dùng)'
                        : 'ĐANG TẮT DUYỆT (Vào tự do bằng mã)'}
                    </p>
                    {!isAdmin && (
                      <p className="text-[11px] mt-0.5 opacity-85">
                        Chỉ Quản trị viên (ADMIN) mới có quyền gạt công tắc này.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* KHU VỰC 2: LỚP BẢO VỆ 2 — YÊU CẦU THAM GIA CHỜ DUYỆT (PENDING)    */}
      {/* ================================================================= */}
      <section className="bg-white rounded-xl border border-gold/60 shadow-sm overflow-hidden">
        <div className="bg-parchment px-5 py-3.5 border-b border-gold/40 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-crimson" />
            <h3 className="font-serif font-bold text-wood text-base">
              Lớp Bảo Vệ 2: Yêu Cầu Chờ Duyệt Xác Minh ({pendingMembers.length})
            </h3>
          </div>
        </div>

        <div className="p-5">
          {isLoadingMembers && (
            <p className="text-sm text-stone-500 text-center py-6">Đang tải danh sách...</p>
          )}
          {isErrorMembers && (
            <p className="text-sm text-red-600 text-center py-6">
              Không thể tải danh sách thành viên từ API /clans/members/.
            </p>
          )}

          {!isLoadingMembers && !isErrorMembers && pendingMembers.length === 0 && (
            <p className="text-sm text-stone-500 italic text-center py-6">
              Hiện không có yêu cầu tham gia nào đang chờ duyệt.
            </p>
          )}

          <div className="space-y-3">
            {pendingMembers.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-amber-50/70 border border-gold flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-serif font-bold text-stone-900 text-base">
                      {formatDisplayName(item)}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded bg-white border border-stone-200 text-stone-600 font-mono">
                      @{item.username}
                    </span>
                    <span className="text-[11px] text-stone-500">
                      Ngày tạo: {formatDate(item.date_joined)}
                    </span>
                  </div>

                  {item.email && <p className="text-xs text-stone-500">Email: {item.email}</p>}

                  <div className="p-2.5 rounded-lg bg-white border border-gold/50 text-xs text-wood">
                    <span className="font-semibold text-crimson">Lời nhắn xác minh:</span>{' '}
                    {item.join_note ? (
                      <span className="italic">&ldquo;{item.join_note}&rdquo;</span>
                    ) : (
                      <span className="text-stone-400 italic">
                        (Người dùng không để lại lời nhắn xác minh)
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={approveMutation.isPending || rejectMutation.isPending}
                    onClick={() => {
                      setFeedback(null);
                      approveMutation.mutate(item.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-sm disabled:opacity-60 transition-colors"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>Duyệt vào họ</span>
                  </button>

                  <button
                    type="button"
                    disabled={approveMutation.isPending || rejectMutation.isPending}
                    onClick={() => {
                      setFeedback(null);
                      rejectMutation.mutate(item.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-red-50 text-red-700 border border-red-300 text-xs font-semibold disabled:opacity-60 transition-colors"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Từ chối</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* KHU VỰC 3: LỚP BẢO VỆ 3 — THÀNH VIÊN CHÍNH THỨC & ỦY QUYỀN       */}
      {/* ================================================================= */}
      <section className="bg-white rounded-xl border border-gold/60 shadow-sm overflow-hidden">
        <div className="bg-parchment px-5 py-3.5 border-b border-gold/40 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-crimson" />
            <h3 className="font-serif font-bold text-wood text-base">
              Lớp Bảo Vệ 3: Thành Viên Dòng Họ, Ủy Quyền &amp; Gỡ Truy Cập ({approvedMembers.length})
            </h3>
          </div>
          {!isAdmin && (
            <span className="text-[11px] text-stone-500 italic">
              Chế độ chỉ xem — chỉ ADMIN mới được ủy quyền hoặc gỡ thành viên
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-parchment/60 border-b border-gold/40 text-xs text-wood uppercase">
                <th className="py-3 px-4 font-bold">Tài khoản</th>
                <th className="py-3 px-4 font-bold">Vai trò hiện tại</th>
                {isAdmin && <th className="py-3 px-4 font-bold">Phân quyền / Chi quản lý</th>}
                {isAdmin && <th className="py-3 px-4 font-bold text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {approvedMembers.map((member) => {
                const isSelf = member.id === currentUser?.id;
                const draft = getDraftForMember(member);
                const hasRoleChanges =
                  draft.role !== member.role ||
                  (draft.role === 'EDITOR' &&
                    draft.managed_branch !==
                      (member.managed_branch ? String(member.managed_branch) : ''));

                return (
                  <tr key={member.id} className="hover:bg-parchment/40">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-stone-900 flex items-center gap-1.5">
                        <span>{formatDisplayName(member)}</span>
                        {isSelf && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-wood border border-gold/50">
                            Bạn
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-stone-500">
                        @{member.username} {member.email ? `• ${member.email}` : ''}
                      </p>
                    </td>

                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          member.role === 'ADMIN'
                            ? 'bg-crimson/10 text-crimson border-crimson/30'
                            : member.role === 'EDITOR'
                              ? 'bg-amber-50 text-wood border-gold'
                              : 'bg-stone-100 text-stone-700 border-stone-200'
                        }`}
                      >
                        {ROLE_LABELS[member.role] || member.role}
                      </span>
                      {member.role === 'EDITOR' && member.managed_branch_name && (
                        <p className="text-[11px] text-wood mt-1">
                          Phụ trách: <strong>{member.managed_branch_name}</strong>
                        </p>
                      )}
                    </td>

                    {isAdmin && (
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={draft.role}
                            onChange={(e) =>
                              handleChangeRoleDraft(
                                member,
                                e.target.value as 'ADMIN' | 'EDITOR' | 'MEMBER'
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-xs focus:border-crimson outline-none"
                          >
                            <option value="ADMIN">Quản trị (ADMIN)</option>
                            <option value="EDITOR">Trưởng chi (EDITOR)</option>
                            <option value="MEMBER">Thành viên (MEMBER)</option>
                          </select>

                          {draft.role === 'EDITOR' && (
                            <select
                              value={draft.managed_branch}
                              onChange={(e) => handleChangeBranchDraft(member, e.target.value)}
                              className="px-2.5 py-1.5 rounded-lg border border-gold bg-parchment text-xs focus:border-crimson outline-none"
                            >
                              <option value="">-- Chọn Chi quản lý --</option>
                              {branches.map((branch) => (
                                <option key={branch.id} value={String(branch.id)}>
                                  {branch.name}
                                </option>
                              ))}
                            </select>
                          )}

                          {hasRoleChanges && (
                            <button
                              type="button"
                              disabled={updateRoleMutation.isPending}
                              onClick={() => handleSaveRole(member)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-crimson hover:bg-crimson/90 text-white text-xs font-semibold disabled:opacity-60"
                            >
                              {updateRoleMutation.isPending ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Save className="w-3.5 h-3.5" />
                              )}
                              <span>Lưu quyền</span>
                            </button>
                          )}
                        </div>
                      </td>
                    )}

                    {isAdmin && (
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          disabled={isSelf || revokeMutation.isPending}
                          onClick={() => handleRevokeMember(member)}
                          title={
                            isSelf
                              ? 'Không thể tự gỡ quyền của chính mình'
                              : 'Gỡ tài khoản này khỏi dòng họ ngay lập tức'
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          <span>Gỡ khỏi họ</span>
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Danh sách đã từ chối (chỉ hiện nếu có, phòng trường hợp duyệt nhầm muốn duyệt lại) */}
      {rejectedMembers.length > 0 && (
        <section className="bg-white rounded-xl border border-stone-200 shadow-sm overflow-hidden">
          <div className="bg-stone-50 px-5 py-3 border-b border-stone-200 flex items-center gap-2">
            <XCircle className="w-4 h-4 text-stone-500" />
            <h3 className="font-serif font-bold text-stone-700 text-sm">
              Yêu Cầu Đã Từ Chối ({rejectedMembers.length})
            </h3>
          </div>
          <div className="p-4 space-y-2.5">
            {rejectedMembers.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-lg border border-stone-200 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-semibold text-stone-800">{formatDisplayName(item)}</span>{' '}
                  <span className="text-stone-500">(@{item.username})</span>
                  {item.join_note && (
                    <p className="text-stone-500 italic mt-0.5">&ldquo;{item.join_note}&rdquo;</p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={approveMutation.isPending}
                  onClick={() => {
                    setFeedback(null);
                    approveMutation.mutate(item.id);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold"
                >
                  Duyệt lại
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}