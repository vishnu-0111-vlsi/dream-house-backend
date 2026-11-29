import Axios from "axios";

// Empty in development: package.json "proxy" forwards /api and /uploads to the backend on port 4000.
export const API_URL = process.env.REACT_APP_API_URL || "";

const TOKEN_KEY = "dreamhouse_token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => (token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY));

export const api = Axios.create({ baseURL: `${API_URL}/api` });

api.interceptors.request.use((config) => {
    const token = getToken();
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
});

export function errorMessage(err) {
    const data = err?.response?.data;
    if (data?.error) {
        const details = data.details;
        if (details?.matches?.length) return `${data.error}: ${details.matches.map((m) => m.reason).join("; ")}`;
        if (details?.reasons?.length) return `${data.error}: ${details.reasons.join("; ")}`;
        if (details?.bankHolderName) return `${data.error} (bank says "${details.bankHolderName}")`;
        return data.error;
    }
    if (err?.message === "Network Error") return "Can't reach the server. Is `npm run local` running?";
    return err?.message || "Something went wrong";
}

export const photoUrl = (path) => `${API_URL}${path}`;

// For protected files (agreement PDFs, admin document views) that need the Authorization header.
export async function openProtectedFile(path) {
    const res = await api.get(path, { responseType: "blob" });
    const url = URL.createObjectURL(res.data);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function protectedObjectUrl(path) {
    const res = await api.get(path, { responseType: "blob" });
    return URL.createObjectURL(res.data);
}

export const formatINR = (n) => (n == null ? "-" : `₹${Number(n).toLocaleString("en-IN")}`);

export const formatDate = (d) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "-");
