import { initialsOf, parseCardUrl } from './digital-id.model';

const token = 'Ab1'.repeat(14) + 'Z'; // 43 characters

describe('parseCardUrl', () => {
  it('accepts the address of a card', () => {
    expect(parseCardUrl(` https://Care.Example.com/public-profile/${token} `)).toEqual({ host: 'care.example.com', token });
    expect(parseCardUrl(`http://localhost:4200/public-profile/${token}`)?.host).toBe('localhost');
  });

  it('refuses everything else', () => {
    for (const text of [
      null,
      '',
      'hello',
      token,
      'javascript:alert(1)',
      `http://care.example.com/public-profile/${token}`,
      'https://care.example.com/public-profile/12',
      `https://care.example.com/public-profile/${token}x`,
      `https://care.example.com/other/${token}`,
      `https://user:pw@care.example.com/public-profile/${token}`,
    ]) {
      expect(parseCardUrl(text), String(text)).toBeNull();
    }
  });
});

describe('initialsOf', () => {
  it('uses the first and last name', () => {
    expect(initialsOf('Ann Mary Care')).toBe('AC');
    expect(initialsOf('')).toBe('?');
  });
});
