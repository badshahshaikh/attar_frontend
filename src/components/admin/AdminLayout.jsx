import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate, Outlet } from 'react-router-dom';
import {
    Boxes,
    FolderTree,
    LayoutDashboard,
    LogOut,
    Menu,
    Package,
    RotateCcw,
    Search,
    Settings2,
    ShoppingCart,
    Tag,
    Users,
    X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ToastProvider } from './ToastContext';
import './admin.css';

const MOBILE_BREAKPOINT = 700;

// Single source of truth for admin navigation.
// Add or reorder screens here instead of editing the sidebar markup.
const NAV_ITEMS = [
    { label: 'Dashboard', path: '/admin', icon: LayoutDashboard, group: 'Overview' },
    { label: 'Products', path: '/admin/products', icon: Package, group: 'Catalog' },
    { label: 'Bulk Products', path: '/admin/products/bulk', icon: Boxes, group: 'Catalog' },
    { label: 'Brands', path: '/admin/brands', icon: Tag, group: 'Catalog' },
    { label: 'Categories', path: '/admin/categories', icon: FolderTree, group: 'Catalog' },
    { label: 'Orders', path: '/admin/orders', icon: ShoppingCart, group: 'Sales' },
    { label: 'Customers', path: '/admin/customers', icon: Users, group: 'Sales' },
    { label: 'Returns', path: '/admin/returns', icon: RotateCcw, group: 'Sales' },
    { label: 'Footer Settings', path: '/admin/footer-settings', icon: Settings2, group: 'Website' },
    { label: 'SEO Settings', path: '/admin/seo', icon: Search, group: 'Website' },
];

const NAV_GROUPS = NAV_ITEMS.reduce((groups, item) => {
    let group = groups.find((entry) => entry.name === item.group);

    if (!group) {
        group = { name: item.group, items: [] };
        groups.push(group);
    }

    group.items.push(item);
    return groups;
}, []);

export default function AdminLayout() {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [drawerOpen, setDrawerOpen] = useState(false);
    const toggleRef = useRef(null);
    const closeRef = useRef(null);
    const wasOpenRef = useRef(false);

    const closeDrawer = useCallback(() => setDrawerOpen(false), []);
    const toggleDrawer = useCallback(() => setDrawerOpen((prev) => !prev), []);

    const handleLogout = async () => {
        await logout();
        navigate('/admin/login');
    };

    // Close the drawer whenever the route changes, including browser back/forward.
    useEffect(() => {
        setDrawerOpen(false);
    }, [location.pathname]);

    // Close the drawer when resizing back to desktop so the sidebar is never
    // stuck open on large viewports.
    useEffect(() => {
        const handleResize = () => {
            if (window.innerWidth > MOBILE_BREAKPOINT) setDrawerOpen(false);
        };

        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    // Lock background scrolling and support Escape while the mobile drawer is open.
    useEffect(() => {
        if (!drawerOpen) return undefined;

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') setDrawerOpen(false);
        };

        document.addEventListener('keydown', handleKeyDown);
        document.body.style.overflow = 'hidden';
        document.documentElement.style.overflow = 'hidden';

        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = '';
            document.documentElement.style.overflow = '';
        };
    }, [drawerOpen]);

    // Move focus into the drawer on open and back to the toggle on close.
    useEffect(() => {
        if (drawerOpen) {
            wasOpenRef.current = true;
            closeRef.current?.focus();
        } else if (wasOpenRef.current) {
            wasOpenRef.current = false;
            toggleRef.current?.focus();
        }
    }, [drawerOpen]);

    const displayName = user?.username || user?.name || user?.email || 'Admin';
    const initial = displayName.trim().charAt(0).toUpperCase() || 'A';
    const roleLabel = user?.role
        ? user.role.charAt(0).toUpperCase() + user.role.slice(1)
        : 'Administrator';

    return (
        <ToastProvider>
        <div className="admin-shell">
            <main className="admin-main">
                <div className="admin-topbar">
                    <button
                        ref={toggleRef}
                        type="button"
                        className="admin-menu-toggle"
                        onClick={toggleDrawer}
                        aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
                        aria-expanded={drawerOpen}
                        aria-controls="admin-sidebar"
                    >
                        {drawerOpen ? (
                            <X size={20} strokeWidth={2} aria-hidden="true" />
                        ) : (
                            <Menu size={20} strokeWidth={2} aria-hidden="true" />
                        )}
                    </button>
                </div>

                <Outlet />
            </main>

            {drawerOpen && (
                <button
                    type="button"
                    className="admin-drawer-backdrop"
                    aria-label="Close navigation menu"
                    onClick={closeDrawer}
                />
            )}

            <aside
                id="admin-sidebar"
                className={`admin-sidebar${drawerOpen ? ' admin-sidebar--open' : ''}`}
                aria-label="Admin sidebar"
            >
                <button
                    ref={closeRef}
                    type="button"
                    className="admin-drawer-close"
                    onClick={closeDrawer}
                    aria-label="Close navigation menu"
                >
                    <X size={18} strokeWidth={2} aria-hidden="true" />
                </button>

                <Link to="/admin" className="admin-brand" onClick={closeDrawer}>
                    <span className="admin-brand-name">MS Fragrance</span>
                    <span className="admin-brand-label">Admin</span>
                </Link>

                <nav className="admin-nav" aria-label="Admin navigation">
                    {NAV_GROUPS.map((group) => (
                        <div className="admin-nav-group" key={group.name}>
                            <p className="admin-nav-group-label">{group.name}</p>

                            {group.items.map(({ label, path, icon: Icon }) => (
                                <NavLink
                                    key={path}
                                    to={path}
                                    end
                                    onClick={closeDrawer}
                                    className={({ isActive }) => `admin-nav-link${isActive ? ' active' : ''}`}
                                >
                                    <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                                    <span>{label}</span>
                                </NavLink>
                            ))}
                        </div>
                    ))}
                </nav>

                <div className="admin-sidebar-footer">
                    <div className="admin-user-card">
                        <span className="admin-avatar" aria-hidden="true">{initial}</span>
                        <div className="admin-user-meta">
                            <div className="admin-user-name">{displayName}</div>
                            <div className="admin-user-role">{roleLabel}</div>
                        </div>
                    </div>

                    <button
                        type="button"
                        className="admin-logout-btn"
                        onClick={handleLogout}
                        aria-label="Log out of admin"
                    >
                        <LogOut size={16} strokeWidth={1.8} aria-hidden="true" />
                        <span>Log out</span>
                    </button>
                </div>
            </aside>
        </div>
        </ToastProvider>
    );
}
