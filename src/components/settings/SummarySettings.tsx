/**
 * SummarySettings - turns the AI summary on article pages on or off.
 */
import React from 'react';
import { useAppDispatch } from '../../hooks/useAppDispatch';
import { useAppSelector } from '../../hooks/useAppSelector';
import {
  selectAiSummaries,
  setAiSummaries,
} from '../../store/slices/settingsSlice';
import Segmented from '../Segmented';
import SettingsSection from './SettingsSection';

type Choice = 'on' | 'off';

const OPTIONS: { value: Choice; label: string }[] = [
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
];

const SummarySettings: React.FC = () => {
  const dispatch = useAppDispatch();
  const enabled = useAppSelector(selectAiSummaries);

  return (
    <SettingsSection
      title="AI summaries"
      help="Shows three bullet points above an article, written by Claude from the headline and the text the app has. When on, that text is sent to the app's summary service; summaries are kept on this device."
    >
      <Segmented<Choice>
        label="AI summaries"
        value={enabled ? 'on' : 'off'}
        onChange={value => dispatch(setAiSummaries(value === 'on'))}
        options={OPTIONS}
      />
    </SettingsSection>
  );
};

export default SummarySettings;
