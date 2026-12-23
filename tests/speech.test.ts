import { expect, it } from 'vitest';
import { bestVoice } from '../src/lib/speech';

const voice = (name: string, lang: string, localService = true) => ({ name, lang, localService, voiceURI: name, default: true });

it('picks a natural Mandarin voice', () => {
  const eddy = voice('Eddy (Chinese (China mainland))', 'zh-CN');
  const tingting = voice('Tingting', 'zh-CN');
  const google = voice('Google 普通话（中国大陆）', 'zh-CN', false);
  const others = [voice('Sin-ji', 'zh-HK'), voice('Mei-Jia', 'zh-TW'), voice('Samantha', 'en-US')];
  expect(bestVoice([...others, eddy, google, tingting])).toBe(tingting);
  expect(bestVoice([...others, eddy, google])).toBe(google);
  expect(bestVoice([...others, eddy])).toBe(eddy);
  expect(bestVoice(others)).toBeNull();
  expect(bestVoice([voice('Chinese China', 'zh_CN')])?.name).toBe('Chinese China');
});
