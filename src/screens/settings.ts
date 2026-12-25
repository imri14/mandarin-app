import { dayOf, toDate } from '../lib/dates';
import { sureWords } from '../lib/meter';
import { speaks } from '../lib/plan';
import { chooseSpeakFrom, SPEAK_CHOICES, speakFrom } from '../lib/speaking';
import { canSpeak } from '../lib/speech';
import { parseState, replaceState, save, state } from '../lib/store';
import { button, foldOut, h, pageHead, plural } from '../ui';
import { lessonDayPicker } from './month';

const LENGTHS: [number, string][] = [[60, 'An hour'], [30, '30 min'], [15, '20 min']];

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
  const speaking = h('section', {});
  const drawSpeaking = () => {
    const from = speakFrom(state);
    speaking.replaceChildren(
      h('h2', {}, 'When to start speaking'),
      h('p', { class: 'muted' }, speaks(state)
        ? 'Conversations and recordings of yourself are part of your days.'
        : `Conversations and recordings of yourself come by themselves once you know ${from} words. You know ${sureWords(state).length} now.`),
      h('div', { class: 'filters', role: 'group', 'aria-label': 'When to start speaking' }, ...SPEAK_CHOICES.map((words) => button(words ? String(words) : 'Now', () => {
        chooseSpeakFrom(state, words);
        save();
        drawSpeaking();
      }, 'small', { 'aria-pressed': String(from === words) }))));
  };
  drawSpeaking();
  return h('div', {},
    h('section', {}, h('h2', {}, 'A normal day'), lengths),
    speaking,
    h('section', {}, h('h2', {}, 'Lesson days'), lessonDayPicker(save)));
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

/** The licence of the recordings asks for these names. */
function credits(): HTMLElement {
  const link = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  return foldOut('About the voices',
    h('p', { class: 'muted' }, 'Real people say most of the words, and a computer says the rest, with ',
      link('https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh', 'Kokoro'), ' (', link('https://www.apache.org/licenses/LICENSE-2.0', 'Apache 2.0'), '). The recordings are from ',
      link('https://github.com/hugolpz/audio-cmn', 'Audio-CMN'), ' (', link('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0'),
      ', 2015) by Chen Wang, Yue Tan, Nicolas Vion and Hugo Pierre Lopez.'));
}

export function settingsScreen(): HTMLElement {
  const lastExport = h('p', { class: 'muted' });
  const showLast = () => {
    lastExport.textContent = state.lastExport
      ? `Last backup: ${toDate(state.lastExport).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`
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
              message.replaceChildren(h('p', { class: 'notice good' }, 'Your backup is loaded.'));
            }, 'primary'),
            button('Cancel', () => message.replaceChildren()))),
      );
    } catch (error) {
      message.replaceChildren(h('p', { class: 'notice bad' }, (error as Error).message));
    }
  });

  return h('div', { class: 'page' },
    pageHead('Settings', 'plan'),
    planSection(),
    h('section', {},
      h('h2', {}, 'Backup'),
      h('p', { class: 'muted' }, 'Your words and progress are only on this phone. Save a file now and then. Recordings are not in it.'),
      button('Save a backup', () => void exportBackup().then(showLast), 'primary export'),
      button('Load a backup', () => file.click(), 'wide'),
      file,
      message,
      lastExport),
    credits(),
    !canSpeak() && h('section', {},
      h('h2', {}, 'No Chinese voice'),
      h('p', { class: 'muted' }, 'This phone or browser has no Mandarin voice, so listening practice is off. You can usually add one in the phone’s text-to-speech settings.')));
}
