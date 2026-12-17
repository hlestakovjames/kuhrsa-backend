import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHash, createHmac } from 'node:crypto';

const MAX_MEDIA_BYTES = 100 * 1024 * 1024;

@Injectable()
export class CmsMediaStorageService {
  private readonly corsConfigured = new Set<string>();
  private config() {
    const endpointValue = process.env.AWS_ENDPOINT_URL_S3?.trim();
    const accessKey = process.env.AWS_ACCESS_KEY_ID?.trim();
    const secretKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();
    const region = process.env.AWS_REGION?.trim();
    const stagingBucket = process.env.NEON_MEDIA_STAGING_BUCKET?.trim();
    const publicBucket = process.env.NEON_PUBLIC_MEDIA_BUCKET?.trim();
    if (!endpointValue || !accessKey || !secretKey || !region || !stagingBucket || !publicBucket) {
      throw new ServiceUnavailableException('KUHRSA CMS media storage is not fully configured.');
    }
    let endpoint: URL;
    try { endpoint = new URL(endpointValue); } catch {
      throw new ServiceUnavailableException('Neon Object Storage endpoint is invalid.');
    }
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
      (endpoint.pathname !== '/' && endpoint.pathname !== '')) {
      throw new ServiceUnavailableException('Neon Object Storage endpoint must be an HTTPS origin.');
    }
    return { endpoint, accessKey, secretKey, region, stagingBucket, publicBucket };
  }

  private hmac(key: Buffer | string, value: string) {
    return createHmac('sha256', key).update(value, 'utf8').digest();
  }

  private encode(value: string) {
    return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
      '%' + character.charCodeAt(0).toString(16).toUpperCase(),
    );
  }

  private encodePath(value: string) {
    return value.split('/').map((part) => this.encode(part)).join('/');
  }

  sign(method: 'PUT' | 'GET' | 'HEAD' | 'DELETE', bucket: string, key: string, expiresSeconds = 300) {
    const { endpoint, accessKey, secretKey, region } = this.config();
    const amzDate = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const date = amzDate.slice(0, 8);
    const scope = date + '/' + region + '/s3/aws4_request';
    const canonicalUri = '/' + this.encodePath(bucket) + '/' + this.encodePath(key);
    const params: Record<string, string> = {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': accessKey + '/' + scope,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': String(expiresSeconds),
      'X-Amz-SignedHeaders': 'host',
    };
    const query = Object.keys(params)
      .map((name) => [this.encode(name), this.encode(params[name])] as const)
      .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([name, value]) => name + '=' + value)
      .join('&');
    const canonicalRequest = [method, canonicalUri, query, 'host:' + endpoint.host + '\n', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
    const stringToSign = [
      'AWS4-HMAC-SHA256', amzDate, scope,
      createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');
    const dateKey = this.hmac('AWS4' + secretKey, date);
    const regionKey = this.hmac(dateKey, region);
    const serviceKey = this.hmac(regionKey, 's3');
    const signingKey = this.hmac(serviceKey, 'aws4_request');
    const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');
    return endpoint.origin + canonicalUri + '?' + query + '&X-Amz-Signature=' + signature;
  }


  private signBucketCors(method: 'GET' | 'PUT', bucket: string, expiresSeconds = 60) {
    const { endpoint, accessKey, secretKey, region } = this.config();
    const amzDate = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const date = amzDate.slice(0, 8);
    const scope = date + '/' + region + '/s3/aws4_request';
    const canonicalUri = '/' + this.encodePath(bucket);
    const params: Record<string, string> = {
      cors: '',
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': accessKey + '/' + scope,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': String(expiresSeconds),
      'X-Amz-SignedHeaders': 'host',
    };
    const query = Object.keys(params)
      .map((name) => [this.encode(name), this.encode(params[name])] as const)
      .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([name, value]) => name + '=' + value)
      .join('&');
    const canonicalRequest = [method, canonicalUri, query, 'host:' + endpoint.host + '\n', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
    const stringToSign = [
      'AWS4-HMAC-SHA256', amzDate, scope,
      createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');
    const dateKey = this.hmac('AWS4' + secretKey, date);
    const regionKey = this.hmac(dateKey, region);
    const serviceKey = this.hmac(regionKey, 's3');
    const signingKey = this.hmac(serviceKey, 'aws4_request');
    const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');
    return endpoint.origin + canonicalUri + '?' + query + '&X-Amz-Signature=' + signature;
  }

  async ensureStagingCors() {
    return this.ensureBucketCors(this.config().stagingBucket);
  }

  async ensurePrivateFilesCors() {
    return this.ensureBucketCors(this.privateFilesBucket());
  }

  private privateFilesBucket() {
    return process.env.NEON_PRIVATE_FILES_BUCKET?.trim() || 'kuhrsa-attachments';
  }

  private async ensureBucketCors(bucket: string) {
    if (this.corsConfigured.has(bucket)) return;
    const current = await fetch(this.signBucketCors('GET', bucket), { method: 'GET' });
    if (current.ok) {
      const xml = await current.text();
      if (xml.includes('https://portal.kuhrsa.nexushubgroup.co.ke') && xml.includes('<AllowedMethod>PUT</AllowedMethod>')) {
        this.corsConfigured.add(bucket);
        return;
      }
    } else if (current.status !== 404) {
      throw new ServiceUnavailableException('Could not inspect Neon media bucket CORS configuration.');
    }

    const corsXml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<CORSConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">',
      '<CORSRule>',
      '<AllowedOrigin>https://portal.kuhrsa.nexushubgroup.co.ke</AllowedOrigin>',
      '<AllowedOrigin>http://localhost:3000</AllowedOrigin>',
      '<AllowedOrigin>https://kuhrsa-portal-git-feat-cms-media-library-c71943-hlestakovjames.vercel.app</AllowedOrigin>',
      '<AllowedOrigin>https://kuhrsa-portal-7bsk360iw-hlestakovjames.vercel.app</AllowedOrigin>',
      '<AllowedMethod>PUT</AllowedMethod><AllowedMethod>GET</AllowedMethod><AllowedMethod>HEAD</AllowedMethod>',
      '<AllowedHeader>*</AllowedHeader><ExposeHeader>ETag</ExposeHeader><MaxAgeSeconds>3600</MaxAgeSeconds>',
      '</CORSRule></CORSConfiguration>',
    ].join('');
    const response = await fetch(this.signBucketCors('PUT', bucket), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/xml' },
      body: corsXml,
    });
    if (!response.ok) {
      throw new ServiceUnavailableException('Could not configure browser uploads for the KUHRSA private media bucket.');
    }
    this.corsConfigured.add(bucket);
  }

  uploadUrl(bucket: string, key: string) { return this.sign('PUT', bucket, key, 300); }

  async verifyUpload(bucket: string, key: string, sizeBytes: number, contentType: string) {
    const response = await fetch(this.sign('HEAD', bucket, key, 60), { method: 'HEAD' });
    if (!response.ok) throw new Error('Uploaded media could not be verified in Neon Object Storage.');
    const size = Number(response.headers.get('content-length'));
    const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    if (size !== sizeBytes || type !== contentType.toLowerCase()) {
      throw new Error('Uploaded image metadata does not match its upload authorization.');
    }
  }

  async read(bucket: string, key: string, maxBytes = MAX_MEDIA_BYTES): Promise<Buffer> {
    const response = await fetch(this.sign('GET', bucket, key, 60));
    if (!response.ok || !response.body) throw new Error('Media could not be read from Neon Object Storage.');
    const declaredLength = Number(response.headers.get('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      await response.body.cancel();
      throw new Error('Media exceeds the CMS media size limit.');
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        total += result.value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error('Media exceeds the CMS media size limit.');
        }
        chunks.push(result.value);
      }
    } finally { reader.releaseLock(); }
    return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total);
  }

  async promoteToPublic(stagingKey: string, publicKey: string, contentType: string, maxBytes = MAX_MEDIA_BYTES) {
    const { stagingBucket, publicBucket, endpoint } = this.config();
    const bytes = await this.read(stagingBucket, stagingKey, maxBytes);
    const response = await fetch(this.sign('PUT', publicBucket, publicKey, 300), {
      method: 'PUT',
      headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=31536000, immutable' },
      body: new Uint8Array(bytes),
    });
    if (!response.ok) throw new Error('Could not publish media to the public media bucket.');
    return endpoint.origin + '/' + this.encodePath(publicBucket) + '/' + this.encodePath(publicKey);
  }

  async delete(bucket: string, key: string) {
    const response = await fetch(this.sign('DELETE', bucket, key, 60), { method: 'DELETE' });
    if (!response.ok && response.status !== 404) throw new Error('Could not delete the media object from Neon Object Storage.');
  }

  stagingBucket() { return this.config().stagingBucket; }
  privateFilesBucketName() { return this.privateFilesBucket(); }
  publicBucket() { return this.config().publicBucket; }
}
