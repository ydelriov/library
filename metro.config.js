// https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// expo-sqlite on the web ships its engine as a .wasm file (Historia 1.7).
if (!config.resolver.assetExts.includes('wasm')) config.resolver.assetExts.push('wasm');

// Same cross-origin isolation headers as public/_headers, so `expo start --web` behaves like the
// deployed site (SharedArrayBuffer and OPFS need `crossOriginIsolated`).
const previousEnhancer = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (metroMiddleware, server) => {
  const middleware = previousEnhancer
    ? previousEnhancer(metroMiddleware, server)
    : metroMiddleware;
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    return middleware(req, res, next);
  };
};

module.exports = config;
