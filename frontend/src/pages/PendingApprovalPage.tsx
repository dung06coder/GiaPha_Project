import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Clock,
  XCircle,
  RefreshCw,
  LogOut,
  KeyRound,
  Eye,
  BookHeart,
  ShieldCheck,
} from 'lucide-react';
import { useCurrentUser } from '../hooks/useCurrentUser';

export default function PendingApprovalPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: currentUser, isLoading, isFetching, refetch } = useCurrentUser();

  useEffect(() => {
    if (isLoading || !currentUser) return;

    if (!currentUser.clan) {
      navigate('/onboarding', { replace: true });
      return;
    }

    if (currentUser.membership_status === 'APPROVED') {
      navigate('/tree', { replace: true });
    }
  }, [currentUser, isLoading, navigate]);

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    queryClient.clear();
    navigate('/');
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-parchment flex items-center justify-center text-wood text-sm">
        Đang kiểm tra trạng thái duyệt thành viên...
      </div>
    );
  }

  const isRejected = currentUser?.membership_status === 'REJECTED';
  const clanName = currentUser?.clan_info?.name || 'Dòng họ đã chọn';

  return (
    <div className="min-h-screen bg-parchment font-sans text-stone-800 flex flex-col">
      <header className="bg-crimson text-parchment shadow-md border-b-4 border-gold">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookHeart className="w-6 h-6 text-gold" />
            <span className="font-serif font-bold text-lg">Xác Minh Thành Viên Dòng Họ</span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-gold/40 text-xs font-medium transition-colors"
          >
            <LogOut className="w-4 h-4 text-gold" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 py-10">
        <div className="max-w-lg w-full bg-white rounded-2xl shadow-lg border-2 border-gold/60 p-6 md:p-8 text-center space-y-5">
          {isRejected ? (
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-red-50 border-2 border-red-200 text-red-600">
              <XCircle className="w-9 h-9" />
            </div>
          ) : (
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-amber-50 border-2 border-gold text-crimson">
              <Clock className="w-9 h-9" />
            </div>
          )}

          <div>
            <h2 className="text-2xl font-serif font-bold text-crimson">
              {isRejected ? 'Yêu Cầu Chưa Được Chấp Thuận' : 'Đang Chờ Trưởng Tộc Duyệt'}
            </h2>
            <p className="text-sm text-stone-600 mt-2 leading-relaxed">
              {isRejected ? (
                <>
                  Yêu cầu tham gia <strong className="text-wood">{clanName}</strong> của tài khoản{' '}
                  <strong>{currentUser?.username}</strong> đã bị từ chối. Bạn có thể liên hệ Trưởng
                  tộc hoặc gửi lại yêu cầu với lời nhắn xác minh rõ ràng hơn.
                </>
              ) : (
                <>
                  Yêu cầu tham gia <strong className="text-wood">{clanName}</strong> của tài khoản{' '}
                  <strong>{currentUser?.username}</strong> đã được gửi tới Hội đồng Gia tộc.
                </>
              )}
            </p>
          </div>

          {/* Tóm tắt thông tin đã gửi */}
          <div className="bg-parchment rounded-xl p-4 border border-gold/50 text-left text-xs space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-wood">
              <ShieldCheck className="w-4 h-4 text-crimson" />
              <span>Thông tin xác minh đã gửi (Lớp bảo vệ 2):</span>
            </div>
            <p className="text-stone-700">
              <span className="font-semibold">Dòng họ:</span> {clanName}
            </p>
            <p className="text-stone-700">
              <span className="font-semibold">Lời nhắn xác minh:</span>{' '}
              {currentUser?.join_note ? (
                <span className="italic">&ldquo;{currentUser.join_note}&rdquo;</span>
              ) : (
                <span className="text-stone-400 italic">(Không để lại lời nhắn)</span>
              )}
            </p>
          </div>

          {/* Các nút thao tác */}
          <div className="space-y-2.5 pt-2">
            {!isRejected && (
              <button
                type="button"
                onClick={() => refetch()}
                disabled={isFetching}
                className="w-full inline-flex items-center justify-center gap-2 bg-crimson hover:bg-crimson/90 text-white font-bold py-3 rounded-xl shadow-sm transition-colors disabled:opacity-70"
              >
                <RefreshCw className={`w-4 h-4 text-gold ${isFetching ? 'animate-spin' : ''}`} />
                <span>{isFetching ? 'Đang kiểm tra...' : 'Kiểm Tra Lại Trạng Thái Duyệt'}</span>
              </button>
            )}

            <Link
              to="/onboarding?tab=join"
              className="w-full inline-flex items-center justify-center gap-2 bg-white hover:bg-amber-50 text-wood font-semibold py-2.5 rounded-xl border border-gold transition-colors text-sm"
            >
              <KeyRound className="w-4 h-4 text-crimson" />
              <span>Nhập Mã Gia Phả Khác / Tạo Dòng Họ Mới</span>
            </Link>

            <Link
              to="/demo"
              className="w-full inline-flex items-center justify-center gap-2 text-xs font-semibold text-crimson hover:underline pt-2"
            >
              <Eye className="w-4 h-4" />
              <span>Xem thử Phả đồ mẫu trong lúc chờ đợi</span>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}