// SPDX-License-Identifier: Apache-2.0
import {
  createMoleculerConfig,
  createOpenApiPaths,
} from '@gertsai/api-core/moleculer';
import {
  createSubscriberSchemaFragment,
  type ApiControllerSubscribedTopics,
  type SubscriberHandlerCtx,
} from '@gertsai/api-pubsub';

type DemoFlowControl = {
  maxMessages: number;
  maxBytes: number;
};

/**
 * Demonstrate public API helpers for NATS configuration, OpenAPI path
 * projection, and Pub/Sub schema registration without starting services.
 */
export function runApiDemo() {
  const brokerOptions = createMoleculerConfig({
    transporter: {
      type: 'NATS',
      options: { servers: ['nats://demo-nats:4222'], user: '', pass: '' },
    },
  });
  const transporter = brokerOptions.transporter;
  if (
    typeof transporter !== 'object' ||
    transporter === null ||
    !('options' in transporter) ||
    typeof transporter.options !== 'object' ||
    transporter.options === null ||
    !('servers' in transporter.options) ||
    !Array.isArray(transporter.options.servers) ||
    !transporter.options.servers.every((server: unknown) => typeof server === 'string')
  ) {
    throw new Error('NATS demo configuration did not produce server addresses');
  }
  const servers: string[] = transporter.options.servers;

  const paths = createOpenApiPaths([
    {
      path: 'demo.events.publish',
      rest: 'POST /internal/demo-events',
      options: {
        openapi: {
          enabled: true,
          path: '/api/v1/demo/events',
          summary: 'Publish a demo event',
          responses: { '202': { description: 'Event accepted' } },
        },
        moleculer: { visibility: 'published' },
      },
    },
  ]);

  const flowControl: DemoFlowControl = { maxMessages: 12, maxBytes: 65_536 };
  const subscription: ApiControllerSubscribedTopics<'demo.events', {
    flowControl: DemoFlowControl;
  }> = {
    topicName: 'demo.events',
    options: {
      name: 'demo.events',
      options: { flowControl },
      handler: ({ message }: SubscriberHandlerCtx) => {
        console.log('Demo event:', message.id);
        message.ack();
      },
    },
  };
  const registeredSubscription = createSubscriberSchemaFragment(subscription);
  const registeredFlowControl = registeredSubscription.subscriptionOptions?.flowControl;
  if (
    !registeredFlowControl ||
    typeof registeredFlowControl.maxMessages !== 'number' ||
    typeof registeredFlowControl.maxBytes !== 'number'
  ) {
    throw new Error('Pub/Sub schema registration did not preserve flow control');
  }

  return {
    servers,
    paths,
    flowControl: {
      maxMessages: registeredFlowControl.maxMessages,
      maxBytes: registeredFlowControl.maxBytes,
    },
  };
}
