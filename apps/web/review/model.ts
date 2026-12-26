export const options = {
  summary: {
    good: 'Accurate',
    wordy: 'Too long',
    list: 'Just a list',
    wrong: 'Incorrect',
    missing: 'Missed the point',
  },
  outcome: {
    good: 'Accurate',
    overstated: 'Overstated',
    other: 'Not mine',
    unfinished: 'Not finished',
    noise: 'Minor detail',
  },
  task: { good: 'Useful', guessed: 'Just a guess', other: 'Not mine', noise: 'Unnecessary', done: 'Already done' },
  people: { good: 'Looks right', missing: 'Missing someone', wrong: 'Incorrect' },
  missing: {},
}

export type Target = { id: string; kind: keyof typeof options; text: string; origin?: 'meeting' | 'observed' }
export type Answer = { verdict: string; note: string; preferred: string }
export type Entry = Target & Answer
export type DateItem = { day: string; reviewed: boolean }
export type Review = { day: string; revision: number; targets: Target[]; entries: Entry[] }
