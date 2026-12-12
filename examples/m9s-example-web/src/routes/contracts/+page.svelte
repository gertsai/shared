<!-- SPDX-License-Identifier: Apache-2.0 -->
<script lang="ts">
  import { enhance } from '$app/forms';
  import { m } from '$lib/i18n';
  import type { PageProps } from './$types';

  let { form }: PageProps = $props();
  let pending = $state(false);
  let open = $state(false);
  const result = $derived(form && 'result' in form ? form.result : null);
  const failed = $derived(Boolean(form && 'failed' in form && form.failed));
</script>

<svelte:head>
  <title>{m.contracts_page_title()} · m9s-example</title>
  <meta name="description" content={m.contracts_page_subtitle()} />
</svelte:head>

<section class="space-y-8">
  <header class="contracts-header">
    <div class="min-w-0">
      <p class="eyebrow">{m.contracts_eyebrow()}</p>
      <h1 class="mt-2 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
        {m.contracts_page_title()}
      </h1>
      <p class="mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
        {m.contracts_page_subtitle()}
      </p>
    </div>
    <div class="run-stamp" aria-label={m.contracts_run_status()}>
      <span class="stamp-dot" aria-hidden="true"></span>
      <span
        >{pending
          ? m.contracts_running()
          : result
            ? m.contracts_status_complete()
            : m.contracts_status_idle()}</span
      >
    </div>
  </header>

  <div class="workbench-grid">
    <aside class="run-panel" aria-labelledby="run-heading">
      <div class="panel-kicker"><span>01</span> / {m.contracts_control_label()}</div>
      <h2 id="run-heading" class="mt-3 text-lg font-semibold text-slate-950">
        {m.contracts_run_heading()}
      </h2>
      <p class="mt-2 text-sm leading-6 text-slate-600">{m.contracts_run_explainer()}</p>
      <form
        method="POST"
        use:enhance={() => {
          pending = true;
          return async ({ update }) => {
            await update();
            pending = false;
          };
        }}
        class="mt-6"
      >
        <button type="submit" class="run-button" disabled={pending} aria-describedby="run-note">
          {#if pending}<span class="spinner" aria-hidden="true"
            ></span>{m.contracts_running()}{:else}<span aria-hidden="true">↻</span
            >{m.contracts_run_button()}{/if}
        </button>
      </form>
      <p id="run-note" class="mt-3 text-xs leading-5 text-slate-500">{m.contracts_run_note()}</p>
      {#if failed}
        <p
          class="mt-5 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
          role="alert"
        >
          {form && 'configuration' in form && form.configuration ? m.contracts_config_error() : m.contracts_error()}
        </p>
      {/if}
      {#if result}
        <p
          class="mt-5 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
          role="status"
        >
          {m.contracts_success()}
        </p>
      {/if}
      <div class="scope-note mt-7">
        <span class="scope-mark" aria-hidden="true">◎</span>
        <div>
          <strong>{m.contracts_scope_title()}</strong>
          <p>{m.contracts_scope_body()}</p>
        </div>
      </div>
    </aside>

    <div class="min-w-0 space-y-5">
      {#if result}
        <section class="result-panel" aria-labelledby="solid-heading" data-testid="contracts-solid">
          <div class="panel-kicker"><span>02</span> / {m.contracts_solid_kicker()}</div>
          <div class="mt-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="solid-heading" class="text-xl font-semibold text-slate-950">
                {m.contracts_solid_title()}
              </h2>
              <p class="mt-1 text-sm text-slate-600">{m.contracts_solid_intro()}</p>
            </div>
            <span class="metric-chip">{result.solid.resultChunkCount} {m.contracts_chunks()}</span>
          </div>

          <div class="timeline" aria-label={m.contracts_timeline_label()}>
            <div class="timeline-rail" aria-hidden="true"></div>
            {#each result.solid.progress as event, index (index)}
              <div class="timeline-step">
                <span class="timeline-node" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span
                >
                <div>
                  <span class="timeline-event">{event}</span><span class="timeline-index"
                    >{m.contracts_event_number()} {index + 1}</span
                  >
                </div>
              </div>
            {/each}
          </div>
          <div class="data-grid">
            <article class="data-card">
              <h3>{m.contracts_scoped_readers()}</h3>
              <div class="reader-compare">
                <div>
                  <span class="reader-label">{m.contracts_project_scope()}</span><strong
                    >{result.solid.ids.length} {m.contracts_ids()}</strong
                  ><code>{result.solid.ids.join(' · ') || '—'}</code>
                </div>
                <div>
                  <span class="reader-label">{m.contracts_full_read()}</span><strong
                    >{result.solid.fullReadIds.length} {m.contracts_ids()}</strong
                  ><code>{result.solid.fullReadIds.join(' · ') || '—'}</code>
                </div>
              </div>
              <p class="card-foot">
                {m.contracts_read_counts()} <b>{result.solid.fullReadCalls}</b> · {m.contracts_projection_count()}
                <b>{result.solid.projectionCalls}</b>
              </p>
            </article>
            <article class="data-card">
              <h3>{m.contracts_cleanup_title()}</h3>
              <dl class="compact-list">
                <div>
                  <dt>{m.contracts_scope_closed()}</dt>
                  <dd>{String(result.solid.closed)}</dd>
                </div>
                <div>
                  <dt>{m.contracts_listener_calls()}</dt>
                  <dd>{result.solid.listenerCalls}</dd>
                </div>
                <div>
                  <dt>{m.contracts_late_listener_calls()}</dt>
                  <dd>{result.solid.lateListenerCalls}</dd>
                </div>
              </dl>
              <div class="cleanup-order">
                <span>{m.contracts_cleanup_order()}</span><code
                  >{result.solid.cleanupOrder.join(' → ')}</code
                >
              </div>
            </article>
          </div>
          <div class="saved-line">
            <span>{m.contracts_saved_doc()}</span><code
              >{result.solid.savedDocumentIds.join(', ') || '—'}</code
            ><span>{m.contracts_stored_chunks()} <b>{result.solid.storedChunkCount}</b></span>
          </div>
        </section>

        <section class="result-panel" aria-labelledby="api-heading" data-testid="contracts-api">
          <div class="panel-kicker"><span>03</span> / {m.contracts_api_kicker()}</div>
          <div class="mt-3">
            <h2 id="api-heading" class="text-xl font-semibold text-slate-950">
              {m.contracts_api_title()}
            </h2>
            <p class="mt-1 text-sm text-slate-600">{m.contracts_api_intro()}</p>
          </div>
          <div class="api-grid mt-5">
            <article class="data-card">
              <h3>{m.contracts_nats_title()}</h3>
              <p class="card-note">{m.contracts_nats_note()}</p>
              <ul class="value-list">
                {#each result.api.servers as server (server)}<li><code>{server}</code></li>{/each}
              </ul>
            </article>
            <article class="data-card">
              <h3>{m.contracts_openapi_title()}</h3>
              <p class="card-note">{m.contracts_openapi_note()}</p>
              <ul class="value-list">
                {#each Object.entries(result.api.paths) as [path, operation] (path)}<li>
                    <code>{Object.keys(operation).join(', ').toUpperCase()} {path}</code>
                    <span>{operation.post?.summary}</span>
                  </li>{/each}
              </ul>
            </article>
            <article class="data-card flow-card">
              <h3>{m.contracts_flow_title()}</h3>
              <p class="card-note">{m.contracts_flow_note()}</p>
              <div class="flow-values">
                <div>
                  <strong>{result.api.flowControl.maxMessages}</strong><span
                    >{m.contracts_max_messages()}</span
                  >
                </div>
                <div>
                  <strong>{result.api.flowControl.maxBytes}</strong><span>{m.contracts_max_bytes()}</span
                  >
                </div>
              </div>
            </article>
          </div>
        </section>

        <details class="raw-panel" bind:open>
          <summary
            ><span class="panel-kicker"><span>04</span> / {m.contracts_raw_title()}</span><span
              class="raw-hint">{m.contracts_raw_hint()}</span
            ></summary
          >
          <pre aria-label={m.contracts_raw_json()}><code>{JSON.stringify(result, null, 2)}</code></pre>
        </details>
      {:else if !failed && !pending}
        <div class="empty-state" data-testid="contracts-empty">
          <div class="empty-mark" aria-hidden="true">⌁</div>
          <p class="eyebrow">{m.contracts_waiting_label()}</p>
          <h2>{m.contracts_empty_title()}</h2>
          <p>{m.contracts_empty_body()}</p>
          <div class="empty-trail" aria-label={m.contracts_flow_guide()}>
            <span>{m.contracts_step_run()}</span><i aria-hidden="true">→</i><span
              >{m.contracts_step_observe()}</span
            ><i aria-hidden="true">→</i><span>{m.contracts_step_inspect()}</span>
          </div>
        </div>
      {/if}
    </div>
  </div>
</section>

<style>
  .contracts-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 2rem;
  }
  .eyebrow,
  .panel-kicker {
    font:
      600 0.68rem/1.2 ui-monospace,
      SFMono-Regular,
      Menlo,
      monospace;
    letter-spacing: 0.13em;
    text-transform: uppercase;
    color: #69756f;
  }
  .panel-kicker span {
    color: #bd5d37;
  }
  .run-stamp {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    white-space: nowrap;
    border: 1px solid #d5ddd7;
    background: #f8faf8;
    border-radius: 999px;
    padding: 0.55rem 0.8rem;
    font:
      600 0.7rem ui-monospace,
      monospace;
    color: #47534d;
  }
  .stamp-dot {
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background: #c66a42;
  }
  .workbench-grid {
    display: grid;
    grid-template-columns: minmax(15rem, 0.72fr) minmax(0, 1.8fr);
    gap: 1.25rem;
    align-items: start;
  }
  .run-panel,
  .result-panel,
  .empty-state,
  .raw-panel {
    border: 1px solid #d9dfd9;
    background: #fff;
    border-radius: 0.75rem;
    box-shadow: 0 10px 24px #17251b08;
  }
  .run-panel {
    padding: 1.4rem;
    position: sticky;
    top: 6rem;
  }
  .run-button {
    display: flex;
    width: 100%;
    justify-content: center;
    align-items: center;
    gap: 0.6rem;
    border: 1px solid #984b30;
    border-radius: 0.45rem;
    background: #a95637;
    padding: 0.78rem 1rem;
    color: #fff;
    font-size: 0.88rem;
    font-weight: 650;
    transition:
      background 0.16s,
      transform 0.16s;
  }
  .run-button:hover:not(:disabled) {
    background: #88422b;
    transform: translateY(-1px);
  }
  .run-button:focus-visible,
  summary:focus-visible {
    outline: 3px solid #d89572;
    outline-offset: 3px;
  }
  .run-button:disabled {
    opacity: 0.68;
    cursor: wait;
  }
  .spinner {
    width: 0.9rem;
    height: 0.9rem;
    border: 2px solid #ffffff66;
    border-top-color: white;
    border-radius: 50%;
    animation: spin 0.7s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .scope-note {
    display: flex;
    gap: 0.7rem;
    border-top: 1px solid #e8ece8;
    padding-top: 1rem;
    color: #536058;
    font-size: 0.75rem;
    line-height: 1.5;
  }
  .scope-note strong {
    color: #26332b;
  }
  .scope-note p {
    margin-top: 0.25rem;
  }
  .scope-mark {
    font-size: 1.3rem;
    color: #bc6948;
  }
  .result-panel {
    padding: 1.4rem;
  }
  .metric-chip {
    border: 1px solid #dbe5d8;
    border-radius: 999px;
    background: #f4f8f2;
    padding: 0.4rem 0.7rem;
    color: #3e6141;
    font:
      600 0.7rem ui-monospace,
      monospace;
  }
  .timeline {
    position: relative;
    display: flex;
    gap: 0;
    overflow-x: auto;
    margin: 1.5rem 0 1.3rem;
    padding: 0.1rem 0 0.4rem;
  }
  .timeline-rail {
    position: absolute;
    height: 1px;
    left: 1.3rem;
    right: 2rem;
    top: 1.05rem;
    background: #d6ded7;
  }
  .timeline-step {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: flex-start;
    gap: 0.6rem;
    min-width: 9rem;
    flex: 1;
  }
  .timeline-node {
    display: grid;
    place-items: center;
    flex: none;
    width: 2.1rem;
    height: 2.1rem;
    border: 1px solid #bdc9bd;
    border-radius: 50%;
    background: #f8faf7;
    color: #9b5438;
    font:
      600 0.63rem ui-monospace,
      monospace;
  }
  .timeline-event {
    display: block;
    padding-top: 0.12rem;
    color: #2f3c33;
    font:
      600 0.7rem ui-monospace,
      monospace;
  }
  .timeline-index {
    display: block;
    margin-top: 0.25rem;
    color: #89928b;
    font-size: 0.65rem;
  }
  .data-grid,
  .api-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }
  .data-card {
    min-width: 0;
    border: 1px solid #e0e5e0;
    border-radius: 0.55rem;
    background: #fbfcfa;
    padding: 1rem;
  }
  .data-card h3 {
    font-size: 0.77rem;
    font-weight: 700;
    color: #354239;
  }
  .reader-compare {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.6rem;
    margin-top: 0.8rem;
  }
  .reader-compare > div {
    min-width: 0;
    border-left: 2px solid #d8a28b;
    padding-left: 0.6rem;
  }
  .reader-label {
    display: block;
    color: #78837b;
    font-size: 0.65rem;
  }
  .reader-compare strong {
    display: block;
    margin: 0.25rem 0;
    color: #25332a;
    font-size: 0.82rem;
  }
  .reader-compare code,
  .cleanup-order code,
  .saved-line code {
    display: block;
    overflow-wrap: anywhere;
    color: #53615a;
    font:
      0.66rem/1.6 ui-monospace,
      SFMono-Regular,
      Menlo,
      monospace;
  }
  .card-foot,
  .card-note {
    margin-top: 0.75rem;
    color: #78837b;
    font-size: 0.68rem;
    line-height: 1.5;
  }
  .card-foot b {
    color: #37473d;
    font-family: ui-monospace, monospace;
  }
  .compact-list {
    margin-top: 0.65rem;
  }
  .compact-list div {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    border-top: 1px solid #e9ede9;
    padding: 0.4rem 0;
    font-size: 0.7rem;
  }
  .compact-list dt {
    color: #738077;
  }
  .compact-list dd {
    color: #334238;
    font:
      600 0.68rem ui-monospace,
      monospace;
  }
  .cleanup-order {
    display: grid;
    gap: 0.25rem;
    border-top: 1px solid #e9ede9;
    padding-top: 0.55rem;
    color: #738077;
    font-size: 0.67rem;
  }
  .saved-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem 1rem;
    margin-top: 0.75rem;
    padding: 0.7rem 0.8rem;
    background: #f5f7f4;
    color: #66736a;
    font-size: 0.68rem;
  }
  .saved-line code {
    display: inline;
    padding: 0;
  }
  .api-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .value-list {
    margin-top: 0.75rem;
    display: grid;
    gap: 0.5rem;
  }
  .value-list li {
    min-width: 0;
    display: grid;
    gap: 0.2rem;
    border-top: 1px solid #e9ede9;
    padding-top: 0.45rem;
  }
  .value-list code {
    overflow-wrap: anywhere;
    color: #985137;
    font:
      600 0.7rem ui-monospace,
      monospace;
  }
  .value-list span {
    overflow-wrap: anywhere;
    color: #758078;
    font:
      0.62rem/1.45 ui-monospace,
      monospace;
  }
  .flow-values {
    display: flex;
    gap: 1rem;
    margin-top: 0.8rem;
  }
  .flow-values div {
    display: grid;
    gap: 0.2rem;
  }
  .flow-values strong {
    color: #9e5032;
    font:
      600 1.25rem ui-monospace,
      monospace;
  }
  .flow-values span {
    color: #748077;
    font-size: 0.66rem;
  }
  .raw-panel {
    overflow: hidden;
  }
  .raw-panel summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    cursor: pointer;
    padding: 1rem 1.2rem;
    list-style: none;
  }
  .raw-panel summary::-webkit-details-marker {
    display: none;
  }
  .raw-hint {
    color: #829087;
    font-size: 0.7rem;
  }
  .raw-panel pre {
    max-height: 30rem;
    overflow: auto;
    border-top: 1px solid #e4e9e4;
    background: #f7f9f6;
    padding: 1rem;
    color: #34443a;
    font:
      0.68rem/1.6 ui-monospace,
      monospace;
  }
  .empty-state {
    min-height: 26rem;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
    padding: clamp(1.5rem, 5vw, 3rem);
    background: linear-gradient(130deg, #fff 55%, #f7f8f4);
  }
  .empty-mark {
    margin-bottom: 1.4rem;
    color: #bc6948;
    font-size: 2.8rem;
    line-height: 1;
  }
  .empty-state h2 {
    margin-top: 0.5rem;
    color: #25332a;
    font-size: 1.25rem;
    font-weight: 650;
  }
  .empty-state > p:last-of-type {
    max-width: 28rem;
    margin-top: 0.5rem;
    color: #6b786f;
    font-size: 0.85rem;
    line-height: 1.6;
  }
  .empty-trail {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-top: 2rem;
    color: #536057;
    font:
      0.66rem ui-monospace,
      monospace;
  }
  .empty-trail i {
    color: #c17a5b;
    font-style: normal;
  }
  @media (max-width: 850px) {
    .workbench-grid {
      grid-template-columns: 1fr;
    }
    .run-panel {
      position: static;
    }
    .api-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .flow-card {
      grid-column: span 2;
    }
  }
  @media (max-width: 560px) {
    .contracts-header {
      display: block;
    }
    .run-stamp {
      display: inline-flex;
      margin-top: 1rem;
    }
    .run-panel,
    .result-panel {
      padding: 1rem;
    }
    .data-grid,
    .api-grid {
      grid-template-columns: 1fr;
    }
    .flow-card {
      grid-column: auto;
    }
    .reader-compare {
      grid-template-columns: 1fr;
    }
    .timeline-step {
      min-width: 8rem;
    }
    .raw-panel summary {
      align-items: flex-start;
      flex-direction: column;
    }
    .empty-trail {
      gap: 0.4rem;
      font-size: 0.57rem;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation: none;
    }
    .run-button {
      transition: none;
    }
  }
</style>
