import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { WebSocketLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as route53targets from 'aws-cdk-lib/aws-route53-targets';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import { Construct } from 'constructs';

// NOTE: Deploy this stack to us-east-1 — ACM certs for CloudFront must be in that region
const ROOT_DOMAIN = 'adamsulemanji.com';
const SUBDOMAIN = 'bananas';
const DOMAIN = `${SUBDOMAIN}.${ROOT_DOMAIN}`;

const ROOT = path.join(__dirname, '..', '..');
const SITE = path.join(ROOT, 'out');

// Nothing here costs anything while nobody is playing. Lambda, DynamoDB and
// CloudFront stay inside their always-free allowances; WebSocket messages
// ($1 per million) and a few MB of S3 are the only metered parts.
export class BananasStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // ── Game server ──────────────────────────────────────────────────────

    const table = new dynamodb.Table(this, 'Rooms', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      // The free allowance is 25 provisioned units per region, shared by every
      // table in the account. On-demand tables get no free requests.
      billingMode: dynamodb.BillingMode.PROVISIONED,
      readCapacity: 10,
      writeCapacity: 10,
      timeToLiveAttribute: 'expiresAt',
      removalPolicy: cdk.RemovalPolicy.DESTROY, // rooms only last a few hours
    });

    const handler = new lambda.Function(this, 'GameServer', {
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      handler: 'server/lambda.handler',
      code: lambda.Code.fromAsset(stageServerCode()),
      memorySize: 1024, // more memory also means more CPU, so quicker replies
      timeout: cdk.Duration.seconds(15),
      environment: { TABLE_NAME: table.tableName },
      logGroup: new logs.LogGroup(this, 'GameServerLogs', {
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      }),
    });
    table.grantReadWriteData(handler);

    const socketApi = new apigw.WebSocketApi(this, 'SocketApi', {
      apiName: 'bananas',
      defaultRouteOptions: { integration: new WebSocketLambdaIntegration('Message', handler) },
      disconnectRouteOptions: {
        integration: new WebSocketLambdaIntegration('Disconnect', handler),
      },
    });
    // The stage name is the URL path, so CloudFront can serve it at /ws.
    const stage = new apigw.WebSocketStage(this, 'SocketStage', {
      webSocketApi: socketApi,
      stageName: 'ws',
      autoDeploy: true,
      throttle: { rateLimit: 100, burstLimit: 200 }, // also caps what abuse could cost
    });
    stage.grantManagementApiAccess(handler);
    handler.addEnvironment('CALLBACK_URL', stage.callbackUrl);

    // ── Website ──────────────────────────────────────────────────────────

    const bucket = new s3.Bucket(this, 'Site', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const zone = route53.HostedZone.fromLookup(this, 'HostedZone', { domainName: ROOT_DOMAIN });
    const certificate = new acm.Certificate(this, 'Certificate', {
      domainName: DOMAIN,
      validation: acm.CertificateValidation.fromDns(zone),
    });

    // The exported site has /game.html; visitors ask for /game.
    const addHtmlExtension = new cloudfront.Function(this, 'AddHtmlExtension', {
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var request = event.request;
  if (request.uri.endsWith('/')) request.uri += 'index.html';
  else if (!request.uri.split('/').pop().includes('.')) request.uri += '.html';
  return request;
}`),
    });

    const distribution = new cloudfront.Distribution(this, 'Distribution', {
      comment: 'bananas',
      domainNames: [DOMAIN],
      certificate,
      defaultRootObject: 'index.html',
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        functionAssociations: [
          {
            function: addHtmlExtension,
            eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
          },
        ],
      },
      additionalBehaviors: {
        '/ws': {
          origin: new origins.HttpOrigin(
            `${socketApi.apiId}.execute-api.${this.region}.amazonaws.com`
          ),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        },
      },
      // S3 answers 403 for files that don't exist
      errorResponses: [
        { httpStatus: 403, responseHttpStatus: 404, responsePagePath: '/404.html' },
      ],
    });

    // Hashed files first, so new pages never point at scripts that aren't there
    // yet. Old ones are kept for anyone with the previous version still open.
    const hashedFiles = new s3deploy.BucketDeployment(this, 'HashedFiles', {
      sources: [s3deploy.Source.asset(path.join(SITE, '_next', 'static'))],
      destinationBucket: bucket,
      destinationKeyPrefix: '_next/static',
      cacheControl: [s3deploy.CacheControl.fromString('public, max-age=31536000, immutable')],
      prune: false,
    });
    const pages = new s3deploy.BucketDeployment(this, 'Pages', {
      sources: [s3deploy.Source.asset(SITE, { exclude: ['_next/static/**', 'words.txt', '**/.DS_Store', '.DS_Store'] })],
      destinationBucket: bucket,
      cacheControl: [s3deploy.CacheControl.fromString('public, max-age=0, must-revalidate')],
      prune: false,
      distribution,
    });
    pages.node.addDependency(hashedFiles);
    // The dictionary is most of the download and hardly ever changes.
    new s3deploy.BucketDeployment(this, 'Dictionary', {
      sources: [s3deploy.Source.asset(SITE, { exclude: ['.DS_Store', '**', '!words.txt'] })],
      destinationBucket: bucket,
      cacheControl: [s3deploy.CacheControl.fromString('public, max-age=604800')],
      prune: false,
    });

    const target = route53.RecordTarget.fromAlias(new route53targets.CloudFrontTarget(distribution));
    new route53.ARecord(this, 'ARecord', { zone, recordName: SUBDOMAIN, target });
    new route53.AaaaRecord(this, 'AaaaRecord', { zone, recordName: SUBDOMAIN, target });

    new cdk.CfnOutput(this, 'URL', { value: `https://${DOMAIN}` });
  }
}

// Just the server and its word list; it has no npm dependencies to bundle.
function stageServerCode(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bananas-server-'));
  fs.cpSync(path.join(ROOT, 'server'), path.join(dir, 'server'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'public'));
  fs.copyFileSync(path.join(ROOT, 'public', 'words.txt'), path.join(dir, 'public', 'words.txt'));
  return dir;
}
