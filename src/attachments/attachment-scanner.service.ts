import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ObjectStorageService } from './object-storage.service';

export type AttachmentScanResult = 'CLEAN' | 'INFECTED' | 'UNAVAILABLE';

@Injectable()
export class AttachmentScannerService {
  constructor(private readonly storage: ObjectStorageService) {}

  isConfigured() {
    return Boolean(process.env.ATTACHMENT_SCANNER_URL?.trim() && process.env.ATTACHMENT_SCANNER_TOKEN?.trim());
  }

  async scan(objectKey: string, fileName: string, contentType: string): Promise<AttachmentScanResult> {
    const endpoint = process.env.ATTACHMENT_SCANNER_URL?.trim();
    const token = process.env.ATTACHMENT_SCANNER_TOKEN?.trim();
    if (!endpoint || !token) return 'UNAVAILABLE';

    let parsed: URL;
    try {
      parsed = new URL(endpoint);
    } catch {
      throw new ServiceUnavailableException('Attachment scanner URL is invalid.');
    }
    const isLocalHttp = parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !isLocalHttp) {
      throw new ServiceUnavailableException('Attachment scanner must use HTTPS outside localhost.');
    }

    const bytes = await this.storage.downloadObject(objectKey);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetch(parsed, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/octet-stream',
          'X-Attachment-Name': encodeURIComponent(fileName),
          'X-Attachment-Content-Type': contentType,
        },
        body: new Uint8Array(bytes),
        signal: controller.signal,
      });
      if (!response.ok) throw new ServiceUnavailableException('Attachment scanner did not accept the file.');
      const result = await response.json() as { status?: unknown };
      if (result.status === 'clean') return 'CLEAN';
      if (result.status === 'infected') return 'INFECTED';
      throw new ServiceUnavailableException('Attachment scanner returned an unrecognized result.');
    } finally {
      clearTimeout(timeout);
    }
  }
}
