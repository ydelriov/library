// useCoverUri: https and data: covers pass through; a cover of the private bucket is signed (once,
// then reused), null while asked or when it cannot be signed, and forgotten when the Reader changes.
import { act } from 'react';
import { Text } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { cachedSignedCover, clearSignedCovers, signedCover } from '../../media/cover-source';
import { useCoverUri } from '../use-cover-uri';

const mockSign = jest.fn();

jest.mock('../../supabase/client', () => ({
  getSupabase: () => ({ storage: { from: () => ({ createSignedUrl: (...args: unknown[]) => mockSign(...args) }) } }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ID = '21e40ed4-41f9-5204-bf8f-3df128377764';
const PRIVATE = `https://p.supabase.co/storage/v1/object/authenticated/covers/${ID}.jpg`;

function Probe({ uri }: { uri: string | null }) {
  return <Text>{String(useCoverUri(uri))}</Text>;
}

let renderer: ReactTestRenderer | null = null;

async function render(uri: string | null): Promise<string> {
  await act(async () => {
    renderer = create(<Probe uri={uri} />);
  });
  return String(renderer!.root.findByType(Text).props.children);
}

beforeEach(() => {
  mockSign.mockReset();
  clearSignedCovers();
});

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

describe('useCoverUri', () => {
  it('passes https and data: covers through without signing', async () => {
    expect(await render('https://books.google.com/c.jpg')).toBe('https://books.google.com/c.jpg');
    act(() => renderer?.unmount());
    expect(await render('data:image/jpeg;base64,/9j/')).toBe('data:image/jpeg;base64,/9j/');
    expect(mockSign).not.toHaveBeenCalled();
  });

  it('signs a private cover once and reuses it', async () => {
    mockSign.mockResolvedValue({ data: { signedUrl: 'https://signed/1' }, error: null });
    expect(await render(PRIVATE)).toBe('https://signed/1');
    expect(mockSign).toHaveBeenCalledWith(`${ID}.jpg`, 3600);
    act(() => renderer?.unmount());
    expect(await render(PRIVATE)).toBe('https://signed/1');
    expect(mockSign).toHaveBeenCalledTimes(1);
  });

  it('is null when it cannot be signed, and does not ask again at once', async () => {
    mockSign.mockResolvedValue({ data: null, error: { message: 'not allowed' } });
    expect(await render(PRIVATE)).toBe('null');
    act(() => renderer?.unmount());
    expect(await render(PRIVATE)).toBe('null');
    expect(mockSign).toHaveBeenCalledTimes(1);
  });

  it('forgets signed URLs when the Reader changes, and drops a late answer of the earlier one', async () => {
    let answer: (value: unknown) => void = () => {};
    mockSign.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const pending = signedCover(`${ID}.jpg`);
    clearSignedCovers();
    answer({ data: { signedUrl: 'https://signed/old' }, error: null });
    expect(await pending).toBeNull();
    expect(cachedSignedCover(`${ID}.jpg`)).toBeNull();
    mockSign.mockResolvedValue({ data: { signedUrl: 'https://signed/new' }, error: null });
    expect(await render(PRIVATE)).toBe('https://signed/new');
  });
});
