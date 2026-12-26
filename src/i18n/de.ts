// German. Each area file is typed against the English, so a missing or
// extra key fails the type-check.
import type { Dict } from './core';
import { common } from './de/common';
import { panel } from './de/panel';
import { ui } from './de/ui';
import { tasks } from './de/tasks';
import { data } from './de/data';
import { options } from './de/options';
import { onboarding } from './de/onboarding';

export const de: Dict = { ...common, ...panel, ...ui, ...tasks, ...data, ...options, ...onboarding };
