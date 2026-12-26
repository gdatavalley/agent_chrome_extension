// European Portuguese. Each area file is typed against the English, so a
// missing or extra key fails the type-check.
import type { Dict } from './core';
import { common } from './pt/common';
import { panel } from './pt/panel';
import { ui } from './pt/ui';
import { tasks } from './pt/tasks';
import { data } from './pt/data';
import { options } from './pt/options';
import { onboarding } from './pt/onboarding';

export const pt: Dict = { ...common, ...panel, ...ui, ...tasks, ...data, ...options, ...onboarding };
