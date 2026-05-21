'use client';

import { useState, useEffect, useCallback } from 'react';
import { io } from 'socket.io-client';

export default function DashboardPage() {
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(null);

  const fetchProviders = useCallback(async () => {
    try {
      const res = await fetch('/api/providers');
      const data = await res.json();
      if (data.success) {
        setProviders(data.data);
        setLastUpdate(new Date().toLocaleTimeString());
      }
    } catch (err) {
      console.error('Failed to fetch providers:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial fetch
    fetchProviders();

    // Connect to Socket.IO for real-time updates
    const socket = io({
      // Connect to the same host (custom server)
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      console.log('[Dashboard] Socket connected:', socket.id);
      setConnected(true);
    });

    socket.on('disconnect', () => {
      console.log('[Dashboard] Socket disconnected');
      setConnected(false);
    });

    // Re-fetch data when a new lead is assigned
    socket.on('lead:assigned', (data) => {
      console.log('[Dashboard] New lead assigned:', data);
      fetchProviders();
    });

    // Re-fetch data when quota is reset
    socket.on('quota:reset', (data) => {
      console.log('[Dashboard] Quota reset:', data);
      fetchProviders();
    });

    return () => {
      socket.disconnect();
    };
  }, [fetchProviders]);

  if (loading) {
    return (
      <div className="container">
        <div className="page-header">
          <h1>Provider Dashboard</h1>
        </div>
        <div style={{ textAlign: 'center', padding: '40px' }}>
          <span className="spinner" style={{ width: '32px', height: '32px', borderWidth: '3px' }} />
          <p style={{ color: 'var(--text-muted)', marginTop: '16px' }}>Loading dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h1>Provider Dashboard</h1>
            <p>Real-time view of all provider assignments and quotas</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div className="live-indicator">
              <span className="live-dot" style={{ background: connected ? 'var(--success)' : 'var(--danger)' }} />
              {connected ? 'Live' : 'Disconnected'}
            </div>
            {lastUpdate && (
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                Updated: {lastUpdate}
              </span>
            )}
            <button className="btn btn-outline" onClick={fetchProviders} style={{ padding: '6px 14px', fontSize: '13px' }}>
              ↻ Refresh
            </button>
          </div>
        </div>
      </div>

      <div className="provider-grid">
        {providers.map((provider) => (
          <div key={provider.providerId} className="provider-card">
            <div className="provider-card-header">
              <span className="provider-name">{provider.name}</span>
              <span className={`badge ${
                provider.remainingQuota === 0 ? 'badge-danger' :
                provider.remainingQuota <= 3 ? 'badge-warning' :
                'badge-success'
              }`}>
                {provider.remainingQuota === 0 ? 'Quota Full' :
                 `${provider.remainingQuota} remaining`}
              </span>
            </div>

            <div className="provider-stats">
              <div className="stat">
                <div className="stat-value">{provider.monthlyQuota}</div>
                <div className="stat-label">Monthly Quota</div>
              </div>
              <div className="stat">
                <div className="stat-value" style={{ color: 'var(--primary)' }}>
                  {provider.leadsReceived}
                </div>
                <div className="stat-label">Leads Received</div>
              </div>
              <div className="stat">
                <div className="stat-value" style={{ color: provider.remainingQuota === 0 ? 'var(--danger)' : 'var(--success)' }}>
                  {provider.remainingQuota}
                </div>
                <div className="stat-label">Remaining</div>
              </div>
            </div>

            <div className="provider-leads">
              {provider.assignedLeads.length === 0 ? (
                <div className="no-leads">No leads assigned yet</div>
              ) : (
                provider.assignedLeads.map((item) => (
                  <div key={item.assignmentId} className="lead-item">
                    <div>
                      <div className="lead-name">
                        {item.lead?.name || 'Unknown'}
                      </div>
                      <div className="lead-meta">
                        {item.lead?.phone} • {item.lead?.city} • Service {item.serviceId}
                      </div>
                    </div>
                    <div className="lead-meta">
                      {new Date(item.assignedAt).toLocaleDateString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
