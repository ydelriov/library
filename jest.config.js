/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  // Mocks of the native Google Sign-In module shipped by the package.
  setupFiles: [
    '<rootDir>/node_modules/@react-native-google-signin/google-signin/jest/build/jest/setup.js',
  ],
  testMatch: ['**/__tests__/**/*.test.[jt]s?(x)', '**/?(*.)test.[jt]s?(x)'],
  // supabase/functions are Deno tests: `npm run test:functions`.
  testPathIgnorePatterns: [
    '/node_modules/',
    '/_bmad/',
    '/_bmad-output/',
    '/.claude/',
    '/supabase/functions/',
  ],
  moduleNameMapper: {
    '^@/assets/(.*)$': '<rootDir>/assets/$1',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
};
