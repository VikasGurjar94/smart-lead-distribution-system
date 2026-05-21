import './globals.css';

export const metadata = {
  title: 'Prowider — Lead Distribution System',
  description: 'Mini lead distribution system with fair allocation, real-time updates, and webhook idempotency',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <nav className="nav">
          <div className="nav-inner">
            <a href="/" className="nav-brand">
              Prowider <span>Lead Distribution</span>
            </a>
            <div className="nav-links">
              <a href="/request-service">Submit Lead</a>
              <a href="/dashboard">Dashboard</a>
              <a href="/test-tools">Test Tools</a>
            </div>
          </div>
        </nav>
        <main>{children}</main>
      </body>
    </html>
  );
}
