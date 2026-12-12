import axios from 'axios';

// Đọc URL của Backend từ file .env (đã tạo ở Task 3.1)
const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api/v1';

const axiosClient = axios.create({
  baseURL,
  headers: {
    'Content-Type': 'application/json',
  },
});

const PUBLIC_PATHS = ['/', '/demo', '/login', '/register', '/join'];


// Interceptor Request: Chỉ đính kèm JWT cho request thật, bỏ qua khi gọi chế độ Demo
axiosClient.interceptors.request.use(
  (config) => {
    const requestUrl = config.url || '';
    const isDemoRequest =
      requestUrl.includes('demo=true') ||
      Boolean(config.params && (config.params as Record<string, unknown>).demo === true);

    const token = localStorage.getItem('access_token');
    if (token && !isDemoRequest) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Interceptor Response: Xử lý khi Token hết hạn (401) nhưng không phá trang công khai
axiosClient.interceptors.response.use(
 (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      localStorage.removeItem('access_token');
      localStorage.removeItem('refresh_token');

      const currentPath = window.location.pathname;
      const isOnPublicPath = PUBLIC_PATHS.includes(currentPath);
      if (!isOnPublicPath) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default axiosClient;