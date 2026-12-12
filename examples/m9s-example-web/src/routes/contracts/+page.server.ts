// SPDX-License-Identifier: Apache-2.0
import { fail } from '@sveltejs/kit';
import type { Actions } from './$types';

export const actions = {
  default: async () => {
    const { runContractDemo, ExternalServicesEnabled } = await import('@gertsai-examples/m9s-example/demo-contracts');
    try {
      return { result: await runContractDemo() };
    } catch (error) {
      if (error instanceof ExternalServicesEnabled) {
        return fail(503, { failed: true, configuration: true });
      }
      console.error('Contract demo failed', error);
      return fail(500, { failed: true });
    }
  },
} satisfies Actions;
