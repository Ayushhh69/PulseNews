/* eslint-env jest */
// In-memory stand-in for the native AsyncStorage module, so the persisted
// store can be created under Jest.
jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async key => (store.has(key) ? store.get(key) : null)),
      setItem: jest.fn(async (key, value) => {
        store.set(key, value);
      }),
      removeItem: jest.fn(async key => {
        store.delete(key);
      }),
      clear: jest.fn(async () => {
        store.clear();
      }),
      getAllKeys: jest.fn(async () => [...store.keys()]),
    },
  };
});

// Tests never call NewsAPI or GNews: the aggregator answers with an empty
// feed, so mounting the app spends none of the services' request quota.
jest.mock('./src/api/newsAggregator', () => ({
  getTopHeadlines: jest.fn(async () => ({
    articles: [],
    totalResults: 0,
    sources: ['newsapi', 'gnews'],
    hasMore: false,
  })),
  searchArticles: jest.fn(async () => ({
    articles: [],
    totalResults: 0,
    sources: ['newsapi', 'gnews'],
    hasMore: false,
  })),
}));
