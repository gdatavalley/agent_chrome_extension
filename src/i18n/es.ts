// Spanish (Spain). Each area file is typed against the English, so a
// missing or extra key fails the type-check.
import type { Dict } from './core';
import { common } from './es/common';
import { panel } from './es/panel';
import { ui } from './es/ui';
import { tasks } from './es/tasks';
import { data } from './es/data';
import { options } from './es/options';
import { onboarding } from './es/onboarding';

export const es: Dict = { ...common, ...panel, ...ui, ...tasks, ...data, ...options, ...onboarding };
