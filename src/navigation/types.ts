/**
 * Navigation type definitions.
 */
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type {
  CompositeScreenProps,
  NavigatorScreenParams,
} from '@react-navigation/native';
import type { Article } from '../types/article';

// ─── Stack Param Lists ──────────────────────────────────────────

export type HomeStackParamList = {
  HomeFeed: undefined;
  /** The daily digest */
  Briefing: undefined;
  ArticleDetail: { article: Article };
  /** Every article of one clustered story */
  StorySources: { articles: Article[] };
};

export type SearchStackParamList = {
  SearchMain: undefined;
  ArticleDetail: { article: Article };
  StorySources: { articles: Article[] };
};

export type ForYouStackParamList = {
  ForYouFeed: undefined;
  ArticleDetail: { article: Article };
  StorySources: { articles: Article[] };
};

export type BookmarksStackParamList = {
  BookmarksList: undefined;
  /** One named list of saved articles */
  Collection: { listId: string };
  ArticleDetail: { article: Article };
};

export type SettingsPageId =
  | 'topics'
  | 'region'
  | 'briefing'
  | 'reading'
  | 'data'
  | 'privacy'
  | 'sources';

export type SettingsStackParamList = {
  SettingsHome: undefined;
  SettingsPage: { page: SettingsPageId };
};

// ─── Tab Param List ─────────────────────────────────────────────

export type TabParamList = {
  HomeTab: NavigatorScreenParams<HomeStackParamList>;
  ForYouTab: NavigatorScreenParams<ForYouStackParamList>;
  SearchTab: NavigatorScreenParams<SearchStackParamList>;
  BookmarksTab: NavigatorScreenParams<BookmarksStackParamList>;
  SettingsTab: NavigatorScreenParams<SettingsStackParamList>;
};

// ─── Screen Props ───────────────────────────────────────────────

export type HomeScreenProps = CompositeScreenProps<
  NativeStackScreenProps<HomeStackParamList, 'HomeFeed'>,
  BottomTabScreenProps<TabParamList>
>;

export type ForYouScreenProps = CompositeScreenProps<
  NativeStackScreenProps<ForYouStackParamList, 'ForYouFeed'>,
  BottomTabScreenProps<TabParamList>
>;

export type SearchScreenProps = CompositeScreenProps<
  NativeStackScreenProps<SearchStackParamList, 'SearchMain'>,
  BottomTabScreenProps<TabParamList>
>;

export type BookmarksScreenProps = CompositeScreenProps<
  NativeStackScreenProps<BookmarksStackParamList, 'BookmarksList'>,
  BottomTabScreenProps<TabParamList>
>;

export type SettingsScreenProps = CompositeScreenProps<
  NativeStackScreenProps<SettingsStackParamList, 'SettingsHome'>,
  BottomTabScreenProps<TabParamList>
>;

export type SettingsPageProps = NativeStackScreenProps<
  SettingsStackParamList,
  'SettingsPage'
>;

export type BriefingScreenProps = CompositeScreenProps<
  NativeStackScreenProps<HomeStackParamList, 'Briefing'>,
  BottomTabScreenProps<TabParamList>
>;

export type CollectionScreenProps = NativeStackScreenProps<
  BookmarksStackParamList,
  'Collection'
>;

export type ArticleDetailScreenProps =
  | NativeStackScreenProps<HomeStackParamList, 'ArticleDetail'>
  | NativeStackScreenProps<ForYouStackParamList, 'ArticleDetail'>
  | NativeStackScreenProps<SearchStackParamList, 'ArticleDetail'>
  | NativeStackScreenProps<BookmarksStackParamList, 'ArticleDetail'>;
