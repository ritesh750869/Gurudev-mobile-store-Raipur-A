import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Info,
  MoreVertical,
  Phone,
  ScrollText,
  Search,
  ShieldCheck,
  Smartphone,
  CalendarCheck,
  Home,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import type { UserProfile } from '../types/store';
import { resolveHeaderDisplayName } from '../utils/bookingLogic';

export type ActiveView = 'home' | 'phones' | 'bookings' | 'about' | 'contact' | 'privacy' | 'terms' | 'admin';

interface HeaderProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  userProfile: UserProfile | null;
  isAdmin: boolean;
  bookingsCount: number;
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
  onOpenSearch: () => void;
  onLogout: () => void;
  onOpenDeleteAccount: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeView,
  onNavigate,
  userProfile,
  isAdmin,
  bookingsCount,
  onOpenAuth,
  onOpenSearch,
  onLogout,
  onOpenDeleteAccount,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const displayUserName = resolveHeaderDisplayName(userProfile, isAdmin);

  const navItems: Array<{
    id: ActiveView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'phones', label: 'Phones', icon: Smartphone },
    { id: 'bookings', label: 'My Bookings', icon: CalendarCheck },
    { id: 'about', label: 'About', icon: Info },
    { id: 'contact', label: 'Contact', icon: Phone },
  ];

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleNav = (view: ActiveView) => {
    onNavigate(view);
    setMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 md:gap-8">
        {/* Zone 1: Store Brand Logo & Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg py-1"
        >
          <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden bg-white ring-1 ring-slate-200/90 shadow-sm shrink-0 flex items-center justify-center">
            <img
              src="/assets/aistudio/Picsart_26-11-30_06-05-58-505_08902bc3.webp"
              alt="Gurudev Mobile Store Logo"
              width={44}
              height={44}
              decoding="async"
              fetchPriority="high"
              className="w-full h-full object-cover object-center scale-[1.46] select-none pointer-events-none"
            />
          </span>
          <span className="font-display font-bold text-base sm:text-lg tracking-tight text-slate-900">
            Gurudev <span className="text-blue-600">Mobile Store</span>
          </span>
        </button>

        {/* Zone 2: Clean Desktop Navigation Links */}
        <nav
          aria-label="Main navigation"
          className="hidden lg:flex items-center gap-6"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-t ${
                  isActive
                    ? 'text-blue-600 border-blue-600 font-semibold'
                    : 'text-slate-600 border-transparent hover:text-blue-600'
                }`}
              >
                {item.label}
                {item.id === 'bookings' && bookingsCount > 0 && (
                  <span className="ml-1.5 text-xs font-mono tabular-nums text-blue-600">
                    ({bookingsCount})
                  </span>
                )}
              </button>
            );
          })}
          {isAdmin && (
            <button
              type="button"
              onClick={() => handleNav('admin')}
              className={`inline-flex items-center gap-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-t ${
                activeView === 'admin'
                  ? 'text-blue-700 border-blue-700 font-semibold'
                  : 'text-slate-700 border-transparent hover:text-blue-700'
              }`}
            >
              <ShieldCheck className="w-4 h-4 text-blue-600" aria-hidden="true" />
              Admin Panel
            </button>
          )}
        </nav>

        {/* Zone 3: Search, Auth Action, and 3-Dot Menu */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search mobile phones"
            className="w-11 h-11 rounded-full border border-slate-200 text-slate-600 hover:text-blue-600 hover:border-blue-200 hover:bg-blue-50/60 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
          </button>

          {userProfile ? (
            <button
              type="button"
              onClick={() => handleNav(isAdmin ? 'admin' : 'bookings')}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-2 rounded-full bg-slate-100 hover:bg-slate-200/70 text-slate-800 text-sm font-medium transition-colors whitespace-nowrap shrink-0 max-w-[180px]"
            >
              <UserIcon className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
              <span className="truncate">{displayUserName}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('signin')}
              className="hidden sm:inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-600"
            >
              Login / Sign Up
            </button>
          )}

          {/* 3-Dot Navigation Menu (All Menu Options + Owner-Only Admin Panel) */}
          <div className="relative" ref={menuContainerRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="Open menu"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="w-11 h-11 rounded-full border border-slate-200 text-slate-700 hover:text-blue-600 hover:border-blue-200 hover:bg-blue-50/60 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <MoreVertical className="w-5 h-5" aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="Store navigation options"
                className="absolute right-0 mt-2 w-60 rounded-2xl bg-white border border-slate-200 shadow-xl py-2 z-50"
              >
                <div className="px-2 space-y-0.5">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => handleNav(item.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium transition-colors flex items-center justify-between gap-2 ${
                          isActive
                            ? 'bg-blue-50 text-blue-700 font-semibold'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Icon className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                          <span>{item.label}</span>
                        </span>
                        {item.id === 'bookings' && bookingsCount > 0 && (
                          <span className="text-xs font-mono tabular-nums text-blue-600 font-semibold">
                            {bookingsCount}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNav('privacy')}
                    className={`w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium transition-colors flex items-center gap-2.5 ${
                      activeView === 'privacy'
                        ? 'bg-blue-50 text-blue-700 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <FileText className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                    <span>Privacy Policy</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNav('terms')}
                    className={`w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium transition-colors flex items-center gap-2.5 ${
                      activeView === 'terms'
                        ? 'bg-blue-50 text-blue-700 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <ScrollText className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                    <span>Terms &amp; Conditions</span>
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleNav('admin')}
                      className={`w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium transition-colors flex items-center gap-2.5 ${
                        activeView === 'admin'
                          ? 'bg-blue-50 text-blue-700 font-semibold'
                          : 'text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                      <span>Admin Panel</span>
                    </button>
                  )}
                </div>

                <div className="mt-2 pt-2 px-3 border-t border-slate-100">
                  {userProfile ? (
                    <div className="space-y-2 py-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {displayUserName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {userProfile.email}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onLogout();
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100 shrink-0"
                        >
                          Sign Out
                        </button>
                      </div>
                      {!isAdmin && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false);
                            onOpenDeleteAccount();
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-red-200/80 bg-white text-red-600 hover:bg-red-50 hover:text-red-700 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Delete Account</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenAuth('signin');
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                    >
                      Login / Sign Up
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
