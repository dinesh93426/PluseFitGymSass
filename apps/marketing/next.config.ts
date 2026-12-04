import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'export',
  transpilePackages: ['@fitledger/shared', '@fitledger/ui'],
};

export default nextConfig;

