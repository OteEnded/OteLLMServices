import { useEffect, useState } from 'react';
import { getAppConfig, apiUrl } from '../config';

type AiMeta = {
  name: string;
  activeProviderName: string;
  providers: Array<{
    name: string;
    kind: string;
    model: string;
    endpoint: string;
    hasApiKey: boolean;
  }>;
  tools: Array<{
    name: string;
    description: string;
  }>;
  sessionPolicy: {
    maxRecentMessages: number;
    maxToolTraceEntries: number;
    maxToolCalls: number;
  };
};

export default function HomePage() {
  const config = getAppConfig();
  const [meta, setMeta] = useState<AiMeta | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const run = async () => {
      try {
        const response = await fetch(apiUrl('/api/ai/meta'));
        const result = await response.json();

        if (!response.ok || !result?.ok) {
          throw new Error(result?.message || 'Failed to load AI service metadata');
        }

        setMeta(result.data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unexpected error');
      }
    };

    void run();
  }, []);

  return (
    <section className="page-stack">
      <article className="panel feature-hero">
        <div>
          <p className="eyebrow">Runtime config</p>
          <h2>{config.app.name}</h2>
          <p className="muted-copy">{config.app.subtitle}</p>
        </div>
        <div className="pill-row">
          <span className="pill">Frontend: React + Vite</span>
          <span className="pill">Backend: Fastify</span>
          <span className="pill">Agent runtime: local service</span>
        </div>
      </article>

      {error ? <p className="message error">{error}</p> : null}

      <section className="panel-grid">
        <article className="panel">
          <p className="eyebrow">Service flow</p>
          <h3>What this app does now</h3>
          <ul className="clean-list">
            <li>Runs the tool-calling agent logic directly inside the backend service.</li>
            <li>Lets you inspect configured providers, available tools, and memory policy.</li>
            <li>Provides a simple browser console for chat sessions and tool traces.</li>
          </ul>
        </article>

        <article className="panel">
          <p className="eyebrow">Backend status</p>
          <h3>{meta?.name || 'Loading AI service metadata'}</h3>
          <p className="muted-copy">
            {meta
              ? `Active provider is ${meta.activeProviderName} with ${meta.providers.length} configured provider options.`
              : 'Waiting for the backend AI metadata endpoint.'}
          </p>
          <div className="status-card">
            <strong>{meta ? `${meta.tools.length} tools registered` : 'Loading tools'}</strong>
            <span>
              {meta
                ? `Memory policy: ${meta.sessionPolicy.maxRecentMessages} recent messages, ${meta.sessionPolicy.maxToolCalls} tool calls max per request.`
                : 'The service metadata includes tools, providers, and session policy.'}
            </span>
          </div>
        </article>
      </section>

      {meta?.providers?.length ? (
        <article className="panel">
          <p className="eyebrow">Providers</p>
          <h3>Configured backends</h3>
          <ul className="clean-list">
            {meta.providers.map((provider) => (
              <li key={provider.name}>
                {provider.name} ({provider.kind}) using model {provider.model}
              </li>
            ))}
          </ul>
        </article>
      ) : null}
    </section>
  );
}