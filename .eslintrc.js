module.exports = {
  root: true,
  extends: '@react-native',
  // Build output and the native projects are not this linter's business
  ignorePatterns: [
    'dist/',
    'coverage/',
    'android/',
    'ios/',
    '.hallmark/',
    'node_modules/',
  ],
  overrides: [
    {
      // Vite's config is an ES module; the default parser for .mjs here
      // predates async arrow functions
      files: ['*.mjs'],
      parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
      env: { node: true, es2022: true },
    },
    {
      files: ['public/sw.js'],
      env: { serviceworker: true, es2022: true },
      parserOptions: { ecmaVersion: 2022 },
    },
  ],
};
