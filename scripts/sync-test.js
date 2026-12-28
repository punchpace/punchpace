// The inner half of `npm run test:sync` (#57): firebase-tools has started the Auth emulator, this starts the database
// emulator beside it (emulator.js: firebase-tools can't start that one in a cloud session) and runs the browser test.
import { withDatabase } from './emulator.js';

process.exit(await withDatabase('npx playwright test --config playwright.sync.config.js'));
