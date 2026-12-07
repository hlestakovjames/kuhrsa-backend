import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHash, createHmac } from 'node:crypto';

const MAX_OBJECT_BYTES = 10 * 1024 * 1024;

@Injectable()
export class ObjectStorageService {
  private config() {
    const endpointValue = process.env.NEON_STORAGE_ENDPOINT?.trim();
    const bucket = process.env.NEON_STORAGE_BUCKET?.trim();
    const accessKey = process.env.NEON_STORAGE_ACCESS_KEY_ID?.trim();
    const secretKey = process.env.NEON_STORAGE_SECRET_ACCESS_KEY?.trim();
    const region = process.env.NEON_STORAGE_REGION?.trim();

    if (!endpointValue || !bucket || !accessKey || !secretKey || !region) {
      throw new ServiceUnavailableException('Neon Object Storage is not configured.');
    }

    let endpoint: URL;
    try {
      endpoint = new URL(endpointValue);
    } catch {
      throw new ServiceUnavailableException('Neon Object Storage endpoint is invalid.');
    }
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password ||
        endpoint.search || endpoint.hash || (endpoint.pathname !== '/' && endpoint.pathname !== '')) {
      throw new ServiceUnavailableException('Neon Object Storage endpoint must be an HTTPS origin.');
    }

    return { endpoint, bucket, accessKey, secretKey, region };
  }

  private hmac(key: Buffer | string, value: string) {
    return createHmac('sha256', key).update(value, 'utf8').digest();
  }

  private awsEncode(value: string) {
    return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  }

  private encodePath(value: string) {
    return value.split('/').map((part) => this.awsEncode(part)).join('/');
  }

  sign(method: 'PUT' | 'GET' | 'HEAD' | 'DELETE', objectKey: string, expiresSeconds = 300) {
    const { endpoint, bucket, accessKey, secretKey, region } = this.config();
    const host = endpoint.host;
    const amzDate = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const date = amzDate.slice(0, 8);
    const scope = `${date}/${region}/s3/aws4_request`;
    const path = `/${this.encodePath(bucket)}/${this.encodePath(objectKey)}`;
    const endpointPath = endpoint.pathname.replace(/\/+$/, '');
    const canonicalUri = `${endpointPath}${path}` || '/';
    const params: Record<string, string> = {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': `${accessKey}/${scope}`,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': String(expiresSeconds),
      'X-Amz-SignedHeaders': 'host',
    };
    const query = Object.keys(params)
      .map((key) => [this.awsEncode(key), this.awsEncode(params[key])] as const)
      .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
      .map(([key, value]) => `${key}=${value}`)
      .join('&');
    const canonicalRequest = [
      method,
      canonicalUri,
      query,
      `host:${host}\n`,
      'host',
      'UNSIGNED-PAYLOAD',
    ].join('\n');
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      scope,
      createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');
    const dateKey = this.hmac(`AWS4${secretKey}`, date);
    const regionKey = this.hmac(dateKey, region);
    const serviceKey = this.hmac(regionKey, 's3');
    const signingKey = this.hmac(serviceKey, 'aws4_request');
    const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');

    return `${endpoint.origin}${canonicalUri}?${query}&X-Amz-Signature=${signature}`;
  }

  async verifyObject(objectKey: string, expectedSize: number, expectedType: string) {
    const response = await fetch(this.sign('HEAD', objectKey, 60), { method: 'HEAD' });
    if (!response.ok) throw new Error('Uploaded object could not be verified in Neon Object Storage.');
    const size = Number(response.headers.get('content-length'));
    const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    if (size !== expectedSize || type !== expectedType.toLowerCase()) {
      throw new Error('Uploaded file metadata does not match the upload authorization.');
    }
  }

  async downloadObject(objectKey: string): Promise<Buffer> {
    const response = await fetch(this.sign('GET', objectKey, 60));
    if (!response.ok) throw new Error('Uploaded object could not be retrieved from Neon Object Storage.');
    const declaredLength = Number(response.headers.get('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_OBJECT_BYTES) {
      await response.body?.cancel();
      throw new Error('Attachment exceeds the scanning size limit.');
    }
    if (!response.body) throw new Error('Uploaded object response did not contain a readable body.');

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_OBJECT_BYTES) {
          await reader.cancel();
          throw new Error('Attachment exceeds the scanning size limit.');
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total);
  }

  async deleteObject(objectKey: string) {
    const response = await fetch(this.sign('DELETE', objectKey, 60), { method: 'DELETE' });
    if (!response.ok && response.status !== 404) {
      throw new Error('Unable to remove object from Neon Object Storage.');
    }
  }
}
