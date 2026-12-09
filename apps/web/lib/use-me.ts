'use client';

import { useEffect, useState } from 'react';
import { api, ApiError } from './api';
import { Me } from './types';

/** The signed-in user, or the HTTP status that explains why there isn't one (401, 403). */
export function useMe() {
  const [state, setState] = useState<{ me: Me | null; status: number | null; loading: boolean }>({ me: null, status: null, loading: true });
  useEffect(() => {
    api<Me>('/me')
      .then((me) => setState({ me, status: 200, loading: false }))
      .catch((e) => setState({ me: null, status: e instanceof ApiError ? e.status : 0, loading: false }));
  }, []);
  return state;
}
