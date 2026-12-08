import { useCallback, useEffect, useState } from 'react';
import api from './client';

/** Gọi API GET đơn giản, trả về { data, loading, reload } */
export function useFetch(url, params, deps = []) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const key = JSON.stringify(params || {});
  const load = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    try {
      const res = await api.get(url, { params });
      setData(res.data);
      setError(null);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, key, ...deps]);
  useEffect(() => {
    load();
  }, [load]);
  return { data, loading, error, reload: load, setData };
}

/** Danh sách cơ sở + sân (dùng cho các bộ lọc) */
export function useVenues() {
  const { data, reload } = useFetch('/admin/venues');
  const venues = data || [];
  const courts = venues.flatMap((v) => v.courts.map((c) => ({ ...c, venueName: v.name, openTime: v.openTime, closeTime: v.closeTime })));
  return { venues, courts, reload };
}
