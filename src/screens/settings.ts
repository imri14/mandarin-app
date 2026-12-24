import { dayOf, toDate } from '../lib/dates';
import { canSpeak } from '../lib/speech';
import { parseState, replaceState, save, state } from '../lib/store';
import { button, h, plural } from '../ui';
import { lessonDayPicker } from './month';

const LENGTHS: [number, string][] = [[60, 'An hour'], [30, '30 min'], [15, '15 min']];

/** The length of a normal day and the days with a lesson. */
function planSection(): HTMLElement {
  const plan = state.plan!;
  const lengths = h('div', { class: 'filters', role: 'group', 'aria-label': 'Length of a normal day' });
  const draw = () => lengths.replaceChildren(...LENGTHS.map(([minutes, label]) => button(label, () => {
    plan.minutes = minutes;
    save();
    draw();
  }, 'small', { 'aria-pressed': String(plan.minutes === minutes) })));
  draw();
  return h('section', {},
    h('h2', {}, 'Your days'),
    h('p', { class: 'muted' }, 'A normal day takes'),
    lengths,
    h('p', { class: 'muted' }, 'Days with a lesson'),
    lessonDayPicker(save));
}

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const link = h('a', { href: url, download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function exportBackup(): Promise<void> {
  const today = dayOf(new Date());
  const text = JSON.stringify({ ...state, lastExport: today }, null, 2);
  const file = new File([text], `mandarin-backup-${today}.json`, { type: 'application/json' });
  // Downloads can get stuck in an iPhone Home Screen app, so phones that can share a file do that.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      // Closing the share sheet means there is no backup.
      if ((error as Error).name === 'AbortError') return;
      download(file);
    }
  } else {
    download(file);
  }
  state.lastExport = today;
  save();
}

export function settingsScreen(): HTMLElement {
  const lastExport = h('p', { class: 'muted' });
  const showLast = () => {
    lastExport.textContent = state.lastExport
      ? `Last backup: ${toDate(state.lastExport).toLocaleDateString('en', { day: 'numeric', month: 'long' })}`
      : 'No backup yet.';
  };
  showLast();

  const message = h('div', { 'aria-live': 'polite' });
  const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'visually-hidden', id: 'import-file' });
  file.addEventListener('change', async () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    try {
      const next = parseState(await chosen.text());
      message.replaceChildren(
        h('div', { class: 'notice' },
          h('p', {}, `This backup has ${plural(next.words.length, 'word')} in ${plural(next.lessons.length, 'lesson')}. It replaces the ${plural(state.words.length, 'word')} and all progress on this phone.`),
          h('div', { class: 'row' },
            button('Replace', () => {
              replaceState(next);
              showLast();
              message.replaceChildren(h('p', { class: 'notice good' }, 'Backup imported.'));
            }, 'primary'),
            button('Cancel', () => message.replaceChildren()))),
      );
    } catch (error) {
      message.replaceChildren(h('p', { class: 'notice bad' }, (error as Error).message));
    }
  });

  return h(
    'div',
    {},
    h('h1', {}, 'Settings'),
    planSection(),
    h('section', {},
      h('h2', {}, 'Backup'),
      h('p', {}, 'Your words and progress are saved only in this browser. Export a file now and then to keep them safe or to move to another phone. Recordings are not in it, so share the ones you want to keep.'),
      button('Export backup', () => void exportBackup().then(showLast), 'primary export'),
      button('Import backup', () => file.click()),
      file,
      message,
      lastExport),
    h('section', {},
      h('h2', {}, 'Voice'),
      h('p', {}, canSpeak()
        ? 'A Chinese voice is available, so words can be played and listening practice is on.'
        : 'This phone or browser has no Mandarin voice, so the speaker buttons and listening practice are hidden. You can usually add one in the phone’s text-to-speech settings.')),
  );
}
