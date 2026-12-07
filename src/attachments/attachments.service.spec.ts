import { matchesFileSignature } from './attachments.service';

describe('matchesFileSignature', () => {
  it('accepts supported file signatures', () => {
    expect(matchesFileSignature(Buffer.from('%PDF-1.7'), 'application/pdf')).toBe(true);
    expect(matchesFileSignature(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), 'application/msword')).toBe(true);
    expect(matchesFileSignature(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe(true);
    expect(matchesFileSignature(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe(true);
    expect(matchesFileSignature(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), 'application/vnd.ms-excel')).toBe(true);
    expect(matchesFileSignature(Buffer.from([0xff, 0xd8, 0xff, 0x00]), 'image/jpeg')).toBe(true);
    expect(matchesFileSignature(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png')).toBe(true);
    expect(matchesFileSignature(Buffer.from('RIFF0000WEBP'), 'image/webp')).toBe(true);
    expect(matchesFileSignature(Buffer.from('KUHRSA plain text'), 'text/plain')).toBe(true);
  });

  it('rejects empty, mismatched, malformed and binary text payloads', () => {
    expect(matchesFileSignature(Buffer.alloc(0), 'application/pdf')).toBe(false);
    expect(matchesFileSignature(Buffer.from('not a PDF'), 'application/pdf')).toBe(false);
    expect(matchesFileSignature(Buffer.from('%PDF-1.7'), 'image/png')).toBe(false);
    expect(matchesFileSignature(Buffer.from([0xff, 0xfe, 0x00]), 'text/plain')).toBe(false);
    expect(matchesFileSignature(Buffer.from([0x41, 0x00, 0x42]), 'text/plain')).toBe(false);
    expect(matchesFileSignature(Buffer.from('file'), 'application/x-msdownload')).toBe(false);
  });
});
