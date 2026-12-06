const webpack = require('webpack');

function excludeNodeModulesFromSourceMapLoader(rules) {
  for (const rule of rules) {
    if (rule.oneOf) {
      excludeNodeModulesFromSourceMapLoader(rule.oneOf);
      continue;
    }
    const uses = rule.use
      ? Array.isArray(rule.use)
        ? rule.use
        : [rule.use]
      : [];
    const usesSourceMapLoader = uses.some((use) => {
      const loader = typeof use === 'string' ? use : use.loader;
      return typeof loader === 'string' && loader.includes('source-map-loader');
    });
    if (!usesSourceMapLoader) {
      continue;
    }
    const prev = rule.exclude;
    rule.exclude = prev
      ? Array.isArray(prev)
        ? [...prev, /node_modules/]
        : [prev, /node_modules/]
      : /node_modules/;
  }
}

module.exports = {
  webpack: {
    configure: (config) => {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        path: require.resolve('path-browserify'),
        stream: require.resolve('stream-browserify'),
        crypto: require.resolve('crypto-browserify'),
        os: require.resolve('os-browserify/browser'),
        buffer: require.resolve('buffer/'),
        util: require.resolve('util/'),
        events: require.resolve('events/'),
        url: require.resolve('url-browserify'),
        assert: require.resolve('assert/'),
        fs: false,
        net: false,
        tls: false,
        child_process: false,
        constants: require.resolve('constants-browserify'),
        vm: require.resolve('vm-browserify'),
      };
      config.plugins = [
        ...config.plugins,
        new webpack.ProvidePlugin({
          Buffer: ['buffer', 'Buffer'],
          process: 'process/browser',
        }),
      ];
      config.module.rules.push({
        test: /\.m?js$/,
        resolve: {
          fullySpecified: false,
        },
      });
      excludeNodeModulesFromSourceMapLoader(config.module.rules);
      config.ignoreWarnings = [
        ...(config.ignoreWarnings || []),
        /Failed to parse source map/,
      ];
      return config;
    },
  },
};