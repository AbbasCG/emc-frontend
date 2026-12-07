
/**
 * EMC-WEB-001 §4 — Five-question placement instrument.
 *
 * Question IDs, option values, weights and outcome routes are stable data.
 * All visitor-facing text is translated through i18next in PlacementTest.
 */

export type PlacementLevel = 'L0' | 'L1' | 'L2' | 'L3' | 'L4'

export type PlacementQuestionId =
  | 'goal'
  | 'background'
  | 'time'
  | 'field'
  | 'coding'

export type PlacementWeights = Partial<Record<PlacementLevel, number>>

export type PlacementOption = {
  value: string
  weights: PlacementWeights
}

export type PlacementQuestion = {
  id: PlacementQuestionId
  options: PlacementOption[]
}

export type PlacementAnswers = Partial<Record<PlacementQuestionId, string>>

export type PlacementResult = {
  level: PlacementLevel
  cta: { href: string }
}

const LEVELS: readonly PlacementLevel[] = ['L0', 'L1', 'L2', 'L3', 'L4']

export const questions: PlacementQuestion[] = [
  {
    id: 'goal',
    options: [
      { value: 'explore', weights: { L0: 3, L1: 1 } },
      { value: 'skill', weights: { L1: 1, L2: 3 } },
      { value: 'shift', weights: { L2: 1, L3: 3 } },
      { value: 'build', weights: { L3: 1, L4: 3 } },
    ],
  },
  {
    id: 'background',
    options: [
      { value: 'none', weights: { L0: 3, L1: 1 } },
      { value: 'tools', weights: { L0: 1, L1: 3 } },
      { value: 'course', weights: { L2: 3, L3: 1 } },
      { value: 'professional', weights: { L3: 2, L4: 3 } },
    ],
  },
  {
    id: 'time',
    options: [
      { value: 'under-2', weights: { L0: 3, L1: 1 } },
      { value: '2-5', weights: { L1: 2, L2: 2 } },
      { value: '6-10', weights: { L2: 2, L3: 2 } },
      { value: 'over-10', weights: { L3: 2, L4: 2 } },
    ],
  },
  {
    id: 'field',
    options: [
      { value: 'undecided', weights: { L0: 3, L1: 1 } },
      { value: 'daily-work', weights: { L1: 2, L2: 2 } },
      { value: 'decision', weights: { L2: 2, L3: 1 } },
      { value: 'data', weights: { L2: 2, L3: 2 } },
      { value: 'engineering', weights: { L3: 2, L4: 2 } },
    ],
  },
  {
    id: 'coding',
    options: [
      { value: 'none', weights: { L0: 2, L1: 2 } },
      { value: 'read', weights: { L1: 1, L2: 3 } },
      { value: 'script', weights: { L2: 1, L3: 3 } },
      { value: 'ship', weights: { L3: 1, L4: 3 } },
    ],
  },
]

const OUTCOMES: Record<PlacementLevel, { href: string }> = {
  L0: { href: '/workshops' },
  L1: { href: '/learn#camps' },
  L2: { href: '/courses' },
  L3: { href: '/learning-paths' },
  L4: { href: '/fellowship' },
}

/**
 * Deterministic recommendation:
 * - Sum the weights of the selected options.
 * - Select the highest-scoring station.
 * - Resolve ties toward the lower station.
 */
export function recommend(answers: PlacementAnswers): PlacementResult {
  const scores: Record<PlacementLevel, number> = {
    L0: 0,
    L1: 0,
    L2: 0,
    L3: 0,
    L4: 0,
  }

  for (const question of questions) {
    const chosen = answers[question.id]
    if (!chosen) continue

    const option = question.options.find(
      (candidate) => candidate.value === chosen,
    )

    if (!option) continue

    for (const level of LEVELS) {
      const weight = option.weights[level]
      if (weight) scores[level] += weight
    }
  }

  let winner: PlacementLevel = 'L0'

  for (const level of LEVELS) {
    if (scores[level] > scores[winner]) {
      winner = level
    }
  }

  return {
    level: winner,
    cta: OUTCOMES[winner],
  }
}
