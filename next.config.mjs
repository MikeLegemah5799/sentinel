/** @type {import('next').NextConfig} */
const nextConfig = {
  // Don't let the dev/build process generate AGENTS.md / CLAUDE.md on its own.
  agentRules: false,
};

export default nextConfig;
