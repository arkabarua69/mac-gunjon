module.exports = {
  apps: [{
    name: 'mac-gunjon',
    script: 'server.js',
    instances: 1,
    autorestart: true,
    max_memory_restart: '300M',
    env: { NODE_ENV: 'production' },   // PORT / DATABASE_URL come from .env
  }],
};
