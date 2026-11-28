export const API_BASE_URL = (
    import.meta.env.VITE_API_URL ||
    (import.meta.env.DEV
        ? 'http://127.0.0.1:8000/api'
        : 'https://aab-e-noor-water-sale.onrender.com/api')
).replace(/\/+$/, '');

export function getStorageUrl(path) {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) {
        return path;
    }

    const baseUrl = API_BASE_URL.replace(/\/api\/?$/, '');
    const cleanPath = path.startsWith('/') ? path.slice(1) : path;
    return `${baseUrl}/storage/${cleanPath}`;
}

export async function apiRequest(endpoint, options = {}) {
    const token = localStorage.getItem('auth_token');
    const isFormData = options.body instanceof FormData;

    const headers = {
        Accept: 'application/json',
        ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
        ...(options.headers || {}),
    };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers,
    });

    const text = await response.text();
    let data;

    try {
        data = text ? JSON.parse(text) : {};
    } catch (error) {
        console.error('Non-JSON API response:', text);
        throw new Error(
            `Server returned invalid JSON (${response.status}). Check Laravel backend.`
        );
    }

    if (!response.ok) {
        if (response.status === 401) {
            localStorage.removeItem('auth_token');
            localStorage.removeItem('auth_user');
            window.dispatchEvent(new CustomEvent('auth:expired'));
        }

        throw new Error(
            data.message || data.error || `API request failed (${response.status})`
        );
    }

    return data;
}

export async function login(login, password) {
    const cleanLogin = (login || '').trim();
    const cleanPass = (password || '').trim();

    const data = await apiRequest('/login', {
        method: 'POST',
        body: JSON.stringify({
            login: cleanLogin,
            password: cleanPass,
        }),
    });

    if (data.success && data.data?.token) {
        localStorage.setItem('auth_token', data.data.token);
        localStorage.setItem('auth_user', JSON.stringify(data.data.user));
    }

    return data;
}

export async function logout() {
    try {
        await apiRequest('/logout', {
            method: 'POST',
        });
    } catch {
        // Keep local logout resilient, but never fake backend success.
    } finally {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_user');
    }
}

export async function getCustomers() {
    return await apiRequest('/customers');
}

export async function getCurrentUser() {
    const data = await apiRequest('/user');
    if (data.success && data.data) {
        localStorage.setItem('auth_user', JSON.stringify(data.data));
        return data.data;
    }
    throw new Error(data.message || 'Unable to validate session');
}
