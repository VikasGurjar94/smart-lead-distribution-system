import Link from 'next/link';

export default function Home() {
  return (
    <div className="container" style={{ paddingTop: '60px', textAlign: 'center' }}>
      <h1 style={{ fontSize: '36px', marginBottom: '16px' }}>
        Prowider Lead Distribution
      </h1>
      <p style={{ color: 'var(--text-muted)', fontSize: '16px', marginBottom: '40px', maxWidth: '600px', margin: '0 auto 40px' }}>
        Automated lead assignment system with fair round-robin allocation,
        real-time dashboard updates, and idempotent webhook processing.
      </p>
      <div style={{ display: 'flex', gap: '16px', justifyContent: 'center', flexWrap: 'wrap' }}>
        <Link href="/request-service" className="btn btn-primary" style={{ padding: '14px 28px', fontSize: '16px' }}>
          Submit a Lead
        </Link>
        <Link href="/dashboard" className="btn btn-outline" style={{ padding: '14px 28px', fontSize: '16px' }}>
          Provider Dashboard
        </Link>
        <Link href="/test-tools" className="btn btn-outline" style={{ padding: '14px 28px', fontSize: '16px' }}>
          Test Tools
        </Link>
      </div>

      <div style={{ marginTop: '60px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '20px', maxWidth: '900px', margin: '60px auto 0' }}>
        <div className="card">
          <h3 style={{ marginBottom: '8px', color: 'var(--primary)' }}>Fair Allocation</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px' }}>
            Round-robin distribution with mandatory provider rules. Allocation state persists across restarts.
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginBottom: '8px', color: 'var(--success)' }}>Real-Time Updates</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px' }}>
            Socket.IO powered dashboard that reflects new assignments instantly without page refresh.
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginBottom: '8px', color: 'var(--warning)' }}>Concurrency Safe</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '13px' }}>
            MongoDB transactions ensure correct allocation even under simultaneous lead submissions.
          </p>
        </div>
      </div>
    </div>
  );
}
