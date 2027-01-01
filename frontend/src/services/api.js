import axios from 'axios';

const DEFAULT_API_BASE_URL = import.meta.env.DEV
  ? 'http://127.0.0.1:8000/api'
  : 'https://folioverse-api.onrender.com/api';

let rawBase = (import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL).trim();
// Strip trailing slashes
rawBase = rawBase.replace(/\/+$/, '');
// Ensure the base URL correctly points to the /api namespace
const API_BASE_URL = rawBase.endsWith('/api') ? rawBase : `${rawBase}/api`;

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to attach Token authentication
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('folioverse_token');
    if (token) {
      config.headers.Authorization = `Token ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

const RETRYABLE_STATUSES = new Set([502, 503, 504]);
const MAX_GET_RETRIES = 2;

// Response interceptor with automatic cold-start retry for idempotent GET requests
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;
    const method = (config?.method || '').toLowerCase();
    const status = error.response?.status;
    const isRetryable =
      !error.response || error.code === 'ECONNABORTED' || RETRYABLE_STATUSES.has(status);

    if (config && method === 'get' && isRetryable) {
      config._retryCount = (config._retryCount || 0) + 1;
      if (config._retryCount <= MAX_GET_RETRIES) {
        const delayMs = config._retryCount * 2000;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        return api(config);
      }
    }

    if (error.response && error.response.status === 429) {
      const detail = error.response.data?.detail || 'Request was throttled. Expected available in a few seconds.';
      console.warn('API Throttled:', detail);
    }
    return Promise.reject(error);
  }
);

// API methods
export const authService = {
  register: (data) => api.post('/register/', data),
  login: (data) => api.post('/login/', data),
  getProfile: () => api.get('/user/'),
  logout: () => api.post('/logout/'),
};

export const bookService = {
  // GET /api/books/ with pagination, filtering, searching, ordering
  getBooks: (params = {}) => api.get('/books/', { params }),
  // GET /api/books/<id>/
  getBook: (id) => api.get(`/books/${id}/`),
  // POST /api/books/
  createBook: (data) => api.post('/books/', data),
  // PUT /api/books/<id>/
  updateBook: (id, data) => api.put(`/books/${id}/`, data),
  // PATCH /api/books/<id>/
  patchBook: (id, data) => api.patch(`/books/${id}/`, data),
  // POST /api/books/<id>/buy/
  buyBook: (id, data = {}) => api.post(`/books/${id}/buy/`, data),
  // GET /api/books/taxonomy/
  getTaxonomy: () => api.get('/books/taxonomy/'),
  // Check API health
  checkHealth: () => api.get('/health/'),
  // Seed Database (No paid shell needed)
  seedDatabase: () => api.post('/seed-database/'),
};

export const orderService = {
  createOrder: (data) => api.post('/orders/', data),
  getOrders: (params = {}) => api.get('/orders/', { params }),
  getOrder: (id) => api.get(`/orders/${id}/`),
  getBuyerSummary: (params = {}) => api.get('/orders/buyer-summary/', { params }),
  // Seller Portal API methods
  getSellerSummary: (params = {}) => api.get('/orders/seller-summary/', { params }),
  // Administrator Analytics & Governance
  getAdminSummary: (params = {}) => api.get('/orders/admin-summary/', { params }),
  getPendingCount: () => api.get('/orders/pending-count/'),
  updateOrderStatus: (id, data) => api.post(`/orders/${id}/update-status/`, data),
  // MFS Manual Send Money Gateway Suite
  gatewayInitiate: (data) => api.post('/orders/gateway-initiate/', data),
  gatewaySubmitPayment: (data) => api.post('/orders/gateway-submit-payment/', data),
  gatewayCancel: (data) => api.post('/orders/gateway-cancel/', data),
};

export const contactService = {
  sendInquiry: (data) => api.post('/contact/', data),
  getInquiries: () => api.get('/contact/'),
};

export default api;

