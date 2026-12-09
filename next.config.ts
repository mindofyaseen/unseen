import type { NextConfig } from "next";

/**
 * Security headers for every response (amplify.jsonc has no headers setting, so the framework sets them).
 * connect-src allows the Amplify backend (its own *.amplify.app host), S3 presigned uploads and
 * AppSync Events (HTTPS and WebSocket) on amazonaws.com.
 */
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.amazonaws.com",
  "media-src 'self' blob: https://*.amazonaws.com",
  "font-src 'self' data:",
  "connect-src 'self' https://*.amplify.app https://*.amazonaws.com wss://*.amazonaws.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Microphone for voice commands and camera for snapping textbook photos, only on our own origin.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), gamepad=(self), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next.js compiles them.
  transpilePackages: ["@unseen/tactile-schema", "@unseen/engine", "@unseen/curriculum", "@unseen/braille", "@unseen/relief"],
  // Browser code reads the Amplify backend URL and publishable key (both safe to expose).
  env: {
    AMPLIFY_BACKEND_URL: process.env.AMPLIFY_BACKEND_URL,
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
