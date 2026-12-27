/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: "ts-jest/presets/default-esm-legacy",
  testEnvironment: "./tests/context/environment.mjs",
  moduleNameMapper: { "^(\\.\\.?\\/.+)\\.js$": "$1" },
  collectCoverageFrom: ["src/**/*.ts"],
  coverageReporters: ["json", "lcov", "text"],
  coverageThreshold: {
    global: {
      branches: 100,
      functions: 100,
      lines: 100,
      statements: 100,
    },
  },
};
