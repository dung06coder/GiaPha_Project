import { Link } from 'react-router-dom';
import { ArrowLeft, BookHeart, ShieldCheck, LogIn, PlusCircle } from 'lucide-react';
import FamilyTreePage from './FamilyTreePage';

export default function DemoTreePage() {
  const isLoggedIn = Boolean(localStorage.getItem('access_token'));

  return (
    <div className="min-h-screen bg-parchment font-sans text-stone-800 flex flex-col">
      {/* Header công khai cho Chế độ Demo */}
      <header className="bg-crimson text-parchment shadow-md border-b-4 border-gold sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs sm:text-sm font-medium transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-gold" />
              <span>Trang chủ</span>
            </Link>

            <div className="hidden sm:flex items-center gap-2 min-w-0">
              <BookHeart className="w-5 h-5 text-gold shrink-0" />
              <span className="font-serif font-bold text-base md:text-lg truncate">
                Trải Nghiệm Phả Đồ Mẫu
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={isLoggedIn ? '/tree' : '/register?intent=create'}
              className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-gold/60 text-xs font-semibold transition-colors"
            >
              <PlusCircle className="w-4 h-4 text-gold" />
              <span>Dựng gia phả dòng họ</span>
            </Link>

            <Link
              to={isLoggedIn ? '/tree' : '/login'}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gold hover:bg-amber-300 text-wood font-bold text-xs sm:text-sm shadow-sm transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>{isLoggedIn ? 'Về Gia Phả Của Tôi' : 'Đăng nhập'}</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Nội dung chính */}
      <main className="flex-1 max-w-7xl mx-auto w-full p-4 md:p-6 space-y-4">
        {/* Banner giới thiệu Chế độ Demo & Quyền riêng tư */}
        <div className="bg-amber-50 border border-gold rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-wood">
            <ShieldCheck className="w-5 h-5 text-crimson shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-crimson">
                Bạn đang xem bản Trải nghiệm Phả đồ Mẫu (Chế độ Chỉ đọc — Không cần đăng nhập)
              </p>
              <p className="text-xs text-stone-600 mt-0.5">
                Dữ liệu gồm 4 thế hệ mẫu có Chi/Phái và hôn nhân đa thê. Theo quy tắc bảo mật,
                ngày sinh và tiểu sử của thành viên còn sống được tự động ẩn với Khách (Guest).
              </p>
            </div>
          </div>

          <Link
            to={isLoggedIn ? '/tree' : '/register?intent=create'}
            className="inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-crimson hover:bg-crimson/90 text-white text-xs font-semibold shrink-0 transition-colors"
          >
            Bắt đầu tạo gia phả riêng
          </Link>
        </div>

        {/* Nhúng lại toàn bộ lõi Phả đồ với cờ isDemo */}
        <FamilyTreePage isDemo />
      </main>

      <footer className="py-4 text-center text-xs text-wood/60 border-t border-gold/30">
        &copy; {new Date().getFullYear()} Nền tảng Số hóa Gia Phả Dòng Họ — Chế độ Trải nghiệm Mẫu.
      </footer>
    </div>
  );    
}