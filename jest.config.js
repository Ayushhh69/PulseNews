module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: ['<rootDir>/jest.setup.js'],
  // Redux Toolkit, react-redux and their helpers ship ES modules, which Jest
  // only understands once Babel has transformed them.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|@reduxjs/toolkit|react-redux|redux|redux-thunk|redux-persist|reselect|immer)/)',
  ],
};
