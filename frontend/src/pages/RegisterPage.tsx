import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ScrollText,
  User,
  Mail,
  KeyRound,
  Loader2,
  ArrowLeft,
  Eye,
  UserPlus,
} from 'lucide-react';
import axiosClient from '../api/axiosClient';

interface ApiErrorResponse {
  response?: {
    data?: Record<string, string | string[]>;
  };
}

function extractErrorMessage(err: unknown): string {
  const data = (err as ApiErrorResponse)?.response?.data;
  if (!data) {
    return 'Không thể đăng ký tài khoản. Vui lòng kiểm tra kết nối máy chủ.';
  }
  if (typeof data.detail === 'string') return data.detail;
  if (typeof data.error === 'string') return data.error;

  const firstKey = Object.keys(data)[0];
  if (firstKey) {
    const val = data[firstKey];
    const msg = Array.isArray(val) ? val[0] : val;
    if (firstKey === 'username') return `Tên tài khoản: ${msg}`;
    if (firstKey === 'email') return `Email: ${msg}`;
    if (firstKey === 'password') return `Mật khẩu: ${msg}`;
    return String(msg);
  }
  return 'Thông tin đăng ký chưa hợp lệ. Vui lòng kiểm tra lại.';
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const intent = searchParams.get('intent');
  const codeFromUrl = searchParams.get('code') || '';
  const pendingCode = codeFromUrl || sessionStorage.getItem('pending_invite_code') || '';

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password.length < 6) {
      setError('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp. Vui lòng nhập lại.');
      return;
    }

    setIsLoading(true);
    try {
      const response = await axiosClient.post('/auth/register/', {
        username: username.trim(),
        email: email.trim(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        password,
      });

      localStorage.setItem('access_token', response.data.access);
      localStorage.setItem('refresh_token', response.data.refresh);
      queryClient.setQueryData(['current-user'], response.data.user);

      // Điều hướng thông minh sang Onboarding dựa theo mã mời hoặc ý định ban đầu
      if (pendingCode) {
        navigate(`/onboarding?tab=join&code=${encodeURIComponent(pendingCode)}`, {
          replace: true,
        });
      } else if (intent === 'create') {
        navigate('/onboarding?tab=create', { replace: true });
      } else {
        navigate('/onboarding', { replace: true });
      }
    } catch (err: unknown) {
      setError(extractErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-parchment flex flex-col items-center justify-center p-4 py-8">
      <div className="max-w-lg w-full bg-white rounded-xl shadow-lg overflow-hidden border border-gold/50">
        {/* Header Sắc phong */}
        <div className="bg-crimson p-6 text-center border-b-[6px] border-gold">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-parchment text-crimson mb-2 shadow-inner border-2 border-gold/60">
            <ScrollText className="w-7 h-7" />
          </div>
          <h2 className="text-2xl font-serif font-bold text-parchment">
            Đăng Ký Tài Khoản Gia Phả
          </h2>
          <p className="text-xs sm:text-sm text-gold mt-1 italic">
            {pendingCode
              ? `Bạn đang đăng ký để tham gia dòng họ với mã: ${pendingCode}`
              : intent === 'create'
                ? 'Bước 1/2: Tạo tài khoản Trưởng tộc trước khi khởi tạo dòng họ'
                : 'Tạo tài khoản để dựng gia phả mới hoặc tham gia dòng họ của bạn'}
          </p>
        </div>

        {/* Form đăng ký */}
        <div className="p-6 md:p-8 space-y-5">
          {pendingCode && (
            <div className="p-3 rounded-lg bg-amber-50 border border-gold text-xs text-wood leading-relaxed">
              Mã mời <span className="font-bold text-crimson">{pendingCode}</span> đã được ghi
              nhận tự động. Sau khi đăng ký xong, bạn chỉ cần nhập lời nhắn xác minh huyết thống là
              hoàn tất.
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-50 text-red-700 text-xs sm:text-sm rounded-lg border border-red-200 text-center">
              {error}
            </div>
          )}

          <form onSubmit={handleRegister} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="text-xs font-bold text-wood block">Họ và tên đệm</label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="VD: Nguyễn Văn"
                  className="w-full px-3.5 py-2.5 bg-parchment/60 border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson focus:border-crimson outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-wood block">Tên gọi</label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="VD: Minh"
                  className="w-full px-3.5 py-2.5 bg-parchment/60 border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson focus:border-crimson outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-wood flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-crimson" />
                <span>Tên đăng nhập (không dấu, không khoảng trắng) *</span>
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="VD: nguyenvanminh"
                className="w-full px-3.5 py-2.5 bg-parchment/60 border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson focus:border-crimson outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-wood flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-crimson" />
                <span>Email *</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@example.com"
                className="w-full px-3.5 py-2.5 bg-parchment/60 border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson focus:border-crimson outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="text-xs font-bold text-wood flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-crimson" />
                  <span>Mật khẩu (≥ 6 ký tự) *</span>
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 bg-parchment/60 border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson focus:border-crimson outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-wood flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-crimson" />
                  <span>Xác nhận mật khẩu *</span>
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 bg-parchment/60 border border-stone-300 rounded-lg text-sm focus:ring-2 focus:ring-crimson focus:border-crimson outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-2 bg-crimson hover:bg-crimson/90 text-white font-bold py-3 rounded-lg shadow transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
            >
              {isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  <UserPlus className="w-4 h-4 text-gold" />
                  <span>Tạo Tài Khoản &amp; Tiếp Tục</span>
                </>
              )}
            </button>
          </form>

          <p className="text-center text-xs text-stone-600">
            Đã có tài khoản?{' '}
            <Link
              to={pendingCode ? `/login?code=${encodeURIComponent(pendingCode)}` : '/login'}
              className="font-bold text-crimson hover:underline"
            >
              Đăng nhập ngay
            </Link>
          </p>

          <div className="pt-4 border-t border-stone-100 flex items-center justify-between text-xs">
            <Link
              to="/"
              className="inline-flex items-center gap-1 text-wood hover:text-crimson font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Về Trang chủ</span>
            </Link>

            <Link
              to="/demo"
              className="inline-flex items-center gap-1 text-crimson hover:underline font-semibold"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Xem Phả đồ mẫu</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}