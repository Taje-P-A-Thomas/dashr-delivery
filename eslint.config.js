// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['src/lib/leafletAssets.ts', 'dist/*', 'web-build/*', '.expo/*', 'android/*', 'ios/*'],
  },
  {
    rules: {
      // useRef(new Animated.Value(0)).current is React Native's standard Animated pattern; keep it visible as a warning.
      'react-hooks/refs': 'warn',
      // Loading data on mount sets state inside an effect by design; keep it visible as a warning.
      'react-hooks/set-state-in-effect': 'warn',
      // Apostrophes in <Text> render as written; still catch stray > and } characters.
      'react/no-unescaped-entities': ['error', { forbid: ['>', '}'] }],
    },
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      // TypeScript already checks namespace members, and this rule misreads some Expo packages' re-exported enums.
      'import/namespace': 'off',
    },
  },
]);
