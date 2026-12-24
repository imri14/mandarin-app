# Mandarin practice

A small web app for learning Mandarin next to a weekly lesson: <https://imri14.github.io/mandarin-app/>

It is a static site with no accounts and no server. Words, progress and recordings are saved in the browser of the phone you use.

## The plan

The app takes you through one month, from Monday 28 December 2026 to 27 January 2027, with a warm-up before it and a look back after it. Whoever opens it later starts on that day.

**Today** shows the goals of the day and one button that takes you from one to the next:

| Goal | Minutes | What |
|---|---|---|
| Words | 20 | New words and reviews, tones and listening, English to Chinese |
| Listen and copy | 15 | A short dialogue: listen, read along, repeat each line. A video on Tuesday and Saturday |
| Numbers | 5 | The kind of the week, by ear and in writing, then in sentences |
| Talk | 15 | The same talk three times: 60, 45 and 30 seconds, recorded |
| Write | 5 | Three sentences with the words of the week |

- A day counts from 15 minutes of finished goals. **Short on time?** shows a 15-minute version, and Sunday is short by itself.
- After a missed day you can use an emergency day, two a week. It keeps the streak but does not count as a day done.
- The weeks follow the lessons of the HSK 1 book. After seven days the app asks if you are ready for the next one, or want one more week.
- After 31 days you look back, hear your recordings, and choose an hour, half an hour or 15 minutes for the next month.

**Plan** has the month, the targets, the words and dialogues of the week, and a way to use lessons with a tutor. **Practise** has every kind of round on its own.

## Words

The words of lessons 5 to 15 come by themselves, week by week. For your own, open **Words > Add words** and paste them, one per line: `字 pinyin,English`

```
孩子 háizi,child
姐姐 jiějie,older sister
看 kàn,to watch / to read
```

Check the preview, then tap **Save**. Lines that could not be read stay in the box so you can fix them.

Separate several meanings with a slash, not a comma. Text in brackets is a hint and does not need to be typed. You can write tones as numbers (`hai2zi`). A word you already have is merged and keeps its progress. Using the name of an existing lesson adds the words to it, and `Lesson 5` is enough for `Lesson 5: I'm off today`.

The word check shows each word you have not practised yet, in characters only, with four meanings to choose from. A word you know at once comes back after one to three weeks. The others are taught as new words.

## Numbers, times and dates

These questions are made up at random, so they never run out: numbers from 11 to 99,999,999, clock times, days, dates, years, phone numbers, prices and things to count. The kinds you miss come up more often. On a phone you answer with character keys, and **Use the keyboard** switches to typing. The rules are under **Practise > The rules, and how you are doing**.

If the phone has a Chinese voice, every second one is said instead of shown: listen, say it back, and type the digits. A kind that goes well by ear is said at normal speed. Times with a part of the day, the 24-hour clock, full dates and things to count are only asked in writing.

## Put it on your phone

Open the address and choose **Add to Home Screen** before you start practising. On an iPhone the Home Screen app keeps its own data, separate from Safari.

Phone browsers can clear a site's data if it is not used for a while, so use **Settings > Export backup** now and then. On an iPhone, choose **Save to Files** in the menu that opens. **Import backup** restores the file on any phone. Recordings are not in the backup.

## Deploy

Every push to `main` runs the tests and updates the site on GitHub Pages.

To put a copy in another repository, make it public, push this folder to its `main` branch, and set **Settings > Pages > Source** to **GitHub Actions**. Then run **Deploy to GitHub Pages** in the **Actions** tab.

For Netlify, run `npm run build` and drag the `dist` folder onto <https://app.netlify.com/drop>. If the site is private at first, make it public in its Netlify settings so your phone can open it.

## Run it on a computer

Needs Node.js 22 or newer.

```
npm install
npm run dev      # opens on your network too, so a phone on the same Wi-Fi can use it
npm test
npm run build
```

## How answers are judged and repeated

- Spelling is checked first. A wrong spelling is wrong, and the app shows which syllable.
- Right spelling with a wrong tone is "almost": it counts in the score, is logged as a tone mistake, and comes back tomorrow.
- Leaving tones out is accepted, except by ear and in the tone changes quiz.
- **I can't listen now** changes the rest of a round to writing, for words and numbers, and nothing counts as wrong.
- Numbers by ear are right or wrong. Commas and spaces do not matter, and 8:05, 805 and 20:05 are the same time. An answer that is not finished, such as a date without the day, gets a hint and is not judged yet.
- Words come back after 0, 1, 3, 7, 14, 30, 60, 120 or 240 days. A wrong answer moves a word back two steps.
- A new word is never asked before it was taught: first its card, then you say it twice, then it joins the rounds.
- At most eight new words a day, those of the week first. None while more than 100 words are waiting for review, until fewer than 60 are left.
- A word leaves **Weak words** after four right answers in a row.

## Change the content

The files are in `src/data`. Run `npm test` after an edit: it checks that the pinyin fits the characters.

- `units.json`: the weeks of the plan, with their words, talk and numbers.
- `dialogues.json`: each line is speaker, characters, pinyin and English, separated by `|`. The first answer to a question is the right one.
- `patterns.json`: sentences with gaps such as `{weekday}` for random numbers, times and dates. `or` lists other right orders.
- `vocab.json`, `grammar.json`, `translations.json` and `sandhi.json`: the first lessons and the exercises. In a grammar item, `＿` marks the blank.

New words reach phones that already use the app, and a word that was pasted in there before is not added again. A correction to an existing one also needs a line in `CORRECTED` in `src/lib/words.ts`, or you can edit the word on the Words screen.

The kinds of random questions are listed in `src/lib/drills.ts`, and how they are asked by ear in `src/lib/byEar.ts`. How numbers are said is in `src/lib/numerals.ts`, and times and dates are in `src/lib/timesAndDates.ts`. The goals of a day are in `src/lib/goals.ts`, and the plan behind them in `src/lib/plan.ts`.
