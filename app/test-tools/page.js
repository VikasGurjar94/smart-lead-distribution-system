'use client';

import { useState } from 'react';
import { v4 as uuidv4 } from 'uuid';

export default function TestToolsPage() {
  const [webhookResult, setWebhookResult] = useState(null);
  const [webhookLoading, setWebhookLoading] = useState(false);
  const [multiWebhookResult, setMultiWebhookResult] = useState(null);
  const [multiWebhookLoading, setMultiWebhookLoading] = useState(false);
  const [generateResult, setGenerateResult] = useState(null);
  const [generateLoading, setGenerateLoading] = useState(false);

  // --- Reset Quota (single webhook call) ---
  const handleResetQuota = async () => {
    setWebhookLoading(true);
    setWebhookResult(null);

    try {
      const webhookId = uuidv4();
      const res = await fetch('/api/webhook/reset-quota', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ webhookId }),
      });
      const data = await res.json();
      setWebhookResult({ webhookId, ...data });
    } catch (err) {
      setWebhookResult({ error: err.message });
    } finally {
      setWebhookLoading(false);
    }
  };

  // --- Call webhook multiple times with SAME ID (idempotency test) ---
  const handleMultiWebhook = async () => {
    setMultiWebhookLoading(true);
    setMultiWebhookResult(null);

    const webhookId = uuidv4(); // Same ID for all 5 calls
    const results = [];

    try {
      // Fire 5 requests with the same webhookId concurrently
      const promises = Array.from({ length: 5 }, (_, i) =>
        fetch('/api/webhook/reset-quota', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ webhookId }),
        }).then((res) => res.json())
      );

      const responses = await Promise.allSettled(promises);
      responses.forEach((r, i) => {
        results.push({
          call: i + 1,
          status: r.status,
          data: r.status === 'fulfilled' ? r.value : r.reason?.message,
        });
      });

      setMultiWebhookResult({ webhookId, results });
    } catch (err) {
      setMultiWebhookResult({ error: err.message });
    } finally {
      setMultiWebhookLoading(false);
    }
  };

  // --- Generate 10 leads concurrently ---
  const handleGenerateLeads = async () => {
    setGenerateLoading(true);
    setGenerateResult(null);

    try {
      const res = await fetch('/api/test-tools/generate-leads', {
        method: 'POST',
      });
      const data = await res.json();
      setGenerateResult(data);
    } catch (err) {
      setGenerateResult({ error: err.message });
    } finally {
      setGenerateLoading(false);
    }
  };

  return (
    <div className="container">
      <div className="page-header">
        <h1>Test Tools</h1>
        <p>Webhook simulation and concurrency testing panel</p>
      </div>

      <div className="tools-grid">
        {/* --- Tool 1: Reset Quota --- */}
        <div className="tool-card">
          <h3>🔄 Reset Provider Quota</h3>
          <p>
            Simulates a payment gateway confirming subscription.
            Resets all provider quotas to 10. Each call uses a unique webhook ID.
          </p>
          <button
            className="btn btn-success"
            onClick={handleResetQuota}
            disabled={webhookLoading}
          >
            {webhookLoading ? (
              <><span className="spinner" /> Processing...</>
            ) : (
              'Reset Quota (New Webhook)'
            )}
          </button>
          {webhookResult && (
            <div className="tool-result">
              <pre>{JSON.stringify(webhookResult, null, 2)}</pre>
            </div>
          )}
        </div>

        {/* --- Tool 2: Idempotency Test --- */}
        <div className="tool-card">
          <h3>🔁 Test Webhook Idempotency</h3>
          <p>
            Fires 5 webhook calls simultaneously with the <strong>same webhook ID</strong>.
            Only the first should have effect. Others should return &quot;already processed&quot;.
          </p>
          <button
            className="btn btn-warning"
            onClick={handleMultiWebhook}
            disabled={multiWebhookLoading}
          >
            {multiWebhookLoading ? (
              <><span className="spinner" /> Testing...</>
            ) : (
              'Fire 5 Identical Webhooks'
            )}
          </button>
          {multiWebhookResult && (
            <div className="tool-result">
              <pre>{JSON.stringify(multiWebhookResult, null, 2)}</pre>
            </div>
          )}
        </div>

        {/* --- Tool 3: Generate 10 Leads --- */}
        <div className="tool-card">
          <h3>⚡ Generate 10 Leads</h3>
          <p>
            Creates 10 test leads simultaneously with unique phone numbers,
            cycling through all 3 services. Tests concurrent allocation.
          </p>
          <button
            className="btn btn-danger"
            onClick={handleGenerateLeads}
            disabled={generateLoading}
          >
            {generateLoading ? (
              <><span className="spinner" /> Generating...</>
            ) : (
              'Generate 10 Leads Now'
            )}
          </button>
          {generateResult && (
            <div className="tool-result">
              <pre>{JSON.stringify(generateResult, null, 2)}</pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
