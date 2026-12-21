import { useEffect, useState, useCallback } from 'react';

export type AppRoute =
  | 'overview'
  | 'topology'
  | 'incidents'
  | 'incident-detail'
  | 'recovery'
  | 'services'
  | 'connections'
  | 'settings'
  | 'chaos'
  | 'experiments';

export interface RouteMatch {
  route: AppRoute;
  path: string;
  incidentId?: string;
}

const VALID_STATIC_ROUTES: Record<string, AppRoute> = {
  '/overview': 'overview',
  '/topology': 'topology',
  '/incidents': 'incidents',
  '/recovery': 'recovery',
  '/services': 'services',
  '/connections': 'connections',
  '/settings': 'settings',
  '/chaos': 'chaos',
  '/experiments': 'experiments',
};

export function parseHash(hash: string): RouteMatch {
  const raw = hash.replace(/^#/, '');
  const path = raw.startsWith('/') ? raw : `/${raw}`;
  const cleanPath = path === '/' ? '/overview' : path.replace(/\/+$/, '');

  if (VALID_STATIC_ROUTES[cleanPath]) {
    return { route: VALID_STATIC_ROUTES[cleanPath], path: cleanPath };
  }

  const incidentMatch = cleanPath.match(/^\/incidents\/([^/]+)$/);
  if (incidentMatch) {
    return {
      route: 'incident-detail',
      path: cleanPath,
      incidentId: decodeURIComponent(incidentMatch[1]),
    };
  }

  return { route: 'overview', path: '/overview' };
}

export function navigateTo(path: string): void {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const targetHash = `#${normalized}`;
  if (window.location.hash !== targetHash) {
    window.location.hash = targetHash;
  }
}

export function useHashRoute(): RouteMatch & { navigate: (path: string) => void } {
  const [match, setMatch] = useState<RouteMatch>(() => parseHash(window.location.hash));

  useEffect(() => {
    if (!window.location.hash || window.location.hash === '#' || window.location.hash === '#/') {
      window.location.replace('#/overview');
    }

    const onHashChange = () => {
      setMatch(parseHash(window.location.hash));
    };

    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((path: string) => {
    navigateTo(path);
  }, []);

  return { ...match, navigate };
}
