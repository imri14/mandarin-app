import { app, go } from '../app';
import { whatNext } from '../flow';
import { h } from '../ui';

/** After a goal that is not a quiz. */
export function doneScreen(): HTMLElement {
  const view = h('div', { class: 'summary' });
  const { finished } = app;
  if (!finished) queueMicrotask(() => go('today'));
  else view.append(h('h1', {}, 'Well done'), ...(finished.line ? [h('p', {}, finished.line)] : []), whatNext(finished.part));
  return view;
}
