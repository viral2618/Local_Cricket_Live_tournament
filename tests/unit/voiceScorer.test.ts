import { describe, expect, it } from 'vitest';
import {
  findBestMatchingPlayer,
  parseVoiceCricketCommand,
  pickBestVoiceAlternative,
} from '@/lib/voiceCricket';

function cmdSig(c: ReturnType<typeof parseVoiceCricketCommand>): string {
  switch (c.type) {
    case 'run':
      return `run:${c.runs}`;
    case 'wide':
      return `wide:${c.extraRuns}${c.dismissal ? `:${c.dismissal}` : ''}`;
    case 'noball':
      return `noball:${c.batRuns}${c.dismissal ? `:${c.dismissal}` : ''}`;
    case 'bye':
      return `bye:${c.extraRuns}`;
    case 'legbye':
      return `legbye:${c.extraRuns}`;
    case 'wicket':
      return `wicket:${c.kind}`;
    default:
      return c.type;
  }
}

describe('parseVoiceCricketCommand', () => {
  it('parses direct English, Hinglish, and Devanagari scoring calls', () => {
    const cases: Array<[string, string]> = [
      ['dot', 'run:0'],
      ['khali', 'run:0'],
      ['koi run nahi', 'run:0'],
      ['एक', 'run:1'],
      ['ek run', 'run:1'],
      ['single', 'run:1'],
      ['do', 'run:2'],
      ['double', 'run:2'],
      ['teen', 'run:3'],
      ['four', 'run:4'],
      ['chauka', 'run:4'],
      ['चौका', 'run:4'],
      ['ek chauka', 'run:4'],
      ['six', 'run:6'],
      ['chakka', 'run:6'],
      ['छक्का', 'run:6'],
      ['ek chakka', 'run:6'],
      ['wide', 'wide:0'],
      ['वाइड', 'wide:0'],
      ['wide plus 1', 'wide:1'],
      ['wide 2', 'wide:2'],
      ['wide stumped', 'wide:0:stumped'],
      ['no ball', 'noball:0'],
      ['नो बॉल', 'noball:0'],
      ['no ball 4', 'noball:4'],
      ['no ball six', 'noball:6'],
      ['नो बॉल चौका', 'noball:4'],
      ['no ball run out', 'noball:0:run_out'],
      ['bye 2', 'bye:2'],
      ['leg bye 4', 'legbye:4'],
      ['out', 'wicket:caught'],
      ['bowled', 'wicket:bowled'],
      ['lbw', 'wicket:lbw'],
      ['run out', 'wicket:run_out'],
      ['रन आउट', 'wicket:run_out'],
      ['stumped', 'wicket:stumped'],
      ['hit wicket', 'wicket:hit_wicket'],
      ['undo', 'undo'],
      ['galti', 'undo'],
      ['swap strike', 'swap_strike'],
      ['skip', 'skip_prompt'],
      ['gullycast six', 'run:6'],
    ];

    for (const [text, expected] of cases) {
      expect(cmdSig(parseVoiceCricketCommand(text)), `for "${text}"`).toBe(expected);
    }
  });

  it('blocks negations, questions, chants, and common ground chatter', () => {
    const ignored = [
      'not out',
      'no wicket',
      'catch dropped',
      'chakka nahi',
      'kitna hua',
      'six six',
      'ball',
      'good ball',
      'nice shot',
      'bowl',
      'bowler',
      'chal',
      'chalo',
      'check',
      'sit',
      'sin',
      'sip',
      'cat',
      'car',
      'tour',
      'your',
      'sour',
      'hour',
      'our',
      'more',
      'hello',
    ];
    for (const phrase of ignored) {
      expect(parseVoiceCricketCommand(phrase).type, `expected unknown for "${phrase}"`).toBe('unknown');
    }
  });

  it('never bypasses safety negation through secondary alternatives', () => {
    const res = pickBestVoiceAlternative([
      { transcript: 'not out', confidence: 0.9 },
      { transcript: 'out', confidence: 0.7 },
    ]);
    expect(res.cmd.type).toBe('unknown');

    const rescued = pickBestVoiceAlternative([
      { transcript: 'sick', confidence: 0.7 },
      { transcript: 'six', confidence: 0.6 },
    ]);
    expect(rescued.cmd.type).toBe('run');
    if (rescued.cmd.type === 'run') {
      expect(rescued.cmd.runs).toBe(6);
      expect(rescued.cmd.autoCorrected).toBeFalsy();
    }
  });
});

describe('findBestMatchingPlayer', () => {
  const roster = ['Hrutik Sharma', 'Saurabh Patil', 'Rohan Desai', 'Aarav', 'Om', 'Kunal Mehta'];

  it('matches exact first names, full names, and Indian phonetic variations', () => {
    expect(findBestMatchingPlayer('rohan', roster)?.name).toBe('Rohan Desai');
    expect(findBestMatchingPlayer('rohan', roster)?.fuzzy).toBe(false);
    expect(findBestMatchingPlayer('kunal', roster)?.name).toBe('Kunal Mehta');
    expect(findBestMatchingPlayer('kunal', roster)?.fuzzy).toBe(false);
    expect(findBestMatchingPlayer('aarav', roster)?.name).toBe('Aarav');
    expect(findBestMatchingPlayer('om', roster)?.name).toBe('Om');
    expect(findBestMatchingPlayer('ritik', roster)?.name).toBe('Hrutik Sharma');
    expect(findBestMatchingPlayer('sorabh', roster)?.name).toBe('Saurabh Patil');
    expect(findBestMatchingPlayer('xyzrandom', roster)).toBeNull();
  });
});
