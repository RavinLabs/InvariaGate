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
        DOMAIN: "invertia.faimatrix.com",
        RESEND_FROM: "InvariaGate <noreply@invertia.faimatrix.com>",
        // Set secrets securely in your VPS shell or .env (never commit secrets!):
        // RESEND_API_KEY: "...",
        // IG_JWT_SECRET: "...",
        // IG_SUPER_ADMIN_EMAIL: "...",
        // IG_SUPER_ADMIN_PASSWORD: "..."
      }
    }
  ]
};
