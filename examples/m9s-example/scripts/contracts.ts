// SPDX-License-Identifier: Apache-2.0
import { runApiDemo } from './demo-api';
import { runSolidDemo } from './demo-solid';

/** api-core treats any nonempty value (even "false") as enabled. */
export class ExternalServicesEnabled extends Error {}

/** Run both examples against fresh in-memory state, without starting the app. */
export async function runContractDemo() {
  if (process.env.LOGGER_GOOGLE || process.env.HEALTHCHECK_ENABLED) {
    throw new ExternalServicesEnabled('Unset LOGGER_GOOGLE and HEALTHCHECK_ENABLED to run offline');
  }
  const solid = await runSolidDemo();
  const api = runApiDemo();
  return { solid, api };
}
