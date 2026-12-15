'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import styles from './Header.module.css';
import {
  buildNavigationCategories,
  flattenNavigationEntries,
  getStoredUserContext,
  NavUserContext,
} from '@/lib/navigation-menu';

interface HeaderProps {
  user: {
    nama: string;
    username: string;
    foto?: string;
    role: string;
    jabatan?: string;
  };
  onLogout: () => void;
}

export default function Header({ user, onLogout }: HeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [searchQuery, setSearchQuery] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [storedCtx, setStoredCtx] = useState<NavUserContext>({});
  const searchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const syncCtx = () => setStoredCtx(getStoredUserContext());
    syncCtx();
    window.addEventListener('keren_user_updated', syncCtx);
    return () => window.removeEventListener('keren_user_updated', syncCtx);
  }, []);

  // Global Ctrl+K / Cmd+K shortcut to focus search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setShowResults(true);
      } else if (e.key === 'Escape') {
        setShowResults(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close search results when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setShowResults(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const allMenus = useMemo(() => {
    const categories = buildNavigationCategories({
      role: user?.role || storedCtx.role,
      nama: user?.nama || storedCtx.nama,
      jabatan: user?.jabatan || storedCtx.jabatan,
    });
    return flattenNavigationEntries(categories);
  }, [user?.role, user?.nama, user?.jabatan, storedCtx]);

  const trimmedQuery = searchQuery.trim().toLowerCase();

  const filteredMenus = useMemo(() => {
    if (!trimmedQuery) return [];
    return allMenus.filter(
      (menu) =>
        menu.name.toLowerCase().includes(trimmedQuery) ||
        menu.displayName.toLowerCase().includes(trimmedQuery) ||
        menu.categoryTitle.toLowerCase().includes(trimmedQuery) ||
        (menu.description && menu.description.toLowerCase().includes(trimmedQuery))
    );
  }, [allMenus, trimmedQuery]);

  const handleMenuClick = () => {
    setShowResults(false);
    setSearchQuery('');
  };

  // Use first letter of Name (or Username) if no photo
  const initial = user?.nama
    ? user.nama.charAt(0).toUpperCase()
    : user?.username
    ? user.username.charAt(0).toUpperCase()
    : 'U';

  const [internalFoto, setInternalFoto] = useState<string>(user?.foto || '');
  const [useAltUrl, setUseAltUrl] = useState(false);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    if (user?.foto) {
      setInternalFoto(user.foto);
      setImageError(false);
      setUseAltUrl(false);
    } else if (user?.username || user?.nama) {
      fetch(
        `/api/user/sync?username=${encodeURIComponent(
          user.username || ''
        )}&nama=${encodeURIComponent(user.nama || '')}`
      )
        .then((res) => res.json())
        .then((resData) => {
          if (resData.success && resData.user?.foto) {
            setInternalFoto(resData.user.foto);
            setImageError(false);
            setUseAltUrl(false);
            try {
              const raw = localStorage.getItem('keren_user_data');
              if (raw) {
                const parsed = JSON.parse(raw);
                parsed.foto = resData.user.foto;
                localStorage.setItem('keren_user_data', JSON.stringify(parsed));
              }
            } catch {}
          }
        })
        .catch(() => {});
    }
  }, [user?.foto, user?.username, user?.nama]);

  useEffect(() => {
    const handleUserUpdated = () => {
      try {
        const raw = localStorage.getItem('keren_user_data');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.foto) {
            setInternalFoto(parsed.foto);
            setImageError(false);
            setUseAltUrl(false);
          }
        }
      } catch {}
    };
    window.addEventListener('keren_user_updated', handleUserUpdated);
    return () => window.removeEventListener('keren_user_updated', handleUserUpdated);
  }, []);

  const getImageUrl = (url: string, useAlt: boolean = false) => {
    if (!url) return '';
    const match = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/id=([a-zA-Z0-9_-]+)/);
    if (url.includes('drive.google.com') && match && match[1]) {
      if (useAlt) {
        return `https://lh3.googleusercontent.com/d/${match[1]}=w200-h200`;
      }
      return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w200-h200`;
    }
    return url;
  };

  const fotoUrl = internalFoto && !imageError ? getImageUrl(internalFoto, useAltUrl) : '';

  return (
    <header className={styles.header}>
      <div className={styles.leftControls}>
        <Link
          href="/menu"
          prefetch={false}
          className={`${styles.launcherShortcut} ${
            pathname === '/menu' ? styles.launcherShortcutActive : ''
          }`}
          title="Buka Semua Menu & Aplikasi"
        >
          <i className="fas fa-th-large"></i>
          <span className={styles.launcherShortcutText}>Semua Menu</span>
        </Link>

        <div className={styles.searchContainer} ref={searchRef}>
          <i className={`fas fa-search ${styles.searchIcon}`}></i>
          <input
            ref={inputRef}
            type="text"
            placeholder="Cari menu atau sub-fitur..."
            className={styles.searchInput}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowResults(true);
            }}
            onFocus={() => setShowResults(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filteredMenus.length > 0) {
                e.preventDefault();
                const target = filteredMenus[0].path;
                handleMenuClick();
                inputRef.current?.blur();
                router.push(target);
              }
            }}
          />
          {!searchQuery && <span className={styles.kbdHint}>Ctrl K</span>}

          {showResults && trimmedQuery && (
            <div className={styles.searchResults}>
              <div className={styles.searchResultsList}>
                {filteredMenus.length > 0 ? (
                  filteredMenus.map((menu) => (
                    <Link
                      href={menu.path}
                      prefetch={false}
                      key={menu.path}
                      className={styles.searchResultItem}
                      onClick={handleMenuClick}
                    >
                      <div
                        className={styles.searchResultIcon}
                        style={{ backgroundColor: menu.accentBg, color: menu.accentColor }}
                      >
                        <i className={`fas ${menu.icon}`}></i>
                      </div>
                      <div className={styles.searchResultTexts}>
                        <div className={styles.searchResultName}>{menu.displayName}</div>
                        <div className={styles.searchResultMeta}>
                          {menu.categoryTitle}
                          {menu.description ? ` • ${menu.description}` : ''}
                        </div>
                      </div>
                    </Link>
                  ))
                ) : (
                  <div className={styles.noResults}>
                    Menu &ldquo;{searchQuery}&rdquo; tidak ditemukan
                  </div>
                )}
              </div>

              <div className={styles.searchResultsFooter}>
                <span style={{ color: '#94a3b8' }}>
                  {filteredMenus.length} fitur ditemukan
                </span>
                <Link
                  href="/menu"
                  prefetch={false}
                  className={styles.viewAllLink}
                  onClick={handleMenuClick}
                >
                  <span>Buka App Launcher</span>
                  <i className="fas fa-arrow-right" style={{ fontSize: '0.68rem' }}></i>
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className={styles.actions}>
        <Link href="/pengumuman" prefetch={false} className={styles.iconBtn} title="Pengumuman">
          <i className="far fa-bell"></i>
        </Link>
        <div className={styles.profile}>
          {fotoUrl ? (
            <img
              src={fotoUrl}
              alt="Profile"
              className={styles.avatar}
              style={{ objectFit: 'cover' }}
              referrerPolicy="no-referrer"
              onError={() => {
                if (!useAltUrl) {
                  setUseAltUrl(true);
                } else {
                  setImageError(true);
                }
              }}
            />
          ) : (
            <div className={styles.avatar}>{initial}</div>
          )}
          <div className={styles.userInfo}>
            <span className={styles.userName}>{user?.nama || user?.username}</span>
            <span className={styles.userRole}>{user?.role || 'Staf'}</span>
          </div>
        </div>
        <button onClick={onLogout} className={styles.iconBtn} title="Keluar">
          <i className="fas fa-sign-out-alt"></i>
        </button>
      </div>
    </header>
  );
}
