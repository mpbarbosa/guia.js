/**
 * Default Jest configuration (`npm test`, the Husky pre-push hook, CI).
 *
 * Moved verbatim from the "jest" block of package.json so the sibling-repo
 * mappings can be computed: JSON can only say <rootDir>/../<sibling>, which
 * does not exist when this repository is checked out as a git worktree.
 */
import { siblingModuleNameMapper } from './jest.siblings.js';

export default {
  "testEnvironment": "jsdom",
  "extensionsToTreatAsEsm": [
    ".ts",
    ".vue"
  ],
  "setupFilesAfterEnv": [
    "<rootDir>/jest.setup.js"
  ],
  "transform": {
    "^.+\\.tsx?$": [
      "ts-jest",
      {
        "useESM": true,
        "tsconfig": {
          "allowJs": true,
          "checkJs": false
        }
      }
    ]
  },
  "transformIgnorePatterns": [
    "/node_modules/(?!(vue)/)"
  ],
  "maxWorkers": 1,
  "cacheDirectory": ".jest-cache",
  "testTimeout": 30000,
  // Claude Code session worktrees are full repo copies: never collect their
  // tests or let their __mocks__ collide with ours in the haste map.
  "modulePathIgnorePatterns": [
    "<rootDir>/.claude/"
  ],
  "testPathIgnorePatterns": [
    "<rootDir>/.claude/",
    "/node_modules/",
    "/__mocks__/",
    "/__tests__/helpers/",
    "/__tests__/e2e/",
    "test/speech/",
    "test/app.test.js",
    "/__tests__/types/paraty-geocore.test.js",
    "/test/core/GeocodingState.test.js"
  ],
  "collectCoverageFrom": [
    "src/**/*.js",
    "!src/**/*.test.js",
    "!src/**/*.spec.js",
    "!node_modules/**",
    "!coverage/**"
  ],
  "moduleNameMapper": {
    // Sibling repos mapped to local TS source; located by jest.siblings.js so
    // this also works from a git worktree (see that file).
    ...siblingModuleNameMapper(),
    "\\.(css|less|scss|sass)$": "<rootDir>/__mocks__/fileMock.js",
    "\\?url$": "<rootDir>/__mocks__/urlMock.js",
    "^(\\.{1,2}/.*)\\.js$": "$1",
  },
  "moduleFileExtensions": [
    "ts",
    "tsx",
    "js",
    "jsx",
    "json",
    "node"
  ],
  "testMatch": [
    "**/__tests__/**/*.js",
    "**/*.test.js"
  ],
  "coverageThreshold": {
    "global": {
      "statements": 65,
      "branches": 69,
      "functions": 55,
      "lines": 65
    },
    "./src/services/**/*.js": {
      "branches": 20,
      "functions": 18
    }
  }
};
