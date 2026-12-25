/**
 * RegionSettings - the country and language of the news. Both are saved
 * with the settings slice and sent with every headline and search request.
 */
import React, { useCallback } from 'react';
import { useAppDispatch } from '../../hooks/useAppDispatch';
import { useEdition } from '../../hooks/useEdition';
import { setCountry, setLanguage } from '../../store/slices/settingsSlice';
import {
  COUNTRIES,
  LANGUAGES,
  newsApiHeadlineParams,
  newsApiSearchParams,
} from '../../constants/regions';
import ChoiceList from '../ChoiceList';
import AppText from '../AppText';
import SettingsSection from './SettingsSection';

const RegionSettings: React.FC = () => {
  const dispatch = useAppDispatch();
  const edition = useEdition();

  const handleCountry = useCallback(
    (code: string) => {
      dispatch(setCountry(code));
    },
    [dispatch],
  );
  const handleLanguage = useCallback(
    (code: string) => {
      dispatch(setLanguage(code));
    },
    [dispatch],
  );

  // Say plainly which service covers the chosen edition
  const notes: string[] = [];
  if (!newsApiHeadlineParams(edition)) {
    notes.push(
      'Headlines for this choice come from GNews; NewsAPI only publishes US headlines in English.',
    );
  }
  if (!newsApiSearchParams(edition)) {
    notes.push(
      'Search in this language uses GNews; NewsAPI does not search it.',
    );
  }

  return (
    <SettingsSection
      title="Region and language"
      help="Sets where headlines come from and the language of headlines and search results. Choosing a country also sets its usual language."
    >
      <ChoiceList
        label="Country"
        options={COUNTRIES}
        value={edition.country}
        onChange={handleCountry}
      />
      <ChoiceList
        label="Language"
        options={LANGUAGES}
        value={edition.language}
        onChange={handleLanguage}
      />
      {notes.length > 0 && (
        <AppText variant="meta" color="textTertiary">
          {notes.join(' ')}
        </AppText>
      )}
    </SettingsSection>
  );
};

export default RegionSettings;
