import { ServiceUnavailableException } from '@nestjs/common';
import { AttachmentScannerService } from './attachment-scanner.service';

describe('AttachmentScannerService', () => {
  let scanner: AttachmentScannerService;
  const bytes = Buffer.from('%PDF-1.7 test document');

  beforeEach(() => {
    delete process.env.ATTACHMENT_SCANNER_URL;
    delete process.env.ATTACHMENT_SCANNER_TOKEN;
    scanner = new AttachmentScannerService();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.ATTACHMENT_SCANNER_URL;
    delete process.env.ATTACHMENT_SCANNER_TOKEN;
  });

  it('keeps scanning unavailable when scanner credentials are not configured', async () => {
    expect(scanner.isConfigured()).toBe(false);
    await expect(scanner.scan(bytes, 'file.pdf', 'application/pdf')).resolves.toBe('UNAVAILABLE');
  });

  it('sends the verified bytes to the authenticated scanner and accepts only a clean result', async () => {
    process.env.ATTACHMENT_SCANNER_URL = 'https://scanner.example.test/scan';
    process.env.ATTACHMENT_SCANNER_TOKEN = 'test-token';
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'clean' }), { status: 200 }),
    );

    await expect(scanner.scan(bytes, 'notice.pdf', 'application/pdf')).resolves.toBe('CLEAN');
    expect(fetch).toHaveBeenCalledWith(
      new URL('https://scanner.example.test/scan'),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-token',
          'Content-Type': 'application/octet-stream',
          'X-Attachment-Content-Type': 'application/pdf',
        }),
        body: new Uint8Array(bytes),
      }),
    );
  });

  it('returns infected only when the scanner explicitly reports infected', async () => {
    process.env.ATTACHMENT_SCANNER_URL = 'https://scanner.example.test/scan';
    process.env.ATTACHMENT_SCANNER_TOKEN = 'test-token';
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'infected' }), { status: 200 }),
    );

    await expect(scanner.scan(bytes, 'notice.pdf', 'application/pdf')).resolves.toBe('INFECTED');
  });

  it('fails closed for unknown scanner results and HTTP errors', async () => {
    process.env.ATTACHMENT_SCANNER_URL = 'https://scanner.example.test/scan';
    process.env.ATTACHMENT_SCANNER_TOKEN = 'test-token';
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'maybe' }), { status: 200 }),
    );
    await expect(scanner.scan(bytes, 'notice.pdf', 'application/pdf')).rejects.toBeInstanceOf(ServiceUnavailableException);

    jest.restoreAllMocks();
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response('unavailable', { status: 503 }));
    await expect(scanner.scan(bytes, 'notice.pdf', 'application/pdf')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rejects a non-HTTPS remote scanner endpoint', async () => {
    process.env.ATTACHMENT_SCANNER_URL = 'http://scanner.example.test/scan';
    process.env.ATTACHMENT_SCANNER_TOKEN = 'test-token';
    await expect(scanner.scan(bytes, 'notice.pdf', 'application/pdf')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rejects scanner URLs containing credentials or query parameters', async () => {
    process.env.ATTACHMENT_SCANNER_URL = 'https://user:pass@scanner.example.test/scan?debug=1';
    process.env.ATTACHMENT_SCANNER_TOKEN = 'test-token';
    await expect(scanner.scan(bytes, 'notice.pdf', 'application/pdf')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
