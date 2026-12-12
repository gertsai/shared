// SPDX-License-Identifier: Apache-2.0
import { runApiDemo } from './demo-api';
import { runSolidDemo } from './demo-solid';

async function main(): Promise<void> {
  const solid = await runSolidDemo();
  const api = await runApiDemo();
  console.log(JSON.stringify({ solid, api }, null, 2));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
