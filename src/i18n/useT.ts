import { useCallback } from 'react';
import { useApp } from '../store/useApp';
import { translate, type StringKey } from './strings';

/** t(key, vars) in the language chosen in the header. */
export function useT() {
  const code = useApp((s) => s.languageCode);
  return useCallback((key: StringKey, vars?: Record<string, string | number>) => translate(code, key, vars), [code]);
}
