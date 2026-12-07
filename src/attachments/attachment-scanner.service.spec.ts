import { ServiceUnavailableException } from '@nestjs/common';
import { AttachmentScannerService } from './attachment-scanner.service';
import { ObjectStorageService } from './object-storage.service';

describe('AttachmentScannerService', () => {
  let scanner: AttachmentScannerService;
  let storage: { downloadObject: jest.Mock };

  beforeEach(() => {
    delete process.env.ATTACHMENT_SCANNER_URL;
    delete process.env.ATTACHMENT_SCANNER_TOKEN;
    storage = { downloadObject: jest.fn().mockResolvedValue(Buffer.from('test-file')) };
    scanner = new AttachmentScannerService(storage as unknown as ObjectStorageService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.ATTACHMENT_SCANNER_URL;
    delete process.env.ATTACHMENT_SCANNER_TOKEN;
  });

  it('keeps scanning unavailable when scanner credentials are not configured', async () => {
    expect(scanner.isConfigured()).toBe(false);
    await expect(scanner.scan('org/file', 'file.pdf', 'application/pdf')).resolves.toBe('UNAVAILABLE');
    expect(storage.downloadObject).not.toHaveBeenCalled();
  });

  it('sends the complete object to the authenticated scanner and accepts only a clean result', async () => {
    process.env.ATTACHMENT_SCANNER_URL = 'https://scanner.example.test/scan';
    process.env.ATTACHMENT_SCANNER_TOKEN = 'test-token';
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'clean' }), { status: 200 }),
    );

    await expect(scanner.scan('org/file', 'notice.pdf', 'application/pdf')).resolves.toBe('CLEAN');
    expect(storage.downloadObject).toHaveBeenCalledWith('org/file');
    expect(fetch).toHaveBeenCalledWith(
      new URL('https://scanner.example.test/scan'),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-token',
          'Content-Type': 'application/octet-stream',
          'X-Attachment-Content-Type': 'application/pdf',
        }),
        body: Buffer.from('test-file'),
      }),
    );
  });

  it('returns infected only when the scanner explicitly reports infected', async () => {
    process.env.ATTACHMENT_SCANNER_URL = 'https://scanner.example.test/scan';
    process.env.ATTACHMENT_SCANNER_TOKEN = 'test-token';
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'infected' }), { status: 200 }),
    );

    await expect(scanner.scan('org/file', 'notice.pdf', 'application/pdf')).resolves.toBe('INFECTED');
  });

  it('fails closed for unknown scanner results and HTTP errors', async () => {
    process.env.ATTACHMENT_SCANNER_URL = 'https://scanner.example.test/scan';
    process.env.ATTACHMENT_SCANNER_TOKEN = 'test-token';
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'maybe' }), { status: 200 }),
    );
    await expect(scanner.scan('org/file', 'notice.pdf', 'application/pdf')).rejects.toBeInstanceOf(ServiceUnavailableException);

    jest.restoreAllMocks();
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response('unavailable', { status: 503 }));
    await expect(scanner.scan('org/file', 'notice.pdf', 'application/pdf')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rejects a non-HTTPS remote scanner endpoint', async () => {
    process.env.ATTACHMENT_SCANNER_URL = 'http://scanner.example.test/scan';
    process.env.ATTACHMENT_SCANNER_TOKEN = 'test-token';
    await expect(scanner.scan('org/file', 'notice.pdf', 'application/pdf')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
