import type { ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useSearchParams } from 'react-router-dom';
import MainLayout from './components/MainLayout';
import LandingPage from './pages/LandingPage';
import DemoTreePage from './pages/DemoTreePage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import OnboardingPage from './pages/OnboardingPage';
import PendingApprovalPage from './pages/PendingApprovalPage';
import MembersPage from './pages/MembersPage';
import FamilyTreePage from './pages/FamilyTreePage';
import RelationshipPage from './pages/RelationshipPage';
import EventsHistoryPage from './pages/EventsHistoryPage';
import ClanSettingsPage from './pages/ClanSettingsPage';
import { useCurrentUser } from './hooks/useCurrentUser';

/** Chỉ yêu cầu đã đăng nhập (dùng cho /onboarding và /pending-approval) */
const AuthOnlyRoute = ({ children }: { children: ReactNode }) => {
  const token = localStorage.getItem('access_token');
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

/** Bảo vệ khu vực Phả Đồ chính: Đã đăng nhập + Có dòng họ + Đã được duyệt (APPROVED) */
const ProtectedRoute = ({ children }: { children: ReactNode }) => {
  const token = localStorage.getItem('access_token');
  const { data: currentUser, isLoading, isError } = useCurrentUser(Boolean(token));

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-parchment flex items-center justify-center text-wood text-sm">
        Đang xác thực quyền truy cập dòng họ...
      </div>
    );
  }

  if (isError || !currentUser) {
    return <Navigate to="/login" replace />;
  }

  if (!currentUser.clan) {
    return <Navigate to="/onboarding" replace />;
  }

  if (currentUser.membership_status !== 'APPROVED') {
    return <Navigate to="/pending-approval" replace />;
  }

  return <>{children}</>;
};

/** Xử lý Link mời /join?code=GP-XXXXXX: lưu mã tự động và điều hướng thông minh */
const JoinInviteRedirect = () => {
  const [searchParams] = useSearchParams();
  const code = (searchParams.get('code') || '').trim().toUpperCase();

  if (code) {
    sessionStorage.setItem('pending_invite_code', code);
  }

  const token = localStorage.getItem('access_token');
  if (token) {
    return (
      <Navigate
        to={code ? `/onboarding?tab=join&code=${encodeURIComponent(code)}` : '/onboarding?tab=join'}
        replace
      />
    );
  }

  return (
    <Navigate
      to={code ? `/register?code=${encodeURIComponent(code)}` : '/register'}
      replace
    />
  );
};

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Nhóm Public Routes */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/demo" element={<DemoTreePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/join" element={<JoinInviteRedirect />} />

        {/* Nhóm Onboarding & Chờ duyệt (chỉ cần có JWT) */}
        <Route
          path="/onboarding"
          element={
            <AuthOnlyRoute>
              <OnboardingPage />
            </AuthOnlyRoute>
          }
        />
        <Route
          path="/pending-approval"
          element={
            <AuthOnlyRoute>
              <PendingApprovalPage />
            </AuthOnlyRoute>
          }
        />

        {/* Nhóm Protected Routes (Phải có dòng họ + APPROVED) */}
        <Route
          element={
            <ProtectedRoute>
              <MainLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/tree" element={<FamilyTreePage />} />
          <Route path="/members" element={<MembersPage />} />
          <Route path="/relationship" element={<RelationshipPage />} />
          <Route path="/events-history" element={<EventsHistoryPage />} />
          <Route path="/tree" element={<FamilyTreePage />} />
          <Route path="/members" element={<MembersPage />} />
          <Route path="/relationship" element={<RelationshipPage />} />
          <Route path="/events-history" element={<EventsHistoryPage />} />
          <Route path="/clan-settings" element={<ClanSettingsPage />} />
        </Route>

        {/* Đường dẫn lạ quay về Trang giới thiệu */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;