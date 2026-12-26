// Italian. Each area file is typed against the English, so a missing or
// extra key fails the type-check.
import type { Dict } from './core';
import { common } from './it/common';
import { panel } from './it/panel';
import { ui } from './it/ui';
import { tasks } from './it/tasks';
import { data } from './it/data';
import { options } from './it/options';
import { onboarding } from './it/onboarding';

export const it: Dict = { ...common, ...panel, ...ui, ...tasks, ...data, ...options, ...onboarding };
