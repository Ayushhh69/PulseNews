/**
 * For you Stack Navigator
 */
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ForYouScreen from '../screens/ForYouScreen';
import ArticleDetailScreen from '../screens/ArticleDetailScreen';
import StorySourcesScreen from '../screens/StorySourcesScreen';
import type { ForYouStackParamList } from './types';

const Stack = createNativeStackNavigator<ForYouStackParamList>();

const ForYouStack: React.FC = () => (
  <Stack.Navigator
    screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
  >
    <Stack.Screen name="ForYouFeed" component={ForYouScreen} />
    <Stack.Screen name="ArticleDetail" component={ArticleDetailScreen} />
    <Stack.Screen name="StorySources" component={StorySourcesScreen} />
  </Stack.Navigator>
);

export default ForYouStack;
