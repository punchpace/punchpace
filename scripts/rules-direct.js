// `npm run test:rules:direct`: the database rules tests without `firebase emulators:exec`, for a cloud session (#278,
// see emulator.js). The tests load database.rules.json themselves.
import { withDatabase } from './emulator.js';

process.exit(await withDatabase('npx vitest run --config vitest.rules.config.js'));
