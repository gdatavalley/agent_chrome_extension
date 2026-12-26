// French. Each area file is typed against the English, so a missing or
// extra key fails the type-check.
import type { Dict } from './core';
import { common } from './fr/common';
import { panel } from './fr/panel';
import { ui } from './fr/ui';
import { tasks } from './fr/tasks';
import { data } from './fr/data';
import { options } from './fr/options';
import { onboarding } from './fr/onboarding';

export const fr: Dict = { ...common, ...panel, ...ui, ...tasks, ...data, ...options, ...onboarding };
