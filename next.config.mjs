/** @type {import('next').NextConfig} */
const nextConfig = {
  // Required for Socket.IO custom server setup
  // Disable static optimization for pages that need real-time data
  reactStrictMode: true,
};

export default nextConfig;
