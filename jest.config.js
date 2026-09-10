module.exports = {
  preset: 'jest-expo',
  // Domain layer is pure TypeScript; components/hooks tests can be added later.
  testMatch: ['**/*.test.ts', '**/*.test.tsx'],
  testPathIgnorePatterns: ['/node_modules/', '/dist/', '/.expo/'],
};
