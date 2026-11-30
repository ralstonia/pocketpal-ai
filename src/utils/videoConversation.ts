/**
 * A deliberately small, text-only history for Video Pal. Camera images are
 * transient; these turns help a small VLM resolve "better now?" without
 * retaining unbounded frames or replacing the Pal's system prompt.
 */
export type VideoConversationTurn = {
  role: 'user' | 'assistant';
  text: string;
};

const MAX_TURNS = 6;
const MAX_TURN_CHARS = 240;

export const addVideoConversationTurn = (
  turns: VideoConversationTurn[],
  role: VideoConversationTurn['role'],
  text: string,
): VideoConversationTurn[] => {
  const clean = text.trim().slice(0, MAX_TURN_CHARS);
  if (!clean) {
    return turns;
  }
  return [...turns, {role, text: clean}].slice(-MAX_TURNS);
};

/**
 * Keep runtime instructions distinct from the Video Pal's configurable
 * personality. Always identify the *current* image separately from previous
 * observations, which can be stale.
 */
export const buildVideoQuestionPrompt = (
  question: string,
  turns: VideoConversationTurn[],
  previousObservation: string,
): string => {
  const history = turns
    .slice(-MAX_TURNS)
    .map(
      turn =>
        `${turn.role === 'user' ? 'User' : 'Assistant'}: ${turn.text.slice(0, MAX_TURN_CHARS)}`,
    )
    .join('\n');
  const observation = previousObservation.trim().slice(0, MAX_TURN_CHARS);

  return [
    'Answer the user about the CURRENT camera image. Be brief and natural.',
    'Past observations may be outdated. If you cannot see a detail, say so.',
    observation ? `Earlier observation (may be outdated): ${observation}` : '',
    history ? `Recent conversation:\n${history}` : '',
    `User: ${question.trim().slice(0, 400)}`,
    'Assistant:',
  ]
    .filter(Boolean)
    .join('\n');
};
