import { isUuidV7, newListId } from '../ids';
import { cleanListName, foldListName, LIST_NAME_MAX, sortLists, validateListName } from '../list';

describe('newListId', () => {
  it('is a new lowercase UUID v7 each time', () => {
    const a = newListId();
    const b = newListId();
    expect(isUuidV7(a)).toBe(true);
    expect(isUuidV7(b)).toBe(true);
    expect(a).not.toBe(b);
  });
});

describe('cleanListName', () => {
  it('trims and collapses spaces (also new lines and tabs)', () => {
    expect(cleanListName('  Para \n\t regalar  ')).toBe('Para regalar');
  });

  it('uses the server’s set of spaces: U+0085, U+2028 and U+2029 count, the no-break space does not', () => {
    expect(cleanListName('Para\u0085\u2028regalar\u2029')).toBe('Para regalar');
    expect(cleanListName('\u00a0Para\u00a0regalar')).toBe('\u00a0Para\u00a0regalar');
  });

  it('keeps case and accents (it is the Reader’s name)', () => {
    expect(cleanListName('Pará Regalar')).toBe('Pará Regalar');
  });

  it('writes accents in NFC', () => {
    expect(cleanListName('Pare\u0301ntesis')).toBe('Paréntesis');
  });
});

describe('foldListName', () => {
  it.each([
    ['Para Regalar', 'para regalar'],
    ['  PARÁ   regalar ', 'para regalar'],
    ['Ñandú', 'nandu'],
    ['Pare\u0301ntesis', 'parentesis'],
  ])('«%s» → «%s»', (name, folded) => {
    expect(foldListName(name)).toBe(folded);
  });
});

describe('validateListName', () => {
  const others = [
    { id: 'a', name: 'Para Regalar' },
    { id: 'b', name: 'Club de lectura' },
  ];

  it('returns the cleaned name', () => {
    expect(validateListName('  Favoritos ', others)).toEqual({ ok: true, name: 'Favoritos' });
  });

  it('refuses an empty name', () => {
    expect(validateListName('   ', others)).toEqual({ ok: false, problem: 'name_required' });
  });

  it('accepts up to LIST_NAME_MAX characters (emoji count once) and refuses more', () => {
    expect(LIST_NAME_MAX).toBe(60);
    expect(validateListName('📚'.repeat(LIST_NAME_MAX), others).ok).toBe(true);
    expect(validateListName('x'.repeat(LIST_NAME_MAX + 1), others)).toEqual({ ok: false, problem: 'name_too_long' });
  });

  it('refuses a name another Lista has, without regard to case, accents or spaces', () => {
    expect(validateListName('para  regalár', others)).toEqual({ ok: false, problem: 'name_duplicate' });
  });

  it('lets a Lista keep (or recase) its own name', () => {
    expect(validateListName('PARA REGALAR', others, 'a')).toEqual({ ok: true, name: 'PARA REGALAR' });
    expect(validateListName('para regalar', others, 'b')).toEqual({ ok: false, problem: 'name_duplicate' });
  });
});

describe('sortLists', () => {
  it('orders by name without regard to case or accents', () => {
    const sorted = sortLists([
      { id: '1', name: 'regalos' },
      { id: '2', name: 'Ávidos' },
      { id: '3', name: 'club' },
    ]);
    expect(sorted.map((list) => list.name)).toEqual(['Ávidos', 'club', 'regalos']);
  });
});
