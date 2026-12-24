import { app, go } from '../app';
import { closing } from '../flow';
import { h } from '../ui';

/** After a step that is not a quiz. */
export function doneScreen(): HTMLElement {
  const { finished } = app;
  if (finished) return closing(finished.part, finished.line ?? '');
  queueMicrotask(() => go('today'));
  return h('div');
}
