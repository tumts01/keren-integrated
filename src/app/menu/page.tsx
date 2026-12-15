'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import styles from './MenuLauncher.module.css';
import {
  buildNavigationCategories,
  flattenNavigationEntries,
  getStoredUserContext,
  getFavoritePaths,
  toggleFavoritePath,
  getRecentPaths,
  NAV_PREFS_EVENT,
  NavCategory,
  NavMenuItem,
  FlatNavEntry,
  NavUserContext,
} from '@/lib/navigation-menu';

const COLLAPSED_SECTIONS_KEY = 'keren_launcher_collapsed_sections';

type LauncherCardData =
  | {
      kind: 'item';
      key: string;
      item: NavMenuItem;
      category: NavCategory;
    }
  | {
      kind: 'flat';
      key: string;
      entry: FlatNavEntry;
    };

export default function MenuLauncherPage() {
  const [userCtx, setUserCtx] = useState<NavUserContext>({});
  const [favoritePaths, setFavoritePaths] = useState<string[]>([]);
  const [recentPaths, setRecentPaths] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [collapsedSections, setCollapsedSections] = useState<string[]>([]);
  const [activeParentModal, setActiveParentModal] = useState<{
    item: NavMenuItem;
    category: NavCategory;
  } | null>(null);

  useEffect(() => {
    const syncUser = () => setUserCtx(getStoredUserContext());
    const syncPrefs = () => {
      setFavoritePaths(getFavoritePaths());
      setRecentPaths(getRecentPaths());
    };

    syncUser();
    syncPrefs();

    try {
      const savedCollapsed = localStorage.getItem(COLLAPSED_SECTIONS_KEY);
      if (savedCollapsed) {
        const parsed = JSON.parse(savedCollapsed);
        if (Array.isArray(parsed)) setCollapsedSections(parsed);
      }
    } catch {}

    window.addEventListener('keren_user_updated', syncUser);
    window.addEventListener(NAV_PREFS_EVENT, syncPrefs);
    return () => {
      window.removeEventListener('keren_user_updated', syncUser);
      window.removeEventListener(NAV_PREFS_EVENT, syncPrefs);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeParentModal) {
          setActiveParentModal(null);
        } else if (searchQuery) {
          setSearchQuery('');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeParentModal, searchQuery]);

  const categories = useMemo(() => buildNavigationCategories(userCtx), [userCtx]);
  const flatEntries = useMemo(() => flattenNavigationEntries(categories), [categories]);

  const flatByPath = useMemo(() => {
    const map = new Map<string, FlatNavEntry>();
    for (const entry of flatEntries) {
      map.set(entry.path, entry);
    }
    return map;
  }, [flatEntries]);

  const parentByPath = useMemo(() => {
    const map = new Map<string, { item: NavMenuItem; category: NavCategory }>();
    for (const cat of categories) {
      for (const item of cat.items) {
        map.set(item.path, { item, category: cat });
      }
    }
    return map;
  }, [categories]);

  const favoriteCards: LauncherCardData[] = useMemo(() => {
    const list: LauncherCardData[] = [];
    for (const path of favoritePaths) {
      const parentMatch = parentByPath.get(path);
      if (parentMatch && parentMatch.item.subItems && parentMatch.item.subItems.length > 0) {
        list.push({
          kind: 'item',
          key: `fav-parent-${path}`,
          item: parentMatch.item,
          category: parentMatch.category,
        });
        continue;
      }
      const flatMatch = flatByPath.get(path);
      if (flatMatch) {
        list.push({
          kind: 'flat',
          key: `fav-flat-${path}`,
          entry: flatMatch,
        });
      }
    }
    return list;
  }, [favoritePaths, parentByPath, flatByPath]);

  const recentEntries: FlatNavEntry[] = useMemo(() => {
    const list: FlatNavEntry[] = [];
    for (const path of recentPaths) {
      const match = flatByPath.get(path);
      if (match) list.push(match);
    }
    return list;
  }, [recentPaths, flatByPath]);

  const trimmedQuery = searchQuery.trim().toLowerCase();

  const searchResults = useMemo(() => {
    if (!trimmedQuery) return [];
    return flatEntries.filter(
      (entry) =>
        entry.name.toLowerCase().includes(trimmedQuery) ||
        entry.displayName.toLowerCase().includes(trimmedQuery) ||
        entry.categoryTitle.toLowerCase().includes(trimmedQuery) ||
        (entry.description && entry.description.toLowerCase().includes(trimmedQuery))
    );
  }, [flatEntries, trimmedQuery]);

  const toggleSection = (sectionId: string) => {
    setCollapsedSections((prev) => {
      const next = prev.includes(sectionId)
        ? prev.filter((id) => id !== sectionId)
        : [...prev, sectionId];
      try {
        localStorage.setItem(COLLAPSED_SECTIONS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleTogglePin = (path: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const updated = toggleFavoritePath(path);
    setFavoritePaths(updated);
  };

  const renderParentOrLeafCard = (item: NavMenuItem, category: NavCategory, keyPrefix: string) => {
    const hasSub = Boolean(item.subItems && item.subItems.length > 0);
    const isPinned = favoritePaths.includes(item.path);
    const accentBg = item.accentBg || category.accentBg;
    const accentColor = item.accentColor || category.accentColor;

    if (hasSub) {
      return (
        <div
          key={`${keyPrefix}-${item.path}`}
          role="button"
          tabIndex={0}
          className={styles.appCard}
          onClick={() => setActiveParentModal({ item, category })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveParentModal({ item, category });
            }
          }}
          title={item.description || item.name}
        >
          <button
            type="button"
            className={`${styles.pinBtn} ${isPinned ? styles.pinBtnActive : ''}`}
            onClick={(e) => handleTogglePin(item.path, e)}
            title={isPinned ? 'Hapus dari Favorit' : 'Sematkan ke Favorit'}
            aria-label={isPinned ? 'Hapus dari Favorit' : 'Sematkan ke Favorit'}
          >
            <i className={`${isPinned ? 'fas' : 'far'} fa-star`}></i>
          </button>

          <div
            className={styles.iconTile}
            style={{ backgroundColor: accentBg, color: accentColor }}
          >
            <i className={`fas ${item.icon}`}></i>
          </div>

          <div className={styles.cardTitle}>{item.name}</div>
          <span className={`${styles.cardMeta} ${styles.cardMetaSubmenu}`}>
            <i className="fas fa-layer-group" style={{ fontSize: '0.62rem' }}></i>
            {item.subItems!.length} fitur
          </span>
        </div>
      );
    }

    return (
      <Link
        key={`${keyPrefix}-${item.path}`}
        href={item.path}
        prefetch={false}
        className={styles.appCard}
        title={item.description || item.name}
      >
        <button
          type="button"
          className={`${styles.pinBtn} ${isPinned ? styles.pinBtnActive : ''}`}
          onClick={(e) => handleTogglePin(item.path, e)}
          title={isPinned ? 'Hapus dari Favorit' : 'Sematkan ke Favorit'}
          aria-label={isPinned ? 'Hapus dari Favorit' : 'Sematkan ke Favorit'}
        >
          <i className={`${isPinned ? 'fas' : 'far'} fa-star`}></i>
        </button>

        <div
          className={styles.iconTile}
          style={{ backgroundColor: accentBg, color: accentColor }}
        >
          <i className={`fas ${item.icon}`}></i>
        </div>

        <div className={styles.cardTitle}>{item.name}</div>
      </Link>
    );
  };

  const renderFlatEntryCard = (entry: FlatNavEntry, keyPrefix: string, showCategoryBadge = true) => {
    const isPinned = favoritePaths.includes(entry.path);
    return (
      <Link
        key={`${keyPrefix}-${entry.path}`}
        href={entry.path}
        prefetch={false}
        className={styles.appCard}
        title={entry.description || entry.displayName}
      >
        <button
          type="button"
          className={`${styles.pinBtn} ${isPinned ? styles.pinBtnActive : ''}`}
          onClick={(e) => handleTogglePin(entry.path, e)}
          title={isPinned ? 'Hapus dari Favorit' : 'Sematkan ke Favorit'}
          aria-label={isPinned ? 'Hapus dari Favorit' : 'Sematkan ke Favorit'}
        >
          <i className={`${isPinned ? 'fas' : 'far'} fa-star`}></i>
        </button>

        <div
          className={styles.iconTile}
          style={{ backgroundColor: entry.accentBg, color: entry.accentColor }}
        >
          <i className={`fas ${entry.icon}`}></i>
        </div>

        <div className={styles.cardTitle}>{entry.name}</div>
        {(entry.parentName || showCategoryBadge) && (
          <span className={styles.cardMeta}>
            {entry.parentName || entry.categoryTitle}
          </span>
        )}
      </Link>
    );
  };

  const visibleCategories = useMemo(() => {
    if (activeFilter === 'all' || activeFilter === 'favorites') {
      return categories.filter((c) => c.items.length > 0);
    }
    return categories.filter((c) => c.id === activeFilter && c.items.length > 0);
  }, [categories, activeFilter]);

  return (
    <div className={styles.container}>
      {/* Top Hero Header & Search */}
      <div className={styles.heroHeader}>
        <div className={styles.topRow}>
          <div className={styles.titleGroup}>
            <div className={styles.titleBadge}>
              <i className="fas fa-th-large"></i>
            </div>
            <div>
              <h1 className={styles.pageTitle}>Semua Menu & Aplikasi</h1>
              <p className={styles.pageSubtitle}>
                Akses cepat seluruh layanan KEREN Integrated • Klik bintang untuk menyematkan favorit
              </p>
            </div>
          </div>

          <div className={styles.searchBox}>
            <i className={`fas fa-search ${styles.searchIcon}`}></i>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari aplikasi atau sub-fitur... (Cth: Eco-Poin, Rapor, SPMB)"
              className={styles.searchInput}
            />
            {searchQuery && (
              <button
                type="button"
                className={styles.clearBtn}
                onClick={() => setSearchQuery('')}
                aria-label="Bersihkan pencarian"
              >
                <i className="fas fa-times"></i>
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Chips */}
        {!trimmedQuery && (
          <div className={styles.filterBar}>
            <button
              type="button"
              className={`${styles.filterChip} ${activeFilter === 'all' ? styles.filterChipActive : ''}`}
              onClick={() => setActiveFilter('all')}
            >
              <i className="fas fa-border-all"></i>
              <span>Semua</span>
              <span className={styles.chipCount}>{flatEntries.length}</span>
            </button>

            <button
              type="button"
              className={`${styles.filterChip} ${activeFilter === 'favorites' ? styles.filterChipActive : ''}`}
              onClick={() => setActiveFilter('favorites')}
            >
              <i className="fas fa-star" style={{ color: activeFilter === 'favorites' ? '#fde68a' : '#f59e0b' }}></i>
              <span>Favorit</span>
              <span className={styles.chipCount}>{favoriteCards.length}</span>
            </button>

            {categories
              .filter((c) => c.items.length > 0)
              .map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`${styles.filterChip} ${activeFilter === cat.id ? styles.filterChipActive : ''}`}
                  onClick={() => setActiveFilter(cat.id)}
                >
                  <i className={`fas ${cat.icon}`}></i>
                  <span>{cat.title}</span>
                  <span className={styles.chipCount}>{cat.items.length}</span>
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Instant Search Results Mode */}
      {trimmedQuery ? (
        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <div className={styles.sectionToggle} style={{ cursor: 'default' }}>
              <i className="fas fa-search" style={{ color: '#059669' }}></i>
              <span>Hasil Pencarian &ldquo;{searchQuery.trim()}&rdquo;</span>
              <span className={styles.sectionCount}>{searchResults.length}</span>
            </div>
          </div>

          {searchResults.length > 0 ? (
            <div className={styles.cardGrid}>
              {searchResults.map((entry) => renderFlatEntryCard(entry, 'search', true))}
            </div>
          ) : (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon}>
                <i className="fas fa-search"></i>
              </div>
              <div style={{ fontWeight: 700, color: '#1e293b' }}>
                Tidak ada menu yang cocok dengan &ldquo;{searchQuery}&rdquo;
              </div>
              <div style={{ fontSize: '0.85rem' }}>
                Coba gunakan kata kunci lain seperti <strong>Presensi</strong>, <strong>Surat</strong>, atau <strong>SPMB</strong>.
              </div>
            </div>
          )}
        </section>
      ) : activeFilter === 'favorites' ? (
        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <div className={styles.sectionToggle} style={{ cursor: 'default' }}>
              <i className="fas fa-star" style={{ color: '#f59e0b' }}></i>
              <span>Menu Favorit Saya</span>
              <span className={styles.sectionCount}>{favoriteCards.length}</span>
            </div>
          </div>

          {favoriteCards.length > 0 ? (
            <div className={styles.cardGrid}>
              {favoriteCards.map((card) =>
                card.kind === 'item'
                  ? renderParentOrLeafCard(card.item, card.category, card.key)
                  : renderFlatEntryCard(card.entry, card.key, true)
              )}
            </div>
          ) : (
            <div className={styles.emptyState}>
              <div className={styles.emptyIcon} style={{ background: '#fffbeb', color: '#f59e0b' }}>
                <i className="fas fa-star"></i>
              </div>
              <div style={{ fontWeight: 700, color: '#1e293b' }}>Belum Ada Menu Favorit</div>
              <div style={{ fontSize: '0.85rem', maxWidth: 420 }}>
                Klik ikon bintang <strong>(☆)</strong> di pojok kanan atas kartu aplikasi mana pun agar muncul paling atas untuk akses 1 klik.
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setActiveFilter('all')}
                style={{ marginTop: 6 }}
              >
                Lihat Semua Aplikasi
              </button>
            </div>
          )}
        </section>
      ) : (
        <>
          {/* 1. Favorit Saya (shown at top when non-empty in 'Semua' view) */}
          {activeFilter === 'all' && favoriteCards.length > 0 && (
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <button
                  type="button"
                  className={styles.sectionToggle}
                  onClick={() => toggleSection('favorites')}
                >
                  <span
                    className={`${styles.chevronCircle} ${
                      collapsedSections.includes('favorites') ? styles.chevronCollapsed : ''
                    }`}
                  >
                    <i className="fas fa-chevron-up"></i>
                  </span>
                  <i className="fas fa-star" style={{ color: '#f59e0b' }}></i>
                  <span>Favorit Saya</span>
                  <span className={styles.sectionCount}>{favoriteCards.length}</span>
                </button>
                <span className={styles.sectionHint}>Disematkan oleh Anda</span>
              </div>

              {!collapsedSections.includes('favorites') && (
                <div className={styles.cardGrid}>
                  {favoriteCards.map((card) =>
                    card.kind === 'item'
                      ? renderParentOrLeafCard(card.item, card.category, card.key)
                      : renderFlatEntryCard(card.entry, card.key, true)
                  )}
                </div>
              )}
            </section>
          )}

          {/* 2. Terakhir Dibuka (Recently Used - Okta style) */}
          {activeFilter === 'all' && recentEntries.length > 0 && (
            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <button
                  type="button"
                  className={styles.sectionToggle}
                  onClick={() => toggleSection('recent')}
                >
                  <span
                    className={`${styles.chevronCircle} ${
                      collapsedSections.includes('recent') ? styles.chevronCollapsed : ''
                    }`}
                  >
                    <i className="fas fa-chevron-up"></i>
                  </span>
                  <span>Terakhir Dibuka</span>
                  <span className={styles.sectionCount}>{recentEntries.length}</span>
                </button>
                <span className={styles.sectionHint}>Riwayat menu yang baru Anda kunjungi</span>
              </div>

              {!collapsedSections.includes('recent') && (
                <div className={styles.cardGrid}>
                  {recentEntries.slice(0, 6).map((entry) =>
                    renderFlatEntryCard(entry, 'recent', true)
                  )}
                </div>
              )}
            </section>
          )}

          {/* 3. Category Sections */}
          {visibleCategories.map((cat) => {
            const isSectionCollapsed =
              activeFilter === 'all' && collapsedSections.includes(`cat-${cat.id}`);
            return (
              <section key={cat.id} className={styles.section}>
                <div className={styles.sectionHeader}>
                  <button
                    type="button"
                    className={styles.sectionToggle}
                    onClick={() => {
                      if (activeFilter === 'all') toggleSection(`cat-${cat.id}`);
                    }}
                  >
                    {activeFilter === 'all' && (
                      <span
                        className={`${styles.chevronCircle} ${
                          isSectionCollapsed ? styles.chevronCollapsed : ''
                        }`}
                      >
                        <i className="fas fa-chevron-up"></i>
                      </span>
                    )}
                    <span>{cat.title}</span>
                    <span className={styles.sectionCount}>{cat.items.length}</span>
                  </button>
                </div>

                {!isSectionCollapsed && (
                  <div className={styles.cardGrid}>
                    {cat.items.map((item) => renderParentOrLeafCard(item, cat, `cat-${cat.id}`))}
                  </div>
                )}
              </section>
            );
          })}
        </>
      )}

      {/* Submenu Sheet / Modal for Parent Apps */}
      {activeParentModal && (
        <div
          className={styles.modalBackdrop}
          onClick={() => setActiveParentModal(null)}
        >
          <div
            className={styles.modalCard}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <div className={styles.modalHeaderInfo}>
                <div
                  className={styles.modalIconTile}
                  style={{
                    backgroundColor:
                      activeParentModal.item.accentBg || activeParentModal.category.accentBg,
                    color:
                      activeParentModal.item.accentColor || activeParentModal.category.accentColor,
                  }}
                >
                  <i className={`fas ${activeParentModal.item.icon}`}></i>
                </div>
                <div>
                  <h2 className={styles.modalTitle}>{activeParentModal.item.name}</h2>
                  <p className={styles.modalSubtitle}>
                    {activeParentModal.item.description || 'Pilih fitur yang ingin dibuka'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                className={styles.modalCloseBtn}
                onClick={() => setActiveParentModal(null)}
                aria-label="Tutup"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className={styles.modalBody}>
              {activeParentModal.item.subItems?.map((sub) => {
                const isSubPinned = favoritePaths.includes(sub.path);
                const accentBg =
                  activeParentModal.item.accentBg || activeParentModal.category.accentBg;
                const accentColor =
                  activeParentModal.item.accentColor || activeParentModal.category.accentColor;

                return (
                  <div key={sub.path} className={styles.subOptionRow}>
                    <Link
                      href={sub.path}
                      prefetch={false}
                      className={styles.subOptionLink}
                      onClick={() => setActiveParentModal(null)}
                    >
                      <div className={styles.subOptionLeft}>
                        <div
                          className={styles.subOptionIcon}
                          style={{ backgroundColor: accentBg, color: accentColor }}
                        >
                          <i className={`fas ${sub.icon || activeParentModal.item.icon}`}></i>
                        </div>
                        <div>
                          <div className={styles.subOptionName}>{sub.name}</div>
                          {sub.description && (
                            <div className={styles.subOptionDesc}>{sub.description}</div>
                          )}
                        </div>
                      </div>
                      <i
                        className="fas fa-chevron-right"
                        style={{ fontSize: '0.78rem', color: '#94a3b8', flexShrink: 0 }}
                      ></i>
                    </Link>

                    <button
                      type="button"
                      className={`${styles.subOptionPinBtn} ${
                        isSubPinned ? styles.subOptionPinActive : ''
                      }`}
                      onClick={(e) => handleTogglePin(sub.path, e)}
                      title={isSubPinned ? 'Hapus dari Favorit' : 'Sematkan sub-fitur ini ke Favorit'}
                      aria-label={isSubPinned ? 'Hapus dari Favorit' : 'Sematkan ke Favorit'}
                    >
                      <i className={`${isSubPinned ? 'fas' : 'far'} fa-star`}></i>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
