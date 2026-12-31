import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../api/axios';
import { useRequest } from './useRequest';

/** ცარიელი ფილტრი არ იგზავნება */
export const cleanParams = (filters) => Object.fromEntries(Object.entries(filters).filter(([, v]) => String(v ?? '').trim()));

/**
 * სია ფილტრებითა და გვერდებით: GET endpoint?...filters&page → { items, total, pages }.
 * საწყისი ფილტრები მისამართიდანაც იკითხება (მაგ. /transactions?exceptions=open), რომ შეტყობინების ბმული სწორ სიას ხსნიდეს.
 */
export const useList = (endpoint, empty, { limit = 20, map = (data) => data } = {}) => {
  const [params] = useSearchParams();
  const [filters, setFilters] = useState(() => ({ ...empty, ...Object.fromEntries(Object.keys(empty).filter((k) => params.get(k)).map((k) => [k, params.get(k)])) }));
  const [query, setQuery] = useState(filters);
  const [page, setPage] = useState(1);
  // აკრეფისას ყოველ სიმბოლოზე მოთხოვნა არ იგზავნება
  useEffect(() => {
    if (filters === query) return undefined;
    const timer = setTimeout(() => {
      setQuery(filters);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [filters, query]);
  useEffect(() => setPage(1), [endpoint]);
  const request = useRequest((signal) => api.get(endpoint, { params: { ...cleanParams(query), page, limit }, signal }).then((r) => map(r.data)), JSON.stringify([endpoint, query, page, limit]), { keep: true });
  return {
    ...request, filters, page, setPage,
    patch: (changes) => setFilters((f) => ({ ...f, ...changes })),
    set: (key, value) => setFilters((f) => ({ ...f, [key]: value })),
    reset: () => setFilters({ ...empty }),
    active: Object.keys(empty).some((k) => String(filters[k] ?? '') !== String(empty[k] ?? '')),
    params: cleanParams(query),
  };
};
