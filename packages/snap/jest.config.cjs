// snaps-jest runs on Jest 29, whose module loader is CommonJS. Several MetaMask, noble and
// applesauce packages ship ESM only, so everything is transpiled. @sigport/core exports only an
// "import" condition, so its built adapters are mapped by path (build core first).
module.exports = {
  preset: '@metamask/snaps-jest',
  moduleNameMapper: { '^@sigport/core/adapters/(.*)$': '<rootDir>/../core/dist/adapters/$1/index.js' },
  transform: {
    '^.+\\.(m|c)?(t|j)sx?$': [
      'ts-jest',
      { tsconfig: { allowJs: true, isolatedModules: true, module: 'commonjs', target: 'ES2022', esModuleInterop: true } },
    ],
  },
  transformIgnorePatterns: [],
  testMatch: ['<rootDir>/test/**/*.test.ts'],
  testTimeout: 60000,
};
