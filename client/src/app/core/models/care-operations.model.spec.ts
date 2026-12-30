import { credentialFileProblem, daysLeftText, daysText, distanceText, parseReminderDays, periodProblem } from './care-operations.model';

describe('daysText', () => {
  it('reads the weekday bits', () => {
    expect(daysText(127)).toBe('Every day');
    expect(daysText(31)).toBe('Monday to Friday');
    expect(daysText(96)).toBe('Weekend');
    expect(daysText(1 + 4 + 64)).toBe('Mon, Wed, Sun');
    expect(daysText(0)).toBe('No day');
  });
});

describe('parseReminderDays', () => {
  it('cleans the list', () => {
    expect(parseReminderDays(' 0, 30 ,7,7')).toBe('30,7,0');
    expect(parseReminderDays('14')).toBe('14');
  });

  it('refuses everything else', () => {
    for (const text of ['', '30,', '-1', '7.5', 'a,b', '30;7']) expect(parseReminderDays(text), text).toBeNull();
  });
});

describe('periodProblem', () => {
  it('accepts 1 to 92 days', () => {
    expect(periodProblem('2026-03-01', '2026-03-01')).toBe('');
    expect(periodProblem('2026-01-01', '2026-04-02')).toBe(''); // 92 days, over the start of daylight saving time
  });

  it('refuses missing dates, a wrong order and long periods', () => {
    expect(periodProblem('', '2026-03-01')).not.toBe('');
    expect(periodProblem('2026-03-02', '2026-03-01')).not.toBe('');
    expect(periodProblem('2026-01-01', '2026-04-03')).not.toBe('');
  });
});

describe('credentialFileProblem', () => {
  it('accepts PDF, JPG and PNG up to 5 MB', () => {
    expect(credentialFileProblem({ name: 'CPR card.PDF', size: 5 * 1024 * 1024 })).toBe('');
    expect(credentialFileProblem({ name: 'a.jpeg', size: 1 })).toBe('');
  });

  it('refuses other, empty and large files', () => {
    expect(credentialFileProblem({ name: 'a.html', size: 10 })).not.toBe('');
    expect(credentialFileProblem({ name: 'a.pdf.exe', size: 10 })).not.toBe('');
    expect(credentialFileProblem({ name: 'a.pdf', size: 0 })).not.toBe('');
    expect(credentialFileProblem({ name: 'a.pdf', size: 5 * 1024 * 1024 + 1 })).not.toBe('');
  });
});

describe('distanceText and daysLeftText', () => {
  it('uses plain words', () => {
    expect(distanceText(84.6)).toBe('85 m');
    expect(distanceText(1240)).toBe('1.2 km');
    expect(distanceText(null)).toBe('–');
    expect(daysLeftText(1)).toBe('in 1 day');
    expect(daysLeftText(0)).toBe('today');
    expect(daysLeftText(-3)).toBe('3 days ago');
    expect(daysLeftText(null)).toBe('');
  });
});
