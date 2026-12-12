import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  BookHeart,
  GitFork,
  ArrowLeftRight,
  Calendar,
  ShieldCheck,
  Sparkles,
  LogIn,
  LogOut,
  Eye,
  PlusCircle,
  KeyRound,
  UserCheck,
  UserX,
  ArrowRight,
  UserCircle2,
} from 'lucide-react';
import { ROLE_LABELS, useCurrentUser } from '../hooks/useCurrentUser';

export default function LandingPage() {
  const queryClient = useQueryClient();
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() =>
    Boolean(localStorage.getItem('access_token'))
  );
  const { data: currentUser } = useCurrentUser(isLoggedIn);

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    queryClient.clear();
    setIsLoggedIn(false);
  };

  return (
    <div className="min-h-screen bg-parchment font-sans text-stone-800 flex flex-col">
      {/* Thanh điều hướng công khai */}
      <header className="bg-crimson text-parchment shadow-md border-b-4 border-gold sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 min-h-16 py-2 flex flex-wrap items-center justify-between gap-3">
          <Link to="/" className="flex items-center space-x-3">
            <BookHeart className="w-7 h-7 text-gold" />
            <div>
              <span className="text-lg md:text-xl font-serif font-bold tracking-wide block leading-tight">
                Gia Phả Dòng Họ
              </span>
              <span className="text-[11px] text-gold/90 hidden sm:block">
                Nền tảng Số hóa Phả hệ Đa Dòng Họ
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            <Link
              to="/demo"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-parchment/95 hover:bg-white/10 transition-colors"
            >
              <Eye className="w-4 h-4 text-gold" />
              <span>Phả đồ mẫu</span>
            </Link>

            {isLoggedIn ? (
              <>
                {currentUser && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-gold/50 text-xs">
                    <UserCircle2 className="w-4 h-4 text-gold" />
                    <span className="font-semibold">{currentUser.username}</span>
                    <span className="px-1.5 py-0.5 rounded bg-gold text-wood font-bold text-[10px]">
                      {ROLE_LABELS[currentUser.role] || currentUser.role}
                    </span>
                  </div>
                )}

                <Link
                  to="/tree"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gold text-wood font-bold text-xs sm:text-sm shadow-sm hover:bg-amber-300 transition-colors"
                >
                  <GitFork className="w-4 h-4" />
                  <span>Vào Gia Phả Của Tôi</span>
                </Link>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-gold/40 text-xs sm:text-sm font-medium transition-colors"
                >
                  <LogOut className="w-4 h-4 text-gold" />
                  <span>Đăng xuất</span>
                </button>
              </>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gold text-wood font-bold text-sm shadow-sm hover:bg-amber-300 transition-colors"
              >
                <LogIn className="w-4 h-4" />
                <span>Đăng nhập</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Khối Hero trung tâm mang phong cách Sắc phong */}
      <section className="relative overflow-hidden border-b border-gold/40 bg-gradient-to-b from-amber-50/70 via-parchment to-parchment">
        <div className="max-w-6xl mx-auto px-4 py-14 md:py-20 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white border border-gold/70 shadow-sm text-xs font-semibold text-wood mb-6">
            <Sparkles className="w-3.5 h-3.5 text-crimson" />
            <span>Lưu giữ cội nguồn — Kết nối muôn đời con cháu</span>
          </div>

          <h1 className="text-3xl sm:text-4xl md:text-5xl font-serif font-bold text-crimson leading-tight max-w-4xl mx-auto">
            Số Hóa Cây Gia Phả Dòng Họ
            <span className="block text-wood mt-2 text-2xl sm:text-3xl md:text-4xl">
              Trang Trọng • Trực Quan • Bảo Mật Tuyệt Đối
            </span>
          </h1>

          <p className="mt-5 text-sm sm:text-base text-stone-600 max-w-2xl mx-auto leading-relaxed">
            &ldquo;Cây có cội mới trổ cành xanh lá — Nước có nguồn mới bể rộng sông sâu.&rdquo;
            <span className="block mt-2">
              Xây dựng phả đồ tương tác đa thế hệ, tự động tra cứu cách xưng hô theo vai vế
              nhánh trưởng – nhánh thứ và quy đổi lịch cúng giỗ Âm – Dương cho riêng dòng họ bạn.
            </span>
          </p>

          {/* 3 Nút CTA cốt lõi của Task 5.3 */}
          <div className="mt-9 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3.5 max-w-3xl mx-auto">
            <Link
              to={isLoggedIn ? '/tree' : '/register?intent=create'}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-crimson hover:bg-crimson/90 text-white font-semibold text-sm shadow-md border-2 border-gold/80 transition-all"
            >
              <PlusCircle className="w-5 h-5 text-gold shrink-0" />
              <span>Dựng gia phả dòng họ</span>
            </Link>

            <Link
              to={isLoggedIn ? '/tree' : '/login'}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-white hover:bg-amber-50 text-crimson font-semibold text-sm shadow-sm border-2 border-crimson/70 transition-all"
            >
              <LogIn className="w-5 h-5 shrink-0" />
              <span>Xem gia phả dòng họ mình</span>
            </Link>

            <Link
              to="/demo"
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-amber-100/90 hover:bg-amber-200/80 text-wood font-bold text-sm shadow-sm border-2 border-gold transition-all"
            >
              <Eye className="w-5 h-5 text-crimson shrink-0" />
              <span>Trải nghiệm Gia phả mẫu</span>
            </Link>
          </div>

          <p className="mt-4 text-xs text-stone-500">
            Không cần tạo tài khoản để xem thử Phả đồ 4 đời của Dòng họ Nguyễn (Gia phả Mẫu).
          </p>
        </div>
      </section>

      {/* Khối Tính năng cốt lõi */}
      <section className="max-w-7xl mx-auto w-full px-4 py-14">
        <div className="text-center mb-10">
          <h2 className="text-2xl md:text-3xl font-serif font-bold text-wood">
            Trọn Bộ Tiện Ích Cho Mọi Dòng Họ Việt Nam
          </h2>
          <p className="text-sm text-stone-500 mt-2">
            Thiết kế riêng cho đặc thù gia phả Việt: Chi/Phái, Đa thê, Xưng hô vai vế và Ngày giỗ Âm lịch
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white rounded-xl p-6 border border-gold/50 shadow-sm hover:shadow-md transition-shadow">
            <div className="w-12 h-12 rounded-xl bg-crimson/10 border border-gold/50 flex items-center justify-center mb-4">
              <GitFork className="w-6 h-6 text-crimson" />
            </div>
            <h3 className="font-serif text-lg font-bold text-wood mb-2">
              Phả Đồ Tương Tác Đa Thế Hệ
            </h3>
            <p className="text-sm text-stone-600 leading-relaxed">
              Sơ đồ cây tự động phân tầng các đời, phân biệt rõ đường nối huyết thống và hôn nhân,
              tìm kiếm focus camera mượt mà và lọc nhanh theo từng Chi hoặc Cây cận huyết 3 đời.
            </p>
          </div>

          <div className="bg-white rounded-xl p-6 border border-gold/50 shadow-sm hover:shadow-md transition-shadow">
            <div className="w-12 h-12 rounded-xl bg-crimson/10 border border-gold/50 flex items-center justify-center mb-4">
              <ArrowLeftRight className="w-6 h-6 text-crimson" />
            </div>
            <h3 className="font-serif text-lg font-bold text-wood mb-2">
              Tra Cứu Xưng Hô Theo Vai Vế
            </h3>
            <p className="text-sm text-stone-600 leading-relaxed">
              Thuật toán truy vết Tổ tiên chung gần nhất (LCA) tự động phân biệt nhánh trưởng –
              nhánh thứ, giúp thế hệ trẻ biết chính xác cách gọi Bác, Chú, Cô, Anh/Chị/Em họ hai chiều.
            </p>
          </div>

          <div className="bg-white rounded-xl p-6 border border-gold/50 shadow-sm hover:shadow-md transition-shadow">
            <div className="w-12 h-12 rounded-xl bg-crimson/10 border border-gold/50 flex items-center justify-center mb-4">
              <Calendar className="w-6 h-6 text-crimson" />
            </div>
            <h3 className="font-serif text-lg font-bold text-wood mb-2">
              Lịch Cúng Giỗ Âm – Dương &amp; Phả Ký
            </h3>
            <p className="text-sm text-stone-600 leading-relaxed">
              Tự động quy đổi ngày giỗ Âm lịch sang ngày Dương lịch hàng năm kèm đếm ngược số ngày
              sắp tới, kết hợp lưu trữ Phả ký, Tộc ước và sự kiện họp họ thường niên.
            </p>
          </div>
        </div>
      </section>

      {/* Khối Kiến trúc Đa Dòng Họ & 3 Lớp Bảo vệ */}
      <section className="bg-white border-y border-gold/40 py-14">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-crimson/10 border border-gold/50 shrink-0">
                <ShieldCheck className="w-7 h-7 text-crimson" />
              </div>
              <div>
                <h2 className="text-2xl font-serif font-bold text-wood">
                  Không Gian Riêng Tư &amp; 3 Lớp Bảo Vệ Gia Phả
                </h2>
                <p className="text-sm text-stone-500 mt-1">
                  Dữ liệu mỗi dòng họ được cô lập hoàn toàn; bảo vệ tối đa thông tin cá nhân của người còn sống.
                </p>
              </div>
            </div>

            <Link
              to="/demo"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-crimson hover:underline shrink-0"
            >
              <span>Xem thử ngay trên Phả đồ mẫu</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="p-5 rounded-xl bg-parchment border border-gold/50">
              <div className="flex items-center gap-2 text-crimson font-bold text-sm mb-2">
                <KeyRound className="w-4 h-4" />
                <span>Lớp 1: Đổi Mã Mời Tức Thì</span>
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">
                Mỗi dòng họ có Mã gia phả riêng. Khi nghi ngờ lộ mã ra ngoài, Trưởng tộc có thể tạo
                mã mời mới chỉ bằng 1 chạm — mã cũ lập tức hết hiệu lực.
              </p>
            </div>

            <div className="p-5 rounded-xl bg-parchment border border-gold/50">
              <div className="flex items-center gap-2 text-crimson font-bold text-sm mb-2">
                <UserCheck className="w-4 h-4" />
                <span>Lớp 2: Duyệt Xác Minh Huyết Thống</span>
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">
                Người mới nhập mã cần để lại lời nhắn xác minh (VD: &ldquo;Cháu nội ông Ba Chi 2&rdquo;)
                để Hội đồng Gia tộc hoặc Trưởng chi duyệt trước khi xem phả đồ thật.
              </p>
            </div>

            <div className="p-5 rounded-xl bg-parchment border border-gold/50">
              <div className="flex items-center gap-2 text-crimson font-bold text-sm mb-2">
                <UserX className="w-4 h-4" />
                <span>Lớp 3: Phân Quyền &amp; Gỡ Truy Cập</span>
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">
                Phân quyền chặt theo Chi/Phái cho Trưởng chi (Editor) và cho phép Trưởng tộc gỡ
                quyền truy cập ngay lập tức nếu phát hiện tài khoản lạ.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer truyền thống */}
      <footer className="mt-auto py-6 text-center text-xs text-wood/70 bg-parchment">
        <p className="font-serif font-semibold text-wood text-sm mb-1">
          Nền tảng Số hóa Gia Phả Dòng Họ
        </p>
        <p>&copy; {new Date().getFullYear()} GiaPha_Project — Gìn giữ cội nguồn cho thế hệ mai sau.</p>
      </footer>
    </div>
  );
}