module.exports = {
  apps: [
    {
      name: "invariagate-server",
      script: "./src/index.mjs",
      instances: 1,
      autorestart: true,
      env: {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: 4200,
        // Set these securely in your VPS shell or PM2 env (never commit secrets!):
        // IG_JWT_SECRET: "...",
        // IG_SUPER_ADMIN_EMAIL: "...",
        // IG_SUPER_ADMIN_PASSWORD: "..."
      }
    }
  ]
};
