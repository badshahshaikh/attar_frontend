import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

import {
    registerCustomer,
    loginCustomer,
    fetchCustomer,
    logoutCustomer,
    updateCustomerProfile,
    changeCustomerPassword,
} from '../services/customerService';
import { idbAuth } from '../utils/idbAuth';

const CustomerAuthContext = createContext();

export const useCustomerAuth = () => useContext(CustomerAuthContext);

/**
 * CustomerAuthProvider — storefront account state.
 *
 * Deliberately separate from AuthContext (admin): the two sessions live in
 * different cookies, so signing in as a customer never disturbs an admin
 * session and vice versa.
 *
 * Sessions are cookie-backed (httpOnly customer_jwt). Because iPhone/Safari
 * can drop third-party/SameSite cookies (ITP, cross-domain frontend↔API), a
 * mirror of the logged-in user is kept in IndexedDB so a refresh does not kick
 * the customer back to the login screen when the cookie is unavailable. The
 * IndexedDB copy is a soft restore: API calls still need the cookie.
 */
export const CustomerAuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    const refresh = useCallback(async () => {
        try {
            setUser(await fetchCustomer());
        } catch {
            // Cookie-based check failed (e.g. cookie blocked on iPhone). Fall
            // back to the IndexedDB-mirrored session so the user is not sent
            // back to the login screen on refresh.
            const restored = await idbAuth.getUser('customer');
            if (restored) {
                setUser(restored);
            } else {
                setUser(null);
            }
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        refresh();
    }, [refresh]);

    const register = async (payload) => {
        const created = await registerCustomer(payload);
        setUser(created);
        await idbAuth.setUser('customer', created);
    };

    const login = async (email, password) => {
        const loggedIn = await loginCustomer(email, password);
        setUser(loggedIn);
        await idbAuth.setUser('customer', loggedIn);
        return loggedIn;
    };

    const logout = async () => {
        try {
            await logoutCustomer();
        } finally {
            setUser(null);
            await idbAuth.clearUser('customer');
        }
    };

    const updateProfile = async (payload) => {
        const updated = await updateCustomerProfile(payload);
        setUser(updated);
        return updated;
    };

    const changePassword = async (currentPassword, newPassword) => {
        await changeCustomerPassword(currentPassword, newPassword);
        // The server clears the session cookie after a password change.
        setUser(null);
    };

    return (
        <CustomerAuthContext.Provider
            value={{ user, loading, register, login, logout, updateProfile, changePassword }}
        >
            {children}
        </CustomerAuthContext.Provider>
    );
};