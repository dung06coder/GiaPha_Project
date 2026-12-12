import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  BookHeart,
  PlusCircle,
  KeyRound,
  ShieldCheck,
  LogOut,
  CheckCircle2,
  Copy,
  Check,
  Loader2,
  ArrowRight,
  Users,
} from 'lucide-react';
import axiosClient from '../api/axiosClient';
import { useCurrentUser, type ClanInfo } from '../hooks/useCurrentUser';

type OnboardingTab = 'create' | 'join';

interface ApiErrorResponse {
  response?: {
    data?: {
      error?: string;
      detail?: string;
      name?: string[];
      invite_code?: string[];
    };
  };
}

export default function OnboardingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const { data: currentUser, isLoading: isLoadingUser } = useCurrentUser();

  const initialCode =
    searchParams.get('code') || sessionStorage.getItem('pending_invite_code') || '';
  const initialTabParam = searchParams.get('tab');

  const [activeTab, setActiveTab] = useState<OnboardingTab>(() => {
    if (initialTabParam === 'create') return 'create';
    if (initialTabParam === 'join' || initialCode) return 'join';
    return 'create';
  });

  // State Tab 1: Dựng dòng họ mới
  const [clanName, setClanName] = useState('');
  const [clanDescription, setClanDescription] = useState('');
  const [requireApproval, setRequireApproval] = useState(true);
  const [createdClan, setCreatedClan] = useState<ClanInfo | null>(null);
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);

  // State Tab 2: Xin vào dòng họ bằng mã
  const [inviteCode, setInviteCode] = useState(initialCode);
  const [joinNote, setJoinNote] = useState('');

  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Nếu user đã thuộc 1 dòng họ và đã được duyệt (và không đang xem màn hình vừa tạo họ), đẩy vào /tree
  useEffect(() => {
    if (
      !isLoadingUser &&
      currentUser &&
      currentUser.clan &&
      currentUser.membership_status === 'APPROVED' &&
      !createdClan
    ) {
      navigate('/tree', { replace: true });
    }
  }, [currentUser, isLoadingUser, createdClan, navigate]);

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    sessionStorage.removeItem('pending_invite_code');
    queryClient.clear();
    navigate('/');
  };

  const handleCopy = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(type);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Fallback nếu trình duyệt chặn clipboard
    }
  };

  const handleCreateClan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!clanName.trim()) {
      setError('Vui lòng nhập tên dòng họ.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await axiosClient.post('/clans/', {
        name: clanName.trim(),
        description: clanDescription.trim() || null,
        require_approval: requireApproval,
      });

      sessionStorage.removeItem('pending_invite_code');
      queryClient.setQueryData(['current-user'], res.data.user);
      setCreatedClan(res.data.clan);
    } catch (err: unknown) {
      const errData = (err as ApiErrorResponse)?.response?.data;
      setError(
        errData?.error ||
          errData?.detail ||
          errData?.name?.[0] ||
          'Không thể khởi tạo dòng họ. Vui lòng thử lại.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleJoinClan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!inviteCode.trim()) {
      setError('Vui lòng nhập Mã gia phả do Trưởng tộc cung cấp.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await axiosClient.post('/clans/join/', {
        invite_code: inviteCode.trim().toUpperCase(),
        join_note: joinNote.trim(),
      });

      sessionStorage.removeItem('pending_invite_code');
      queryClient.setQueryData(['current-user'], res.data.user);

      if (res.data.membership_status === 'APPROVED') {
        navigate('/tree', { replace: true });
      } else {
        navigate('/pending-approval', { replace: true });
      }
    } catch (err: unknown) {
      const errData = (err as ApiErrorResponse)?.response?.data;
      setError(
        errData?.error ||
          errData?.detail ||
          errData?.invite_code?.[0] ||
          'Mã gia phả không hợp lệ hoặc không thể gửi yêu cầu.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingUser) {
    return (
      <div className="min-h-screen bg-parchment flex items-center justify-center text-wood text-sm">
        Đang tải thông tin tài khoản...
      </div>
    );
  }

  const createdInviteLink = createdClan?.invite_code
    ? `${window.location.origin}/join?code=${encodeURIComponent(createdClan.invite_code)}`
    : '';

  return (
    <div className="min-h-screen bg-parchment font-sans text-stone-800 flex flex-col">
      {/* Header gọn gàng */}
      <header className="bg-crimson text-parchment shadow-md border-b-4 border-gold">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookHeart className="w-6 h-6 text-gold" />
            <span className="font-serif font-bold text-lg">Thiết Lập Không Gian Dòng Họ</span>
          </div>

          <div className="flex items-center gap-3">
            {currentUser && (
              <span className="hidden sm:inline text-xs text-parchment/90">
                Xin chào, <strong className="text-gold">{currentUser.username}</strong>
              </span>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-gold/40 text-xs font-medium transition-colors"
            >
              <LogOut className="w-4 h-4 text-gold" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 py-8">
        <div className="max-w-xl w-full bg-white rounded-2xl shadow-lg border-2 border-gold/60 overflow-hidden">
          {createdClan ? (
            /* Màn hình chúc mừng ngay sau khi khởi tạo dòng họ thành công */
            <div className="p-6 md:p-8 space-y-6 text-center">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-50 border-2 border-emerald-300 text-emerald-700">
                <CheckCircle2 className="w-9 h-9" />
              </div>

              <div>
                <h2 className="text-2xl font-serif font-bold text-crimson">
                  Khởi Tạo Dòng Họ Thành Công!
                </h2>
                <p className="text-sm text-stone-600 mt-1.5">
                  Bạn đã trở thành <strong className="text-wood">Quản trị viên (Trưởng tộc)</strong>{' '}
                  của <strong className="text-crimson">{createdClan.name}</strong>.
                </p>
              </div>

              <div className="bg-parchment rounded-xl p-4 border border-gold space-y-3 text-left">
                <div>
                  <p className="text-xs font-semibold text-wood mb-1">
                    Mã mời Gia phả (gửi cho con cháu trong họ):
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-3 py-2 rounded-lg bg-white border border-stone-300 font-mono font-bold text-crimson text-base tracking-wider">
                      {createdClan.invite_code}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(createdClan.invite_code || '', 'code')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-wood text-parchment text-xs font-semibold hover:bg-wood/90"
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
                  <p className="text-xs font-semibold text-wood mb-1">
                    Hoặc gửi trực tiếp Link mời tự điền mã:
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={createdInviteLink}
                      className="flex-1 px-3 py-2 rounded-lg bg-white border border-stone-300 text-xs text-stone-600"
                    />
                    <button
                      type="button"
                      onClick={() => handleCopy(createdInviteLink, 'link')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gold bg-amber-50 text-wood text-xs font-semibold hover:bg-amber-100"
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
              </div>

              <button
                type="button"
                onClick={() => navigate('/tree', { replace: true })}
                className="w-full inline-flex items-center justify-center gap-2 bg-crimson hover:bg-crimson/90 text-white font-bold py-3.5 rounded-xl shadow-md transition-colors"
              >
                <span>Bắt đầu dựng Cây Gia Phả</span>
                <ArrowRight className="w-5 h-5 text-gold" />
              </button>
            </div>
          ) : (
            /* Giao diện 2 Tab chọn Tạo họ mới hoặc Nhập mã gia phả */
            <>
              <div className="bg-parchment px-6 pt-6 pb-4 border-b border-gold/50">
                <h2 className="text-xl md:text-2xl font-serif font-bold text-wood text-center">
                  Bạn Muốn Bắt Đầu Như Thế Nào?
                </h2>
                <p className="text-xs text-stone-500 text-center mt-1">
                  Chọn tạo không gian riêng cho dòng họ mới hoặc nhập mã mời để vào dòng họ đã có
                </p>

                <div className="grid grid-cols-2 gap-2 mt-5 bg-white p-1.5 rounded-xl border border-gold/50">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('create');
                      setError('');
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs sm:text-sm font-bold transition-all ${
                      activeTab === 'create'
                        ? 'bg-crimson text-white shadow-sm'
                        : 'text-wood hover:bg-parchment'
                    }`}
                  >
                    <PlusCircle className="w-4 h-4 shrink-0" />
                    <span>Dựng Gia Phả Mới</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('join');
                      setError('');
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs sm:text-sm font-bold transition-all ${
                      activeTab === 'join'
                        ? 'bg-crimson text-white shadow-sm'
                        : 'text-wood hover:bg-parchment'
                    }`}
                  >
                    <KeyRound className="w-4 h-4 shrink-0" />
                    <span>Nhập Mã Gia Phả</span>
                  </button>
                </div>
              </div>

              <div className="p-6 md:p-8">
                {error && (
                  <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 text-center">
                    {error}
                  </div>
                )}

                {activeTab === 'create' ? (
                  <form onSubmit={handleCreateClan} className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-wood mb-1">
                        Tên Dòng Họ *
                      </label>
                      <input
                        type="text"
                        required
                        value={clanName}
                        onChange={(e) => setClanName(e.target.value)}
                        placeholder="VD: Dòng họ Trần — Chi Nhì Hà Nam"
                        className="w-full px-3.5 py-2.5 bg-parchment/60 border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson focus:border-crimson outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-wood mb-1">
                        Giới thiệu nguồn gốc / Quê quán (không bắt buộc)
                      </label>
                      <textarea
                        rows={3}
                        value={clanDescription}
                        onChange={(e) => setClanDescription(e.target.value)}
                        placeholder="Ghi chú ngắn về thủy tổ, quê quán hoặc tộc ước dòng họ..."
                        className="w-full px-3.5 py-2.5 bg-parchment/60 border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson focus:border-crimson outline-none"
                      />
                    </div>

                    <div className="p-3.5 rounded-xl bg-amber-50/80 border border-gold/60 flex items-start gap-3">
                      <input
                        id="require-approval"
                        type="checkbox"
                        checked={requireApproval}
                        onChange={(e) => setRequireApproval(e.target.checked)}
                        className="mt-1 h-4 w-4 rounded border-stone-300 text-crimson focus:ring-crimson cursor-pointer"
                      />
                      <label htmlFor="require-approval" className="text-xs text-wood cursor-pointer">
                        <span className="font-bold flex items-center gap-1 text-crimson">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Bật chế độ duyệt xác minh thành viên mới (Khuyên dùng)
                        </span>
                        <span className="block text-stone-600 mt-0.5 leading-relaxed">
                          Người nhập mã mời phải để lại lời nhắn xác minh huyết thống và chờ Trưởng
                          tộc duyệt mới được xem phả đồ thật (Lớp bảo vệ 2).
                        </span>
                      </label>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full bg-crimson hover:bg-crimson/90 text-white font-bold py-3 rounded-lg shadow transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
                    >
                      {isSubmitting ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <>
                          <PlusCircle className="w-4 h-4 text-gold" />
                          <span>Khởi Tạo Dòng Họ &amp; Lấy Mã Mời</span>
                        </>
                      )}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleJoinClan} className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-wood mb-1">
                        Mã Gia Phả (do Trưởng tộc hoặc Trưởng chi cung cấp) *
                      </label>
                      <input
                        type="text"
                        required
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                        placeholder="VD: GP-8A9B2C"
                        className="w-full px-3.5 py-2.5 bg-parchment/60 border border-stone-300 rounded-lg text-sm font-mono font-bold tracking-wider uppercase focus:ring-2 focus:ring-crimson focus:border-crimson outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-wood mb-1">
                        Lời nhắn xác minh huyết thống (khuyến nghị)
                      </label>
                      <textarea
                        rows={3}
                        value={joinNote}
                        onChange={(e) => setJoinNote(e.target.value)}
                        placeholder="VD: Con là Nguyễn Văn Minh, cháu nội ông Ba (Chi 2), con trai chú Tư..."
                        className="w-full px-3.5 py-2.5 bg-parchment/60 border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson focus:border-crimson outline-none"
                      />
                      <p className="text-[11px] text-stone-500 mt-1">
                        Lời nhắn giúp Hội đồng Gia tộc nhận ra đúng người thân trong họ để duyệt
                        nhanh chóng.
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full bg-crimson hover:bg-crimson/90 text-white font-bold py-3 rounded-lg shadow transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
                    >
                      {isSubmitting ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <>
                          <Users className="w-4 h-4 text-gold" />
                          <span>Gửi Yêu Cầu Tham Gia Dòng Họ</span>
                        </>
                      )}
                    </button>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}