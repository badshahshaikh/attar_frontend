import React, { createContext, useContext, useState, useEffect } from 'react';
import { API_URL } from '../config/api';
import { idbAuth } from '../utils/idbAuth';

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    const checkAuth = async () => {
        try {
            const response = await fetch(`${API_URL}/api/auth/me`, {
                credentials: 'include'
            });
            if (response.ok) {
                const data = await response.json();
                if (data.authenticated) {
                    setUser(data.user);
                    await idbAuth.setUser('admin', data.user);
                } else {
                    setUser(null);
                }
            } else {
                // Cookie-based check failed (e.g. cookie blocked on iPhone).
                // Fall back to the IndexedDB-mirrored session so a refresh does
                // not kick the admin back to the login screen.
                const restored = await idbAuth.getUser('admin');
                if (restored) {
                    setUser(restored);
                } else {
                    setUser(null);
                }
            }
        } catch (error) {
            const restored = await idbAuth.getUser('admin');
            if (restored) {
                setUser(restored);
            } else {
                setUser(null);
            }
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        checkAuth();
    }, []);

    const login = async (username, password) => {
        const response = await fetch(`${API_URL}/api/auth/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, password }),
            credentials: 'include'
        });

        const data = await response.json();
        if (response.ok && data.success) {
            setUser(data.user);
            await idbAuth.setUser('admin', data.user);
            return { success: true };
        } else {
            return { success: false, message: data.message || 'Login failed' };
        }
    };

    const logout = async () => {
        try {
            await fetch(`${API_URL}/api/auth/logout`, {
                method: 'POST',
                credentials: 'include'
            });
            setUser(null);
        } catch (error) {
            console.error('Logout error:', error);
        } finally {
            await idbAuth.clearUser('admin');
        }
    };

    return (
        <AuthContext.Provider value={{ user, login, logout, loading }}>
            {children}
        </AuthContext.Provider>
    );
};
