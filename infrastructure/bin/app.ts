#!/usr/bin/env node
import { App, Tags } from 'aws-cdk-lib';
import { ContentforgeStack } from '../lib/contentforge-stack.js';

const app = new App();

new ContentforgeStack(app, 'ContentforgeStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? 'ap-southeast-2',
  },
  description: 'ContentForge internal content generation app (AutomateAI).',
});

Tags.of(app).add('ClientName', 'AutomateAI');
Tags.of(app).add('Project', 'ContentForge');
