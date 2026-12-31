import { coverResize, COVER_MAX_SIDE } from '../cover-photo';
import { coverObjectName, coverObjectOf, jpegBytes, uploadCover } from '../covers';

const mockUpload = jest.fn();

jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('../../supabase/client', () => ({
  getSupabase: () => ({ storage: { from: () => ({ upload: (...args: unknown[]) => mockUpload(...args) }) } }),
}));

const ID = '21e40ed4-41f9-5204-bf8f-3df128377764';
const PHOTO = 'data:image/jpeg;base64,/9j/AA==';

beforeEach(() => mockUpload.mockReset());

describe('cover objects', () => {
  it('are <book_id>.jpg and are recognized in an authenticated or signed URL', () => {
    expect(coverObjectName(ID.toUpperCase())).toBe(`${ID}.jpg`);
    expect(coverObjectOf(`https://p.supabase.co/storage/v1/object/authenticated/covers/${ID}.jpg`)).toBe(`${ID}.jpg`);
    expect(coverObjectOf(`https://p.supabase.co/storage/v1/object/sign/covers/${ID}.jpg?token=x`)).toBe(`${ID}.jpg`);
    expect(coverObjectOf('https://books.google.com/c.jpg')).toBeNull();
    expect(coverObjectOf(PHOTO)).toBeNull();
    expect(coverObjectOf(null)).toBeNull();
  });

  it('decodes a JPEG data URI, and nothing else', () => {
    expect([...(jpegBytes(PHOTO) ?? [])]).toEqual([0xff, 0xd8, 0xff, 0x00]);
    expect(jpegBytes('data:image/png;base64,AAAA')).toBeNull();
    expect(jpegBytes('file:///x.jpg')).toBeNull();
  });
});

describe('coverResize', () => {
  it('brings the longest side to 1024, keeping the proportions, and leaves small photos alone', () => {
    expect(coverResize(4000, 3000)).toEqual({ width: COVER_MAX_SIDE });
    expect(coverResize(3000, 4000)).toEqual({ height: COVER_MAX_SIDE });
    expect(coverResize(800, 1024)).toBeNull();
    expect(coverResize(0, 0)).toEqual({ width: COVER_MAX_SIDE });
  });
});

describe('uploadCover', () => {
  it('uploads covers/<id>.jpg as JPEG, replacing it', async () => {
    mockUpload.mockResolvedValue({ data: {}, error: null });
    expect(await uploadCover(ID, PHOTO)).toEqual({ ok: true, value: 'uploaded' });
    expect(mockUpload).toHaveBeenCalledWith(`${ID}.jpg`, expect.any(Uint8Array), { contentType: 'image/jpeg', upsert: true });
  });

  it('a refusal (4xx) is for good; no network, the session or 5xx are retried', async () => {
    mockUpload.mockResolvedValue({ data: null, error: { status: 403, message: 'new row violates row-level security policy' } });
    expect(await uploadCover(ID, PHOTO)).toEqual({ ok: true, value: 'rejected' });
    mockUpload.mockResolvedValue({ data: null, error: { status: 400, message: 'jwt expired' } });
    expect(await uploadCover(ID, PHOTO)).toMatchObject({ ok: false, error: { code: 'sync_session' } });
    mockUpload.mockResolvedValue({ data: null, error: { message: 'fetch failed', originalError: new TypeError('x') } });
    expect(await uploadCover(ID, PHOTO)).toMatchObject({ ok: false, error: { code: 'sync_network' } });
    mockUpload.mockResolvedValue({ data: null, error: { status: 503, message: 'busy' } });
    expect(await uploadCover(ID, PHOTO)).toMatchObject({ ok: false, error: { code: 'sync_unknown' } });
    expect(await uploadCover(ID, 'file:///x.jpg')).toEqual({ ok: true, value: 'rejected' });
  });
});
