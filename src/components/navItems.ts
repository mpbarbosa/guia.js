/**
 * Primary navigation entries shared by the desktop top nav (AppBar) and the
 * mobile bottom nav (BottomNav).
 */
export interface NavItem {
  readonly name: string;
  readonly path: string;
  readonly icon: string;
  readonly activeIcon: string;
  readonly label: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { name: 'home',      path: '/',          icon: 'bi-house',         activeIcon: 'bi-house-fill',     label: 'Home'    },
  { name: 'converter', path: '/converter', icon: 'bi-compass',       activeIcon: 'bi-compass-fill',   label: 'Routes'  },
  { name: 'map',       path: '/map',       icon: 'bi-map',           activeIcon: 'bi-map-fill',       label: 'Maps'    },
  { name: 'monitor',   path: '/monitor',   icon: 'bi-speedometer2',  activeIcon: 'bi-speedometer2',   label: 'Monitor' },
  { name: 'stats',     path: '/stats',     icon: 'bi-bar-chart',     activeIcon: 'bi-bar-chart-fill', label: 'Stats'   },
  { name: 'history',   path: '/history',   icon: 'bi-clock-history', activeIcon: 'bi-clock-history',  label: 'History' },
  { name: 'extra',     path: '/extra',     icon: 'bi-grid',          activeIcon: 'bi-grid-fill',      label: 'Extra'   },
];
