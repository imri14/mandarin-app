# Mandarin practice

A small web app for practising Mandarin from a weekly lesson: <https://imri14.github.io/mandarin-app/>

It is a static site with no accounts and no server. Words and progress are saved in the browser of the phone you use.

## Add a lesson

1. Open the app and tap **Add**.
2. Type a lesson name and paste the words, one per line: `字 pinyin,English`

   ```
   孩子 háizi,child
   姐姐 jiějie,older sister
   看 kàn,to watch / to read
   ```

3. Check the preview, then tap **Save**. Lines that could not be read stay in the box so you can fix them.

Separate several meanings with a slash, not a comma. Text in brackets is a hint and does not need to be typed. You can write tones as numbers (`hai2zi`). A word you already have is merged and keeps its progress. Using the name of an existing lesson adds the words to it, and `Lesson 5` is enough for `Lesson 5: I'm off today`.

## Find out which words you know

**Today > Start the word check** shows each word you have not practised yet, in characters only, with four meanings to choose from. A word you know at once comes back after one to three weeks. The others are practised first. You can stop at any time and carry on later.

The Library then sorts the words into **To study** and **Known**. A word that was missed is known again once it was right on two different days.

## Numbers, times and dates

These questions are made up at random, so they never run out: numbers from 11 to 99,999,999, the 12-hour and the 24-hour clock, parts of the day, days of the week, dates and years. The kinds you miss come up more often. On a phone you answer with character keys, and **Use the keyboard** switches to typing. The rules are under **Today > How they work and how you are doing**.

## Put it on your phone

Open the address and choose **Add to Home Screen** before you start practising. On an iPhone the Home Screen app keeps its own data, separate from Safari.

Phone browsers can clear a site's data if it is not used for a while, so use **Settings > Export backup** now and then. On an iPhone, choose **Save to Files** in the menu that opens. **Import backup** restores the file on any phone.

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
- Leaving tones out is accepted, except in the tone changes quiz.
- Words come back after 0, 1, 3, 7, 14 or 30 days. A wrong answer goes back to the start.
- A session has 20 questions. The newest lesson gets about half of the words, and most of the others are due for review. Four questions are random numbers, times or dates.
- A word leaves **Weak words** after four right answers in a row.
- A day counts for the streak after 10 answers.

## Change the starter content

The files are in `src/data`: `vocab.json`, `grammar.json`, `translations.json` and `sandhi.json`. In a grammar item, `＿` marks the blank. Run `npm test` after an edit: it checks that the pinyin fits the characters. New starter words reach phones that already use the app, and a word that was pasted in there before is not added again. A correction to an existing one also needs a line in `CORRECTED` in `src/lib/words.ts`, or you can edit the word in the Library.

The kinds of random questions are listed in `src/lib/drills.ts`. How numbers are said is in `src/lib/numerals.ts`, and times and dates are in `src/lib/timesAndDates.ts`.
