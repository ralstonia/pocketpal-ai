import {
  addVideoConversationTurn,
  buildVideoQuestionPrompt,
} from '../videoConversation';

describe('Video Pal conversation context', () => {
  it('preserves the current image question and previous exchanges', () => {
    let turns = addVideoConversationTurn(
      [],
      'user',
      'Are these onions translucent?',
    );
    turns = addVideoConversationTurn(
      turns,
      'assistant',
      'Almost, stir another minute.',
    );
    turns = addVideoConversationTurn(turns, 'user', "I'm making biryani.");
    const prompt = buildVideoQuestionPrompt(
      'Better now?',
      turns,
      'The onions were pale.',
    );

    expect(prompt).toContain('CURRENT camera image');
    expect(prompt).toContain('User: Better now?');
    expect(prompt).toContain("User: I'm making biryani.");
    expect(prompt).toContain('Assistant: Almost, stir another minute.');
    expect(prompt).toContain(
      'Earlier observation (may be outdated): The onions were pale.',
    );
  });

  it('bounds history and truncates very long turns', () => {
    let turns: ReturnType<typeof addVideoConversationTurn> = [];
    for (let i = 0; i < 10; i++) {
      turns = addVideoConversationTurn(
        turns,
        'user',
        `${i}-${'x'.repeat(400)}`,
      );
    }
    expect(turns).toHaveLength(6);
    expect(turns[0].text.startsWith('4-')).toBe(true);
    expect(turns.every(turn => turn.text.length <= 240)).toBe(true);
  });

  it('does not append empty speech and keeps the system prompt out of turn history', () => {
    const turns = addVideoConversationTurn([], 'user', '  ');
    const prompt = buildVideoQuestionPrompt('What changed?', turns, '');
    expect(turns).toEqual([]);
    expect(prompt).toContain('User: What changed?');
    expect(prompt).not.toContain('Earlier observation');
  });
});
