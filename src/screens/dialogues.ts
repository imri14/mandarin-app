import { app, go } from '../app';
import { todayText } from '../flow';
import { DIALOGUES, type Dialogue } from '../lib/goals';
import { phase } from '../lib/plan';
import { state } from '../lib/store';
import { paint } from '../look';
import { h, linkRow, pageHead } from '../ui';

export const dialogueList = (dialogues: Dialogue[]): HTMLElement =>
  h('ul', { class: 'list' }, ...dialogues.map((d) => linkRow(d.title, () => {
    app.dialogue = DIALOGUES.indexOf(d);
    go('listen');
  })));

/** The ones of this week and before, the newest first. */
export const openDialogues = (): Dialogue[] =>
  DIALOGUES.filter((d) => d.unit <= (phase(state.plan!, todayText()) === 'warmup' ? 0 : state.plan!.unit + 1)).reverse();

export function dialoguesScreen(): HTMLElement {
  paint('coral');
  return h('div', { class: 'page' }, pageHead('Dialogues', 'practise'), dialogueList(openDialogues()));
}
