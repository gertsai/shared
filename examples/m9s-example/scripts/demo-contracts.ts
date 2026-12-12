// SPDX-License-Identifier: Apache-2.0
import { runContractDemo } from './contracts';

async function main(): Promise<void> {
  console.log(JSON.stringify(await runContractDemo(), null, 2));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
