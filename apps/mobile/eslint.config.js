// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // .expo/ holds files Expo generates (typed routes), not our code.
    ignores: ['dist/*', '.expo/*'],
  },
  {
    rules: {
      // Nikl's own dialogs, not the phone's plain alerts (DECISIONS.md D15).
      'no-restricted-properties': ['error', { object: 'Alert', property: 'alert', message: 'Use showDialog from @/lib/dialog.' }],
    },
  },
]);
