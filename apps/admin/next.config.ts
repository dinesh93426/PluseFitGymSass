import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@fitledger/shared', '@fitledger/ui', '@fitledger/sdk'],
};

export default nextConfig;

