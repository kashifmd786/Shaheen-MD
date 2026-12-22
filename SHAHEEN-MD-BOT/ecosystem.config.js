module.exports = {
  apps: [{
    name: 'shaheen-md-bot',
    script: './index.js',
    watch: false,
    autorestart: true,
    max_memory_restart: '2G',
    env: {
      NODE_ENV: 'production',
    },
  }],
};
