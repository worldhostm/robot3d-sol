import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@robolens/viewer', '@robolens/shared'],
  // GLB·매니페스트는 버전 포함 불변 키로 배포한다(계획서 8.4). 픽스처는 개발용이라 짧게.
  async headers() {
    return [
      {
        source: '/fixtures/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }],
      },
    ];
  },
};

export default nextConfig;
