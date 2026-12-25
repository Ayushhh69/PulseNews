/**
 * OnOffSetting - a settings section that is one switch.
 */
import React from 'react';
import Segmented from '../Segmented';
import SettingsSection from './SettingsSection';

type Choice = 'on' | 'off';

const OPTIONS: { value: Choice; label: string }[] = [
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
];

interface OnOffSettingProps {
  title: string;
  help: string;
  value: boolean;
  onChange: (value: boolean) => void;
}

const OnOffSetting: React.FC<OnOffSettingProps> = ({
  title,
  help,
  value,
  onChange,
}) => (
  <SettingsSection title={title} help={help}>
    <Segmented<Choice>
      label={title}
      value={value ? 'on' : 'off'}
      onChange={next => onChange(next === 'on')}
      options={OPTIONS}
    />
  </SettingsSection>
);

export default OnOffSetting;
