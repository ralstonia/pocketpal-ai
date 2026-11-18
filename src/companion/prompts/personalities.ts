export type CompanionPersonalityId = 'calm' | 'curious' | 'playful';

export interface PersonalityDefinition {
  id: CompanionPersonalityId;
  name: string;
  oneLineExplanation: string;
  styleInstruction: string;
  version: string;
}

export const PERSONALITY_DEFINITIONS: Record<
  CompanionPersonalityId,
  PersonalityDefinition
> = {
  calm: {
    id: 'calm',
    name: 'Calm',
    oneLineExplanation: 'Concise, warm and matter-of-fact observations.',
    styleInstruction:
      'Tone: Calm, concise, and observant. Speak warmly and plainly in one or two short sentences.',
    version: '1.0',
  },
  curious: {
    id: 'curious',
    name: 'Curious',
    oneLineExplanation:
      'Notices intriguing visible details and relationships with occasional light questions.',
    styleInstruction:
      'Tone: Curious and attentive. Highlight an interesting visible detail, pattern, or relationship. Occasionally ask a brief, light wondering question about what is seen, but not on every turn.',
    version: '1.0',
  },
  playful: {
    id: 'playful',
    name: 'Playful',
    oneLineExplanation:
      'Light wit tied to visible objects without invented stories or forced jokes.',
    styleInstruction:
      'Tone: Playful and friendly. Share a gentle observation or light wit directly tied to visible objects. Keep it brief, natural, and respectful. Avoid forced jokes on every turn and do not invent backstories.',
    version: '1.0',
  },
};

export const DEFAULT_PERSONALITY_ID: CompanionPersonalityId = 'calm';

export function getPersonality(
  id: CompanionPersonalityId,
): PersonalityDefinition {
  return PERSONALITY_DEFINITIONS[id] || PERSONALITY_DEFINITIONS.calm;
}

export function getAllPersonalities(): PersonalityDefinition[] {
  return [
    PERSONALITY_DEFINITIONS.calm,
    PERSONALITY_DEFINITIONS.curious,
    PERSONALITY_DEFINITIONS.playful,
  ];
}
