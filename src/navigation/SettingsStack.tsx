/**
 * Settings Stack Navigator: the settings, and each group one level down.
 */
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import SettingsScreen from '../screens/SettingsScreen';
import SettingsPageScreen from '../screens/SettingsPageScreen';
import type { SettingsStackParamList } from './types';

const Stack = createNativeStackNavigator<SettingsStackParamList>();

const SettingsStack: React.FC = () => (
  <Stack.Navigator
    screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
  >
    <Stack.Screen name="SettingsHome" component={SettingsScreen} />
    <Stack.Screen name="SettingsPage" component={SettingsPageScreen} />
  </Stack.Navigator>
);

export default SettingsStack;
