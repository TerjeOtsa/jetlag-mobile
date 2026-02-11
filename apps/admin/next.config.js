/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  distDir: '.next-admin',
  transpilePackages: ['@transit/shared']
};

module.exports = nextConfig;