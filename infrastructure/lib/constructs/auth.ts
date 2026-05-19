import { aws_iam as iam, aws_ses as ses } from 'aws-cdk-lib';
import { Construct } from 'constructs';

export interface AuthConstructProps {
  /**
   * Domain to register with SES as a sending identity. The construct creates
   * a CfnEmailIdentity for it; verification (DKIM CNAME records, etc.) must
   * happen out of band. Set `createEmailIdentity` to false to skip.
   */
  readonly sendingDomain: string;
  readonly fromAddress: string;
  /** When false, the SES email identity is not created. Default true. */
  readonly createEmailIdentity?: boolean;
}

/**
 * SES sending identity for OTP emails plus a managed policy granting
 * `ses:SendEmail` / `ses:SendRawEmail` from the configured from-address.
 */
export class AuthConstruct extends Construct {
  public readonly sesSendPolicy: iam.ManagedPolicy;
  public readonly emailIdentity?: ses.CfnEmailIdentity;
  public readonly fromAddress: string;

  constructor(scope: Construct, id: string, props: AuthConstructProps) {
    super(scope, id);

    this.fromAddress = props.fromAddress;

    // Optional SES domain identity. If the domain cannot be verified, set
    // createEmailIdentity=false and verify a single email address manually.
    if (props.createEmailIdentity !== false) {
      this.emailIdentity = new ses.CfnEmailIdentity(this, 'DomainIdentity', {
        emailIdentity: props.sendingDomain,
      });
    }

    this.sesSendPolicy = new iam.ManagedPolicy(this, 'SesSendPolicy', {
      description: 'Allows ContentForge Lambdas to send transactional email via SES.',
      statements: [
        new iam.PolicyStatement({
          effect: iam.Effect.ALLOW,
          actions: ['ses:SendEmail', 'ses:SendRawEmail'],
          resources: ['*'],
          conditions: {
            StringEquals: {
              'ses:FromAddress': props.fromAddress,
            },
          },
        }),
      ],
    });
  }
}
