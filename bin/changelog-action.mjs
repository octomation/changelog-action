#!/usr/bin/env node
// changelog-action check: the check a changelog repository runs on its
// records, the same the action runs before it writes one. See scripts/cli.mjs.
//
//   npx changelog-action check [--root DIR]

import { cli } from '../scripts/cli.mjs'

process.exitCode = await cli(process.argv.slice(2))
