/**
 * The edition (country and language) chosen in settings, as one stable
 * object: it only changes identity when one of the two values does.
 */
import { useMemo } from 'react';
import { useAppSelector } from './useAppSelector';
import { selectCountry, selectLanguage } from '../store/slices/settingsSlice';
import type { Edition } from '../constants/regions';

export function useEdition(): Edition {
  const country = useAppSelector(selectCountry);
  const language = useAppSelector(selectLanguage);
  return useMemo(() => ({ country, language }), [country, language]);
}
