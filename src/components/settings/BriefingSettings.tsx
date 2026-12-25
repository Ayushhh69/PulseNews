/**
 * BriefingSettings - when the daily briefing is offered.
 */
import React from 'react';
import { useAppDispatch } from '../../hooks/useAppDispatch';
import { useAppSelector } from '../../hooks/useAppSelector';
import {
  selectBriefingTime,
  setBriefingTime,
} from '../../store/slices/preferencesSlice';
import { BRIEFING_TIMES } from '../../utils/briefing';
import ChoiceList from '../ChoiceList';
import SettingsSection from './SettingsSection';

const BriefingSettings: React.FC = () => {
  const dispatch = useAppDispatch();
  const time = useAppSelector(selectBriefingTime);
  const options = (
    BRIEFING_TIMES.includes(time as (typeof BRIEFING_TIMES)[number])
      ? [...BRIEFING_TIMES]
      : [time, ...BRIEFING_TIMES]
  ).map(code => ({ code, label: code }));

  return (
    <SettingsSection
      title="Daily briefing"
      help="A short digest: the top headlines, then up to three stories for each topic you follow. From the time set here, Today offers it once a day until you have read it; it is always under Today, Briefing. It is put together on this device from articles the app has loaded, and nothing is sent when the app is closed."
    >
      <ChoiceList
        label="Ready from"
        options={options}
        value={time}
        onChange={code => dispatch(setBriefingTime(code))}
      />
    </SettingsSection>
  );
};

export default BriefingSettings;
