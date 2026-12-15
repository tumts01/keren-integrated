'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './Sidebar.module.css';
import {
  buildNavigationCategories,
  flattenNavigationEntries,
  findCategoryForPath,
  isMenuItemActive,
  getStoredUserContext,
  getFavoritePaths,
  getRecentPaths,
  recordRecentPath,
  NAV_PREFS_EVENT,
  NavCategoryId,
  NavMenuItem,
  NavUserContext,
  FlatNavEntry,
} from '@/lib/navigation-menu';

type RailTabId = 'favorites' | NavCategoryId;

export default function Sidebar() {
  const pathname = usePathname();
  const [userCtx, setUserCtx] = useState<NavUserContext>({});
  const [selectedTab, setSelectedTab] = useState<RailTabId>('utama');
  const [isTier2Collapsed, setIsTier2Collapsed] = useState<boolean>(false);
  const [isMobile, setIsMobile] = useState<boolean>(false);
  const [isMobileOpen, setIsMobileOpen] = useState<boolean>(false);
  const [openSubmenus, setOpenSubmenus] = useState<string[]>(['SPMB', 'EMIS & VervalPD']);
  const [quickFilter, setQuickFilter] = useState<string>('');
  const [favoritePaths, setFavoritePaths] = useState<string[]>([]);
  const [recentPaths, setRecentPaths] = useState<string[]>([]);
  const [hasNewPengumuman, setHasNewPengumuman] = useState<boolean>(false);
  const [isClient, setIsClient] = useState<boolean>(false);
  const menuListRef = useRef<HTMLDivElement>(null);

  const categories = useMemo(
    () => buildNavigationCategories(userCtx).filter((c) => c.items.length > 0),
    [userCtx]
  );

  const flatEntries = useMemo(() => flattenNavigationEntries(categories), [categories]);

  const validPathsSet = useMemo(() => {
    const s = new Set<string>();
    for (const e of flatEntries) s.add(e.path);
    return s;
  }, [flatEntries]);

  const flatByPath = useMemo(() => {
    const map = new Map<string, FlatNavEntry>();
    for (const e of flatEntries) map.set(e.path, e);
    return map;
  }, [flatEntries]);

  const parentItemByPath = useMemo(() => {
    const map = new Map<string, { item: NavMenuItem; catId: NavCategoryId }>();
    for (const c of categories) {
      for (const item of c.items) {
        map.set(item.path, { item, catId: c.id });
      }
    }
    return map;
  }, [categories]);

  // Initial mount: viewport, user, saved preferences
  useEffect(() => {
    setIsClient(true);

    const checkViewport = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    checkViewport();
    window.addEventListener('resize', checkViewport);

    const syncUser = () => setUserCtx(getStoredUserContext());
    const syncPrefs = () => {
      setFavoritePaths(getFavoritePaths());
      setRecentPaths(getRecentPaths());
    };

    syncUser();
    syncPrefs();

    try {
      const savedTier2 = localStorage.getItem('sidebar_tier2_collapsed');
      if (savedTier2 !== null) {
        setIsTier2Collapsed(savedTier2 === 'true');
      }
      const savedSubs = localStorage.getItem('sidebar_open_submenus');
      if (savedSubs) {
        const parsed = JSON.parse(savedSubs);
        if (Array.isArray(parsed)) setOpenSubmenus(parsed);
      }
    } catch {}

    window.addEventListener('keren_user_updated', syncUser);
    window.addEventListener(NAV_PREFS_EVENT, syncPrefs);

    return () => {
      window.removeEventListener('resize', checkViewport);
      window.removeEventListener('keren_user_updated', syncUser);
      window.removeEventListener(NAV_PREFS_EVENT, syncPrefs);
    };
  }, []);

  // Pengumuman notification badge check
  useEffect(() => {
    const checkPengumuman = async () => {
      try {
        const cacheRaw = sessionStorage.getItem('keren_pengumuman_badge_cache');
        if (cacheRaw) {
          const parsed = JSON.parse(cacheRaw);
          if (parsed && Date.now() - parsed.ts < 180000) {
            const lastCount = localStorage.getItem('keren_last_pengumuman_count') || '0';
            setHasNewPengumuman(Number(parsed.total || 0) > parseInt(lastCount, 10));
            return;
          }
        }
        const res = await fetch('/api/pengumuman?limit=5');
        const data = await res.json();
        if (data.success) {
          sessionStorage.setItem(
            'keren_pengumuman_badge_cache',
            JSON.stringify({ ts: Date.now(), total: data.total || 0 })
          );
          const lastCount = localStorage.getItem('keren_last_pengumuman_count') || '0';
          setHasNewPengumuman((data.total || 0) > parseInt(lastCount, 10));
        }
      } catch {}
    };
    checkPengumuman();
  }, []);

  // Sync active category, auto-open active submenu, record recent visit, close mobile drawer
  useEffect(() => {
    setIsMobileOpen(false);

    if (pathname === '/pengumuman') {
      setHasNewPengumuman(false);
    }

    if (isClient && validPathsSet.size > 0) {
      recordRecentPath(pathname, validPathsSet);
    }

    const matchedCat = findCategoryForPath(categories, pathname);
    if (matchedCat) {
      setSelectedTab(matchedCat.id);
    }

    // Auto-expand submenu if pathname is inside it
    for (const cat of categories) {
      for (const item of cat.items) {
        if (
          item.subItems &&
          item.subItems.some(
            (sub) =>
              sub.path === pathname ||
              (sub.subItems && sub.subItems.some((ss) => ss.path === pathname))
          )
        ) {
          setOpenSubmenus((prev) => {
            if (prev.includes(item.name)) return prev;
            const next = [...prev, item.name];
            if (isClient) {
              try {
                localStorage.setItem('sidebar_open_submenus', JSON.stringify(next));
              } catch {}
            }
            return next;
          });
        }
      }
    }

    // Scroll active item into view smoothly
    requestAnimationFrame(() => {
      if (menuListRef.current) {
        const activeEl = menuListRef.current.querySelector(
          `.${styles.active}, .${styles.subMenuItemActive}`
        );
        if (activeEl) {
          activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    });
  }, [pathname, categories, isClient, validPathsSet]);

  const handleSelectRailTab = (tabId: RailTabId) => {
    setQuickFilter('');
    if (isMobile) {
      setSelectedTab(tabId);
      return;
    }

    if (isTier2Collapsed) {
      setSelectedTab(tabId);
      setIsTier2Collapsed(false);
      try {
        localStorage.setItem('sidebar_tier2_collapsed', 'false');
      } catch {}
    } else if (selectedTab === tabId) {
      setIsTier2Collapsed(true);
      try {
        localStorage.setItem('sidebar_tier2_collapsed', 'true');
      } catch {}
    } else {
      setSelectedTab(tabId);
    }
  };

  const handleToggleTier2 = () => {
    if (isMobile) {
      setIsMobileOpen(false);
      return;
    }
    const next = !isTier2Collapsed;
    setIsTier2Collapsed(next);
    try {
      localStorage.setItem('sidebar_tier2_collapsed', String(next));
    } catch {}
  };

  const toggleSubmenu = (name: string, e: React.MouseEvent) => {
    e.preventDefault();
    setOpenSubmenus((prev) => {
      const next = prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name];
      if (isClient) {
        try {
          localStorage.setItem('sidebar_open_submenus', JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  };

  const handleLeafNavigate = () => {
    if (isMobile) setIsMobileOpen(false);
  };

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === selectedTab) || categories[0],
    [categories, selectedTab]
  );

  const trimmedFilter = quickFilter.trim().toLowerCase();
  const filteredEntries = useMemo(() => {
    if (!trimmedFilter) return [];
    return flatEntries.filter(
      (e) =>
        e.name.toLowerCase().includes(trimmedFilter) ||
        e.displayName.toLowerCase().includes(trimmedFilter) ||
        e.categoryTitle.toLowerCase().includes(trimmedFilter)
    );
  }, [flatEntries, trimmedFilter]);

  const resolvedFavorites = useMemo(() => {
    const items: Array<
      | { type: 'parent'; item: NavMenuItem; catId: NavCategoryId }
      | { type: 'flat'; entry: FlatNavEntry }
    > = [];
    for (const p of favoritePaths) {
      const parentMatch = parentItemByPath.get(p);
      if (parentMatch && parentMatch.item.subItems && parentMatch.item.subItems.length > 0) {
        items.push({ type: 'parent', item: parentMatch.item, catId: parentMatch.catId });
        continue;
      }
      const flatMatch = flatByPath.get(p);
      if (flatMatch) items.push({ type: 'flat', entry: flatMatch });
    }
    return items;
  }, [favoritePaths, parentItemByPath, flatByPath]);

  const resolvedRecents = useMemo(() => {
    const list: FlatNavEntry[] = [];
    for (const p of recentPaths) {
      const match = flatByPath.get(p);
      if (match) list.push(match);
    }
    return list;
  }, [recentPaths, flatByPath]);

  const renderMenuItem = (item: NavMenuItem) => {
    const hasSub = Boolean(item.subItems && item.subItems.length > 0);
    const isSubOpen = openSubmenus.includes(item.name);
    const isActive = isMenuItemActive(item, pathname);

    return (
      <div key={item.path} className={styles.menuItemWrapper}>
        <Link
          href={hasSub ? '#' : item.path}
          prefetch={false}
          className={`${styles.menuItem} ${isActive && !hasSub ? styles.active : ''} ${
            isActive && hasSub ? styles.parentActive : ''
          }`}
          onClick={(e) => {
            if (hasSub) {
              toggleSubmenu(item.name, e);
            } else {
              handleLeafNavigate();
            }
          }}
        >
          <div className={styles.menuItemLeft}>
            <div className={styles.menuIconWrap}>
              <i className={`fas ${item.icon} ${styles.menuIcon}`}></i>
              {item.path === '/pengumuman' && hasNewPengumuman && (
                <span className={styles.notifDot}></span>
              )}
            </div>
            <span className={styles.menuText}>{item.name}</span>
          </div>

          {hasSub && (
            <i
              className={`fas fa-chevron-down ${styles.submenuChevron} ${
                isSubOpen ? styles.submenuChevronOpen : ''
              }`}
            ></i>
          )}
        </Link>

        {hasSub && (
          <div className={`${styles.submenuContainer} ${isSubOpen ? styles.submenuOpen : ''}`}>
            {item.subItems!.map((sub) => {
              const isSubActive = pathname === sub.path;
              return (
                <Link
                  key={sub.path}
                  href={sub.path}
                  prefetch={false}
                  className={`${styles.subMenuItem} ${
                    isSubActive ? styles.subMenuItemActive : ''
                  }`}
                  onClick={handleLeafNavigate}
                >
                  <i
                    className={`fas ${isSubActive ? 'fa-dot-circle' : 'fa-circle'}`}
                    style={{
                      fontSize: '0.4rem',
                      color: isSubActive ? '#059669' : 'currentColor',
                      flexShrink: 0,
                    }}
                  ></i>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {sub.name}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Top-Left Mobile Drawer Hamburger Button */}
      {!isMobileOpen && (
        <button
          type="button"
          className={styles.mobileToggleBtn}
          onClick={() => setIsMobileOpen(true)}
          aria-label="Buka Menu Navigasi"
          title="Buka Menu"
        >
          <i className="fas fa-bars"></i>
        </button>
      )}

      {/* Mobile Backdrop Overlay */}
      <div
        className={`${styles.mobileOverlay} ${isMobileOpen ? styles.mobileOverlayShow : ''}`}
        onClick={() => setIsMobileOpen(false)}
      ></div>

      {/* Two-Tier Sidebar */}
      <aside className={`${styles.sidebar} ${isMobileOpen ? styles.sidebarMobileOpen : ''}`}>
        {/* TIER 1: Category Icon Rail */}
        <div className={styles.rail}>
          <Link
            href="/"
            prefetch={false}
            className={styles.railBrand}
            title="Dashboard KEREN Integrated"
            onClick={handleLeafNavigate}
          >
            <img src="/logo.png" alt="Logo MTs" className={styles.brandLogo} />
          </Link>

          {/* App Launcher Button (/menu) */}
          <Link
            href="/menu"
            prefetch={false}
            className={`${styles.railLauncherBtn} ${
              pathname === '/menu' ? styles.railLauncherActive : ''
            }`}
            title="Buka Semua Menu & Aplikasi"
            onClick={handleLeafNavigate}
          >
            <i className="fas fa-th-large"></i>
            <span>Semua</span>
          </Link>

          <div className={styles.railDivider}></div>

          {/* Scrollable Rail Tabs */}
          <div className={styles.railList}>
            {/* Favorit & Riwayat Tab */}
            <button
              type="button"
              className={`${styles.railItem} ${
                selectedTab === 'favorites' && (!isTier2Collapsed || isMobile)
                  ? styles.railItemActive
                  : ''
              }`}
              onClick={() => handleSelectRailTab('favorites')}
              title="Favorit & Terakhir Dibuka"
            >
              <i className="fas fa-star"></i>
              <span className={styles.railItemLabel}>Favorit</span>
              {resolvedFavorites.length > 0 && (
                <span className={styles.railFavBadge}>{resolvedFavorites.length}</span>
              )}
            </button>

            {/* Category Rail Icons */}
            {categories.map((cat) => {
              const isTabSelected =
                selectedTab === cat.id && (!isTier2Collapsed || isMobile) && pathname !== '/menu';
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`${styles.railItem} ${isTabSelected ? styles.railItemActive : ''}`}
                  onClick={() => handleSelectRailTab(cat.id)}
                  title={cat.title}
                >
                  <i className={`fas ${cat.icon}`}></i>
                  <span className={styles.railItemLabel}>{cat.shortTitle}</span>
                  {cat.id === 'utama' && hasNewPengumuman && <span className={styles.railDot}></span>}
                </button>
              );
            })}
          </div>

          {/* Bottom Rail Controls */}
          <div className={styles.railBottom}>
            <Link
              href="/panduan"
              prefetch={false}
              className={`${styles.railItem} ${pathname === '/panduan' ? styles.railItemActive : ''}`}
              title="Panduan Penggunaan"
              onClick={handleLeafNavigate}
            >
              <i className="fas fa-book-reader"></i>
              <span className={styles.railItemLabel}>Panduan</span>
            </Link>

            <button
              type="button"
              className={styles.railCollapseBtn}
              onClick={handleToggleTier2}
              title={isTier2Collapsed ? 'Buka Panel Sub-Menu' : 'Sembunyikan Panel Sub-Menu'}
              aria-label={isTier2Collapsed ? 'Buka Panel Sub-Menu' : 'Sembunyikan Panel Sub-Menu'}
            >
              <i className={`fas fa-angle-double-${isTier2Collapsed ? 'right' : 'left'}`}></i>
            </button>
          </div>
        </div>

        {/* TIER 2: Active Category Sub-Panel */}
        <div
          className={`${styles.subPanel} ${
            isTier2Collapsed && !isMobile ? styles.subPanelCollapsed : ''
          }`}
        >
          <div className={styles.subPanelHeader}>
            <div className={styles.subPanelHeaderTexts}>
              <span className={styles.subPanelSchool}>MTs Almaarif 01 Singosari</span>
              <span className={styles.subPanelCategoryTitle}>
                {trimmedFilter
                  ? 'Pencarian Cepat'
                  : selectedTab === 'favorites'
                  ? 'Favorit & Riwayat'
                  : activeCategory?.title || 'Menu'}
              </span>
            </div>

            <button
              type="button"
              className={styles.panelCloseBtn}
              onClick={handleToggleTier2}
              title={isMobile ? 'Tutup Menu' : 'Lipat Panel Menu'}
              aria-label={isMobile ? 'Tutup Menu' : 'Lipat Panel Menu'}
            >
              <i className={`fas ${isMobile ? 'fa-times' : 'fa-chevron-left'}`}></i>
            </button>
          </div>

          {/* Inline Quick Filter */}
          <div className={styles.quickFilterWrap}>
            <div className={styles.quickFilterBox}>
              <i className={`fas fa-search ${styles.quickFilterIcon}`}></i>
              <input
                type="text"
                value={quickFilter}
                onChange={(e) => setQuickFilter(e.target.value)}
                placeholder="Filter cepat menu..."
                className={styles.quickFilterInput}
              />
              {quickFilter && (
                <button
                  type="button"
                  className={styles.quickFilterClear}
                  onClick={() => setQuickFilter('')}
                  aria-label="Hapus filter"
                >
                  <i className="fas fa-times"></i>
                </button>
              )}
            </div>
          </div>

          {/* Menu Items List */}
          <nav className={styles.menuList} ref={menuListRef}>
            {trimmedFilter ? (
              filteredEntries.length > 0 ? (
                filteredEntries.map((entry) => {
                  const isEntryActive = pathname === entry.path;
                  return (
                    <Link
                      key={`qf-${entry.path}`}
                      href={entry.path}
                      prefetch={false}
                      className={`${styles.menuItem} ${isEntryActive ? styles.active : ''}`}
                      onClick={() => {
                        setQuickFilter('');
                        handleLeafNavigate();
                      }}
                    >
                      <div className={styles.menuItemLeft}>
                        <div className={styles.menuIconWrap}>
                          <i className={`fas ${entry.icon} ${styles.menuIcon}`}></i>
                        </div>
                        <span className={styles.menuText}>
                          {entry.name}
                          <span className={styles.menuParentHint}>
                            {entry.parentName || entry.categoryTitle}
                          </span>
                        </span>
                      </div>
                    </Link>
                  );
                })
              ) : (
                <div className={styles.emptyFavBox}>
                  <i className="fas fa-search" style={{ fontSize: '1.1rem', opacity: 0.7 }}></i>
                  <span>Tidak ada menu yang cocok dengan &ldquo;{quickFilter}&rdquo;</span>
                </div>
              )
            ) : selectedTab === 'favorites' ? (
              <>
                <div className={styles.subSectionLabel}>
                  <i className="fas fa-star" style={{ color: '#fbbf24' }}></i>
                  <span>Favorit Saya ({resolvedFavorites.length})</span>
                </div>

                {resolvedFavorites.length > 0 ? (
                  resolvedFavorites.map((fav) => {
                    if (fav.type === 'parent') {
                      return renderMenuItem(fav.item);
                    }
                    const isEntryActive = pathname === fav.entry.path;
                    return (
                      <Link
                        key={`fav-${fav.entry.path}`}
                        href={fav.entry.path}
                        prefetch={false}
                        className={`${styles.menuItem} ${isEntryActive ? styles.active : ''}`}
                        onClick={handleLeafNavigate}
                      >
                        <div className={styles.menuItemLeft}>
                          <div className={styles.menuIconWrap}>
                            <i className={`fas ${fav.entry.icon} ${styles.menuIcon}`}></i>
                          </div>
                          <span className={styles.menuText}>
                            {fav.entry.name}
                            {fav.entry.parentName && (
                              <span className={styles.menuParentHint}>{fav.entry.parentName}</span>
                            )}
                          </span>
                        </div>
                      </Link>
                    );
                  })
                ) : (
                  <div className={styles.emptyFavBox}>
                    <span>Belum ada menu favorit yang disematkan.</span>
                    <Link
                      href="/menu"
                      prefetch={false}
                      className={styles.openLauncherLink}
                      onClick={handleLeafNavigate}
                    >
                      <i className="fas fa-th-large"></i>
                      <span>Pilih di Semua Menu</span>
                    </Link>
                  </div>
                )}

                {resolvedRecents.length > 0 && (
                  <>
                    <div className={styles.subSectionLabel} style={{ marginTop: 8 }}>
                      <i className="fas fa-history"></i>
                      <span>Terakhir Dibuka</span>
                    </div>
                    {resolvedRecents.slice(0, 6).map((entry) => {
                      const isEntryActive = pathname === entry.path;
                      return (
                        <Link
                          key={`rec-${entry.path}`}
                          href={entry.path}
                          prefetch={false}
                          className={`${styles.menuItem} ${isEntryActive ? styles.active : ''}`}
                          onClick={handleLeafNavigate}
                        >
                          <div className={styles.menuItemLeft}>
                            <div className={styles.menuIconWrap}>
                              <i className={`fas ${entry.icon} ${styles.menuIcon}`}></i>
                            </div>
                            <span className={styles.menuText}>
                              {entry.name}
                              {entry.parentName && (
                                <span className={styles.menuParentHint}>{entry.parentName}</span>
                              )}
                            </span>
                          </div>
                        </Link>
                      );
                    })}
                  </>
                )}
              </>
            ) : (
              activeCategory?.items.map((item) => renderMenuItem(item))
            )}
          </nav>
        </div>
      </aside>

      {/* Mobile Bottom Navigation Bar */}
      <nav className={styles.mobileBottomNav} aria-label="Navigasi Cepat Mobile">
        <Link
          href="/"
          prefetch={false}
          className={`${styles.bottomNavItem} ${
            pathname === '/' && !isMobileOpen ? styles.bottomNavItemActive : ''
          }`}
          onClick={() => setIsMobileOpen(false)}
        >
          <i className="fas fa-home"></i>
          <span>Beranda</span>
        </Link>

        <Link
          href="/presensi"
          prefetch={false}
          className={`${styles.bottomNavItem} ${
            pathname === '/presensi' && !isMobileOpen ? styles.bottomNavItemActive : ''
          }`}
          onClick={() => setIsMobileOpen(false)}
        >
          <i className="fas fa-calendar-check"></i>
          <span>Presensi</span>
        </Link>

        <Link
          href="/menu"
          prefetch={false}
          className={`${styles.bottomNavLauncher} ${
            pathname === '/menu' && !isMobileOpen ? styles.bottomNavLauncherActive : ''
          }`}
          onClick={() => setIsMobileOpen(false)}
        >
          <div className={styles.bottomNavLauncherCircle}>
            <i className="fas fa-th-large"></i>
          </div>
          <span>Semua Menu</span>
        </Link>

        <Link
          href="/absensi-gtk"
          prefetch={false}
          className={`${styles.bottomNavItem} ${
            pathname === '/absensi-gtk' && !isMobileOpen ? styles.bottomNavItemActive : ''
          }`}
          onClick={() => setIsMobileOpen(false)}
        >
          <i className="fas fa-user-check"></i>
          <span>Absensi GTK</span>
        </Link>

        <Link
          href="/pengumuman"
          prefetch={false}
          className={`${styles.bottomNavItem} ${
            pathname === '/pengumuman' && !isMobileOpen ? styles.bottomNavItemActive : ''
          }`}
          onClick={() => setIsMobileOpen(false)}
        >
          <i className="fas fa-bullhorn"></i>
          {hasNewPengumuman && <span className={styles.bottomNavBadge}></span>}
          <span>Info</span>
        </Link>
      </nav>
    </>
  );
}
