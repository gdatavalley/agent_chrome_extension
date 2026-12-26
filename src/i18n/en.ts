// The English dictionary: the source every other language translates.
// Split by area so each screen's wording sits in one file; keys carry their
// area as a prefix, so the merge can't collide.
import { common } from './en/common';
import { panel } from './en/panel';
import { ui } from './en/ui';
import { tasks } from './en/tasks';
import { data } from './en/data';
import { options } from './en/options';
import { onboarding } from './en/onboarding';

export const en = {
  ...common,
  ...panel,
  ...ui,
  ...tasks,
  ...data,
  ...options,
  ...onboarding,
} as const;
