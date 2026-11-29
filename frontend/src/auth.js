import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { api, getToken, setToken } from "./api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(Boolean(getToken()));

    const refresh = useCallback(async () => {
        if (!getToken()) {
            setUser(null);
            setLoading(false);
            return null;
        }
        try {
            const res = await api.get("/auth/me");
            setUser(res.data.user);
            return res.data.user;
        } catch (err) {
            setToken(null);
            setUser(null);
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        refresh();
    }, [refresh]);

    const signIn = (token, nextUser) => {
        setToken(token);
        setUser(nextUser);
    };

    const signOut = () => {
        setToken(null);
        setUser(null);
    };

    return <AuthContext.Provider value={{ user, setUser, loading, refresh, signIn, signOut }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export const homeFor = (user) => (user?.role === "admin" ? "/admin" : user?.role === "seller" ? "/selllogin/dashboard" : "/properties");

export function RequireAuth({ roles, children }) {
    const { user, loading } = useAuth();
    const location = useLocation();
    if (loading) return <div className="container py-5 text-center text-muted">Loading...</div>;
    if (!user) return <Navigate to="/buyerlogin" replace state={{ from: location.pathname }} />;
    if (roles && !roles.includes(user.role)) {
        return (
            <div className="container py-5">
                <div className="alert alert-warning">This page is only for {roles.join(" / ")} accounts.</div>
            </div>
        );
    }
    return children;
}
