import type { ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import MainLayout from './components/MainLayout';
import LandingPage from './pages/LandingPage';
import DemoTreePage from './pages/DemoTreePage';
import LoginPage from './pages/LoginPage';
import MembersPage from './pages/MembersPage';
import FamilyTreePage from './pages/FamilyTreePage';
import RelationshipPage from './pages/RelationshipPage';
import EventsHistoryPage from './pages/EventsHistoryPage';

const ProtectedRoute = ({ children }: { children: ReactNode }) => {
  const token = localStorage.getItem('access_token');
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Nhóm Public Routes: Ai cũng truy cập được không cần đăng nhập */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/demo" element={<DemoTreePage />} />
        <Route path="/login" element={<LoginPage />} />

        {/* Nhóm Protected Routes: Bắt buộc có JWT token hợp lệ */}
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
        </Route>

        {/* Đường dẫn lạ quay về Trang giới thiệu */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;