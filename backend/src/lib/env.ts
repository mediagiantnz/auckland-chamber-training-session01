// Typed, validated access to Lambda environment variables.
// Required vars throw at module load so misconfigured deployments fail fast.

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optional(name: string): string | undefined {
  const value = process.env[name];
  if (value === undefined || value === '') return undefined;
  return value;
}

// Some handlers (e.g. the worker) need the full set; some short-lived utilities
// can tolerate missing values. We expose getters so that the throw only happens
// when a consumer actually reaches for the var.
export const env = {
  get TABLE_NAME(): string {
    return required('TABLE_NAME');
  },
  get JWT_SECRET_ARN(): string {
    return required('JWT_SECRET_ARN');
  },
  get ANTHROPIC_SECRET_ARN(): string {
    return required('ANTHROPIC_SECRET_ARN');
  },
  get ALLOWED_EMAILS_SECRET_ARN(): string {
    return required('ALLOWED_EMAILS_SECRET_ARN');
  },
  get SES_FROM_ADDRESS(): string {
    return required('SES_FROM_ADDRESS');
  },
  get ASSETS_BUCKET(): string {
    return required('ASSETS_BUCKET');
  },
  get WORKER_FN_NAME(): string {
    return required('WORKER_FN_NAME');
  },
  get ENABLE_REAL_ASSETS(): boolean {
    const raw = optional('ENABLE_REAL_ASSETS');
    return raw === 'true' || raw === '1';
  },
  get OPUS_MODEL(): string {
    return required('OPUS_MODEL');
  },
  get HAIKU_MODEL(): string {
    return required('HAIKU_MODEL');
  },
  get AWS_REGION(): string {
    return process.env.AWS_REGION ?? 'ap-southeast-2';
  },
};
