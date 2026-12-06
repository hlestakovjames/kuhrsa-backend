import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHash, createHmac } from 'node:crypto';

@Injectable()
export class R2StorageService {
  private config() {
    const accountId = process.env.CLOUDFLARE_R2_ACCOUNT_ID?.trim();
    const bucket = process.env.CLOUDFLARE_R2_BUCKET?.trim();
    const accessKey = process.env.CLOUDFLARE_R2_ACCESS_KEY_ID?.trim();
    const secretKey = process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY?.trim();
    if (!accountId || !bucket || !accessKey || !secretKey) throw new ServiceUnavailableException('Cloudflare R2 storage is not configured.');
    return { accountId, bucket, accessKey, secretKey };
  }

  private hmac(key: Buffer | string, value: string) {
    return createHmac('sha256', key).update(value, 'utf8').digest();
  }

  private encodePath(value: string) {
    return value.split('/').map((part) => encodeURIComponent(part)).join('/');
  }

  sign(method: 'PUT' | 'GET' | 'HEAD' | 'DELETE', objectKey: string, expiresSeconds = 300) {
    const { accountId, bucket, accessKey, secretKey } = this.config();
    const host = `${accountId}.r2.cloudflarestorage.com`;
    const amzDate = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const date = amzDate.slice(0, 8);
    const scope = `${date}/auto/s3/aws4_request`;
    const path = `/${this.encodePath(bucket)}/${this.encodePath(objectKey)}`;
    const params: Record<string, string> = {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': `${accessKey}/${scope}`,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': String(expiresSeconds),
      'X-Amz-SignedHeaders': 'host',
    };
    const query = Object.keys(params).sort().map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`).join('&');
    const canonical = [method, path, query, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
    const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, createHash('sha256').update(canonical).digest('hex')].join('\n');
    const kDate = this.hmac(`AWS4${secretKey}`, date);
    const kRegion = this.hmac(kDate, 'auto');
    const kService = this.hmac(kRegion, 's3');
    const kSigning = this.hmac(kService, 'aws4_request');
    const signature = createHmac('sha256', kSigning).update(toSign).digest('hex');
    return `https://${host}${path}?${query}&X-Amz-Signature=${signature}`;
  }

  async verifyObject(objectKey: string, expectedSize: number, expectedType: string) {
    const response = await fetch(this.sign('HEAD', objectKey, 60), { method: 'HEAD' });
    if (!response.ok) throw new Error('Uploaded object could not be verified in R2.');
    const size = Number(response.headers.get('content-length'));
    const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    if (size !== expectedSize || type !== expectedType.toLowerCase()) throw new Error('Uploaded file metadata does not match the upload authorization.');
  }

  async downloadObject(objectKey: string): Promise<Buffer> {
    const response = await fetch(this.sign('GET', objectKey, 60));
    if (!response.ok) throw new Error('Uploaded object could not be retrieved from R2 for scanning.');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength > 10 * 1024 * 1024) throw new Error('Attachment exceeds the scanning size limit.');
    return bytes;
  }

  async deleteObject(objectKey: string) {
    const response = await fetch(this.sign('DELETE', objectKey, 60), { method: 'DELETE' });
    if (!response.ok && response.status !== 404) throw new Error('Unable to remove object from R2.');
  }
}
