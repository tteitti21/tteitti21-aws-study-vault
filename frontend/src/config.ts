export const cloudConfig = {
  region: import.meta.env.VITE_AWS_REGION ?? "REPLACE_WITH_AWS_REGION",
  userPoolId: import.meta.env.VITE_USER_POOL_ID ?? "REPLACE_WITH_USER_POOL_ID",
  userPoolClientId:
    import.meta.env.VITE_USER_POOL_CLIENT_ID ?? "REPLACE_WITH_USER_POOL_CLIENT_ID",
  apiUrl: import.meta.env.VITE_API_URL ?? "REPLACE_WITH_API_URL",
} as const;
