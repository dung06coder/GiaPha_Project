import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LogOut,
  BookHeart,
  GitFork,
  Users,
  ArrowLeftRight,
  Calendar,
  UserCircle2,
  ShieldCheck,
} from 'lucide-react';
import axiosClient from '../api/axiosClient';
import { ROLE_LABELS, useCurrentUser } from '../hooks/useCurrentUser';
import { useEffect } from 'react';


export default function MainLayout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: currentUser } = useCurrentUser();

  const isAdminOrEditor =
    currentUser?.role === 'ADMIN' || currentUser?.role === 'EDITOR';

  const { data: pendingCount = 0 } = useQuery<number>({
    queryKey: ['clan-pending-count'],
    enabled: Boolean(isAdminOrEditor),
    refetchInterval: 30000,
    queryFn: async () => {
      const res = await axiosClient.get('/clans/members/?status=PENDING');
      const list = Array.isArray(res.data) ? res.data : res.data?.results || [];
      return list.length;
    },
  });

  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === 'access_token') {
        queryClient.clear();
        if (!event.newValue) {
          navigate('/login', { replace: true });
        } else {
          window.location.reload();
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [navigate, queryClient]);

  
  const handleLogout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    queryClient.clear();
    navigate('/');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
      isActive
        ? 'bg-gold text-wood font-bold shadow-sm'
        : 'text-parchment/90 hover:bg-white/10 hover:text-white'
    }`;

  return (
    <div className="min-h-screen bg-parchment font-sans text-stone-800 flex flex-col">
      {/* Header Truyền thống */}
      <header className="bg-crimson text-parchment shadow-md border-b-4 border-gold sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 min-h-16 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-5 flex-wrap">
            <div
              className="flex items-center space-x-2.5 cursor-pointer"
              onClick={() => navigate('/tree')}
            >
              <BookHeart className="w-6 h-6 text-gold shrink-0" />
              <div className="leading-tight">
                <h1 className="text-lg font-serif font-bold tracking-wide">
                  Gia Phả Dòng Họ
                </h1>
                {currentUser?.clan_info?.name && (
                  <p className="text-[11px] text-gold/90 truncate max-w-[200px]">
                    {currentUser.clan_info.name}
                  </p>
                )}
              </div>
            </div>

            {/* Menu điều hướng các phân hệ */}
            <nav className="flex items-center gap-1.5 flex-wrap">
              <NavLink to="/tree" className={navLinkClass}>
                <GitFork className="w-4 h-4" />
                <span>Phả Đồ</span>
              </NavLink>
              <NavLink to="/members" className={navLinkClass}>
                <Users className="w-4 h-4" />
                <span>Sổ Đinh</span>
              </NavLink>
              <NavLink to="/relationship" className={navLinkClass}>
                <ArrowLeftRight className="w-4 h-4" />
                <span>Xưng Hô</span>
              </NavLink>
              <NavLink to="/events-history" className={navLinkClass}>
                <Calendar className="w-4 h-4" />
                <span>Giỗ &amp; Phả Ký</span>
              </NavLink>

              {isAdminOrEditor && (
                <NavLink to="/clan-settings" className={navLinkClass}>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Quản trị họ</span>
                  {pendingCount > 0 && (
                    <span className="ml-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold border border-white/70">
                      {pendingCount}
                    </span>
                  )}
                </NavLink>
              )}
            </nav>
          </div>

          {/* Khu vực Tài khoản đang đăng nhập + Nút Đăng xuất */}
          <div className="flex items-center gap-2.5 shrink-0">
            {currentUser && (
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-gold/50 text-xs">
                <UserCircle2 className="w-4 h-4 text-gold shrink-0" />
                <span className="font-semibold text-parchment max-w-[120px] truncate">
                  {currentUser.username}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-gold text-wood font-bold text-[10px]">
                  {ROLE_LABELS[currentUser.role] || currentUser.role}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-xs sm:text-sm font-medium border border-gold/40"
            >
              <LogOut className="w-4 h-4 text-gold" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full p-4 md:p-6">
        <Outlet />
      </main>

      <footer className="py-4 text-center text-xs text-wood/60 border-t border-gold/30">
        &copy; {new Date().getFullYear()} Nền tảng Số hóa Gia Phả Dòng Họ.
      </footer>
    </div>
  );
  
}