# Mandarin practice

A small web app for learning Mandarin next to a weekly lesson: <https://imri14.github.io/mandarin-app/>

It is a static site with no accounts and no server. Words, progress and recordings are saved in the browser of the phone you use.

## The plan

The app takes you through one month, from Monday 28 December 2026 to 27 January 2027, with a warm-up before it and a look back after it. Whoever opens it later starts on that day.

**Today** shows the steps of the day and one button. The app decides what comes next, so nobody has to choose. For another order, tap a step in the list, or **Do another first** to put one off when it does not fit now, such as talking on a bus. It moves to the end of the list. Nothing needs paper, because words can be written on the screen too. When everything that is left has to wait, the app names other practice, the most useful first. Words come first, and get most of the time:

| Step | Minutes | What |
|---|---|---|
| 词 New words | 20 | Two rounds of new words with their cards, and the ones that are due. One round once conversations have begun |
| 弱 Weak words | 10 | Ten words that go wrong most, see below |
| 音 Tones and listening | 5 | A short sound lesson, then hear a tone or a word, then catch one thing in a whole sentence: the time, the day, the price, or a word |
| 数 Numbers | 5 | The kind of the week, by ear and in writing, then in sentences |
| 中 Today’s words again | 15 | The new ones and those that went wrong today, from memory. On Friday the characters are read instead |
| 句 Sentences | 5 | A short lesson on how to build a sentence, with a small conversation at the end |
| 听 Dialogue | 10 | Listen, read along, say each line. Only on Saturday, in the place of the second round of new words, until conversations begin |
| 说 Conversation | 5 | Someone asks and you answer out loud, first with help and later only by ear. Then you hear your own answer and a good one. On Saturday it takes the place of the dialogue too, with a minute on your own |

- **Weak words** are the ones you got wrong lately: a mistake counts half as much after a week, and less after every day on which you had the word right. If there are fewer than ten, words come along that you have never written from memory, first those for the next conversation. Before the round the app names them and says what goes wrong: the tones, the pinyin, the meaning, the sound, or finding the word. Each word is asked first in that way, and later in the round from English. A word that does not come to mind is asked from English first, before you see its characters. Once you had a word right on three different days, with no mistake in between, it is not weak any more.
- **Sound lessons** (phonics) come at the start of Tones and listening, one a day, 15 in all: two cards and six questions, about two minutes. They teach how pinyin is read, such as zh and j, n and ng, or the hidden ü in qù, and how a part of a character can tell its sound, as 马 does in 妈 and 吗. The tones, words and sentences after it are fewer on these days, so the step stays as long. With fewer than four of six right, a lesson comes once more the next day. After the last one, four pairs from the lessons that went worst take its place. A pair that you mix up also comes back in Weak words. The lessons are in `src/data/phonics.json`, where the first option of a question is the right one, and the rules are in `src/lib/phonics.ts`.
- **Sounds you mix up** come at the start of that round, up to three pairs such as běn and bǎn. The app finds them in the slips of the last two weeks, typed or by ear. One of the two is said, and you tap which one it was. After a mistake you hear both. A pair goes away once it was right on two days, until you mix it up again.
- The **weekly word check** (会) comes on Sunday, in the place of the weak words. It asks every known word from its English, except those you wrote from memory during the week, because they have proved themselves already. A word that does not come, or only with help, is not known any more and goes back to practice. The check asks at most 70 words a day and the rest on the next day, and a missed Sunday is made up for during the week.
- Homework from the tutor is a step of its own (作) in the week of its lesson, until it is done. It takes the place of steps like it, so the day does not get longer. You can do it in parts, also on different days.
- **Words come before speaking.** Conversation, and the recording of yourself, are only on the list once you know 150 words for sure: known, and written from memory. They come by themselves on the next day, and then they stay. Until then their time goes to new words. Another number, or right now, can be chosen in Settings. The number itself is in `src/lib/speaking.ts`.
- Fifteen minutes give the day a red flower, like the ones children in China get for good work. The list shows after which step that is. Sunday is only words.
- The app measures how long you really practise, by your taps and letters on the exercise screens. A pause counts for one minute at most, or three where you write on paper or talk. Today shows the time under the list, and behind the flower there is every day. Days from before this was measured are an estimate from their finished steps.
- The steps often take less time than the list says. When they are done, the app says how much of the hour is left and goes on with free practice, see below. After every three rounds it names something else, and why: words that are waiting or new, writing, the numbers or tones that go wrong, reading, a dialogue (`src/lib/more.ts`).
- A round that is stopped in the middle goes on from there, until the end of the day.
- A missed day becomes a rest day by itself, two a week. It keeps the days in a row but is no flower.
- The weeks follow the lessons of the HSK 1 book. After seven days the next one starts if you have learned at least 80% of the words, and else there is one more week.
- After 31 days you look back and hear your recordings. The next month has an hour a day, half an hour or 20 minutes of only words, by how many days you did.

**Free practice**, right below the colour field, is always there, every day and for as long as you like. A round takes about five minutes, and the next one is one tap away. The app picks what is in it (`src/lib/free.ts`) and says why:

- Six words: those that went wrong lately, then those you never wrote from memory, then the least known. Each is asked in the way it goes wrong, in a sentence, and from its English. A word that you never wrote from memory is asked from its English first, before you see its characters. A second try right after a mistake does not count as from memory.
- Between them another weak point, a different one each time: sounds you mix up, the kind of numbers you miss most, tones, or sentences.
- Every round has other words. One that went wrong comes back later the same day, after two other rounds, even if the second try was right.
- After the step New words, two new words come with each round, until the day has no room for more.

**Learn new words**, below it, is always there too and belongs to no step: five flashcards for two minutes. One side has the characters, the pinyin and the sound, and a tap turns the card to its meaning and a sentence. **Got it** or a swipe to the right puts it away. **Not yet** or a swipe to the left brings it back a few cards later, until all five are done.

- The cards take the next new words of the plan, so the step New words gets shorter by them. A word that you learned with a card is asked in the rounds from the same day on. It still has to be written from English before it counts as known.
- You can learn ten words more than the day has room for.

**Words you don’t know 100%**, below it, has every word that you met and don’t know for sure yet, by what is missing: it went wrong lately, you are still learning it, or you know it but never wrote it from memory. A tap on a word shows what it means. The button studies five of them with the same cards.

- Those that went wrong lately come first. Every set has other words, until all of them had their turn that day.
- A word that you know by its characters is asked from its English instead: say it, then turn the card.
- A card moves no word up, because only you say whether you knew it. **Not yet** makes the word come up in the rounds again today. After the cards you can write the five from memory, and that counts.
- A word leaves the list once it was right on different days and you wrote it from its English without help. New words that you never got right are not on it, because **Learn new words** and the step New words teach those.

**Just listen**, below the list, is for a walk or the car. After one tap the app says a word, leaves time to remember it, says what it means, and then a short sentence with its English. After every five words it asks them once more in short. The app picks the words: weak ones first, then those that were learned lately, and those that were already played today last.

- Each word is said three times, two of them before its meaning. − and + change that, from once to nine times, and the word that is played begins again.
- It goes on with the phone locked, because all of it is one long MP3 of about 20 minutes, which then begins again. A locked iPhone goes on with a sound but does not start another one.
- The buttons on the locked screen and on headphones stop it, and skip a word.
- Its minutes count as practice of the day, but not for the flower, and it changes nothing in the progress of a word.

Below the list are two **meters**, and a tap shows more:

- **Words** counts the words you know and wrote from memory. The light part of the bar are words that the weekly check still has to test, such as those you only tapped in the word check.
- **Fluency** is an estimate. The road has three parts: simple chats, everyday conversation, and fluent. Each has a number of words (500, 2,000 and 5,400, those of HSK 2, 4 and 6) and hours of practice (250, 500 and 1,300, for a normal learner). In the first part words and hours count 40% each, and 10% each the questions you answered by ear and the sentence lessons. Later it is words and hours, half and half. `src/lib/meter.ts` has the numbers.

The flower at the top right opens everything else: the month, the meters, **Add a lesson**, **Your words**, **Settings and backup**, the goals, and the whole plan. There the week can also be changed by hand, and the length of a day in the settings.

## Words

The words come by themselves: those that people say most in everyday conversation, and those of lessons 5 to 15. The words of the week are first, and when they are learned, those of the next weeks follow, so nobody has to wait for Monday. New words begin on the first day, also before the month starts. How often a word is said was counted in three open collections of recorded or written-down speech: [MagicData-RAMC](https://openslr.org/123) (phone calls), AliMeeting (meetings) and [SUBTLEX-CH](https://pmc.ncbi.nlm.nih.gov/articles/PMC2880003) (films). None of their sentences are in this app.

Words of the book that people rarely say are **kept for later**: nothing asks for them, and their progress stays. **Your words > Kept for later** lists them. A word that you paste in yourself, or tap **Learn it now** for, is asked like any other.

A new word is met several times: its card with a sentence from daily life, its sound with four meanings, the same sentence with a gap, and then you say it. A word is **known** when it came back right after a few days, and it only gets there once you wrote it from English. Reading or hearing it is not enough. One that you tapped right in the word check counts as known too, until the weekly check tests it. It is **known well** once you wrote it from English without help. The conversations only ask questions whose words you know, and those you need to say have to be written from English first. The words that open the next question are asked first, and a question that you answered once stays open.

**Tap any word** in a Chinese sentence, or in the pinyin below it, to see what it means, on every screen. A long press does the same. If the question is about that word, the answer counts as one with help. A word that you looked up is asked again soon, and one that is new to you is taught first.

Sentences in exercises only use words that you know, the small ones too. A word whose own sentence has others in it borrows a sentence that fits, or has none yet.

For your own, tap the flower, then **Add a lesson**. There are three fields for one word, and below them **Paste a whole list** takes many, one per line: `字 pinyin,English`

```
孩子 háizi,child
姐姐 jiějie,older sister
看 kàn,to watch / to read
```

Check the preview of the list, then tap **Save**. Lines that could not be read stay in the box so you can fix them.

Separate several meanings with a slash, not a comma. Text in brackets is a hint. You can write tones as numbers (`hai2zi`). A word you already have is merged and keeps its progress. Using the name of an existing lesson adds the words to it, and `Lesson 5` is enough for `Lesson 5: I'm off today`.

The word check shows the words you have not practised yet, 75 at a time, in characters only, with four meanings to choose from. A word you know at once comes back after one to three weeks. The others are taught as new words.

**Pinyin steps back.** A known word is shown in characters only: when the app asks what it means, in dialogues and conversations, and on the words of a sentence that you put together. A word that is not known keeps its pinyin, right below it. **Show pinyin**, or a tap on the line, brings all of it back. A word that you needed it for does not move up.

## Numbers, times and dates

These questions are made up at random, so they never run out: numbers from 11 to 99,999,999, clock times, days, dates, years, phone numbers, prices and things to count. The kinds you miss come up more often. On a phone you answer with character keys, and **Keyboard** switches to typing. The rules and your results are behind the flower, under **The whole plan > How numbers, times and dates work**.

If the phone has a Chinese voice, every second one is said instead of shown: listen, repeat it, and type the digits. A kind that goes well by ear is said as fast as people talk. A day or a date with a time is typed in two steps, first the day and then the time. Things to count are only asked in writing.

## Sentences

Twenty short lessons show how to build the sentences of a normal conversation, from what you do and when, to why you do it and what you think. A lesson has three cards with one thing to know on each, and exercises that ask for more each time: tap the place of a word, put a sentence together, then say one from memory and type it. At the end somebody asks you something. You answer, and ask back.

The words of a sentence have a colour for what they do: who, when, where, with whom, the action, the thing. The colours are the same in every lesson, so their order is the pattern.

Lessons only use words that you know well. That means the app counts the word as known, and you have typed it right from English at least once. If a few of its words are missing, the step asks those first. When all of them go well the lesson begins right away. If not, the app shows which words it still waits for, and the lesson comes on another day. **Words you know** asks for the words of the next lesson first.

There is one new lesson a day, and the app picks it. Its sentences come back later, to be said and typed from memory.

## Voices

Two real people say most words, and the syllables in the tone questions. A computer says the rest in four voices: sentences, dialogues and numbers. All of it is sound files, because an iPhone in silent mode plays those but mutes its own voice. The phone's Chinese voice only helps out: with words you added yourself, and when a sound does not start.

The recordings are in `public/audio`, named after their pinyin, and `src/data/recordings.json` lists them. They are from [Audio-CMN](https://github.com/hugolpz/audio-cmn) by Chen Wang, Yue Tan, Nicolas Vion and Hugo Pierre Lopez (2015). They are under the licence [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Only the names of the files were changed. **Just listen** has copies of them in the form of the other sounds.

The other sounds are in `public/audio/said`. They are made with [Kokoro v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) under the licence [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0), and the English for **Just listen** with [Kokoro v1.0](https://huggingface.co/hexgrad/Kokoro-82M) under the same one. When something new has to be said, the action **Make sound files** adds its file by itself. `voices/README.md` tells how.

The syllables in `public/audio/syllables`, for the sounds that you mix up, are from Audio-CMN too, all said by Chen Wang. The action loads them.

**Speed**, under the speaker of a listening exercise, makes the voice slow or slower. It stays that way in all of them, in dialogues and in **Just listen**, until you change it.

What you say in a conversation is recorded so that you can compare it. It is not kept, and it never leaves the phone.

## Put it on your phone

Open the address and choose **Add to Home Screen** before you start practising. On an iPhone the Home Screen app keeps its own data, separate from Safari.

Phone browsers can clear a site's data if it is not used for a while, so save a backup now and then: tap the flower, then **Settings and backup**, then **Save a backup**. On an iPhone, choose **Save to Files** in the menu that opens. **Load a backup** restores the file on any phone. Recordings are not in the backup.

## Deploy

Every push to `main` runs the tests and updates the site on GitHub Pages. The build also writes `files.json`, which lists every file with the start of its SHA-256. An iPhone app around the site uses it to load only what has changed.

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

- What a word means is asked with four choices. Its Chinese is typed, in pinyin or characters.
- After a right answer the app says it and goes on by itself. A tap goes on at once. After a wrong one it shows what you wrote below the right answer, with the wrong words underlined, and waits for **Next**.
- Spelling is checked first. A wrong spelling is wrong, and the app shows which syllable.
- Right spelling with a wrong tone is "almost": it counts in the score, is logged as a tone mistake, and comes back tomorrow.
- Another word with the same meaning, such as 这儿 for 这里, is not wrong, but it does not show that you know the word asked for. The app says that it fits, and you try again.
- Leaving tones out is accepted, except by ear and in the tone changes quiz.
- **I can't listen now** changes the rest of a round to writing, for words and numbers, and nothing counts as wrong. Tones and sounds to tell apart are left out. The app says nothing by itself until the round is over, but the speaker buttons still work.
- In a sentence lesson every order that people use is right. Some other words with the same meaning are right too, and then the usual sentence is shown below. A sentence only moves up when it is typed, because the other exercises have most of the answer on the screen.
- In a whole sentence by ear you tap one of four answers. When eight of the last ten were right, the sentences are said faster.
- Numbers by ear are right or wrong. Commas and spaces do not matter, and 8:05, 805 and 20:05 are the same time. With a part of the day, such as 晚上八点, the answer needs a.m. or p.m., or the 24-hour clock. A full date is typed as it is said, 2026.12.25, or 12.25 and the day of the week. An answer that is not finished, such as a date without the day, gets a hint and is not judged yet.
- Words come back after 0, 1, 3, 7, 14, 30, 60, 120 or 240 days. A wrong answer moves a word back two steps, and to 3 days at most. It comes back the next day, even if you put it right.
- A new word is never asked before it was taught: first its card, then you hear it, find it in a sentence and say it, then it joins the rounds.
- The first **I don't know** shows what the word means, and the next tap how it begins. A question that says the meaning goes right to how it begins. An answer with that help counts, but not as known well.
- Up to 15 new words a day: first those that were missed in the word check or added by hand, then those of the week. With 60 words waiting for review it is ten, with 90 five, and with 120 none.
- A new word brings the words of its sentence with it. They are taught before it, so that nothing in the sentence is unknown.
- A word leaves **Weak words** once it was right on three different days, with no mistake in between. The second try right after a mistake does not count.

## Writing by hand

The step **Write by hand** names six words, one after the other. They are written on paper, or with the finger on the screen. A word that could be read comes from memory the next time, after 2, 5, 12, 30 and 60 days. One that could not is shown again the next day.

**On the screen**, a new word is written twice: first over its pale form, then without it. Every stroke is checked when the finger goes up, by its place, its form, its direction and its length. A stroke that comes too early, or from the wrong end, does not count, and the app says why. After two mistakes the stroke is shown. A word that needed help is written once more and comes back the next day. The app stays with the screen until **Write on paper** is tapped. Homework begins on paper every day, because the tutor may want to see it. `src/lib/strokes.ts` compares the strokes, and `src/pad.ts` is the square. The strokes come from [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data).

**On paper**, the app reads a photo of the page. The photo stays on the phone. Two small models in `public/audio/reader` read it, with [ONNX Runtime Web](https://onnxruntime.ai): one finds the lines, the other reads each of them. `src/reader.ts` runs them, and `src/lib/reader` has the parts that can be tested without a photo. Single characters under each other look like one line from top to bottom to the finder, so the app cuts such a column into as many lines as fit the words best. A character is only called wrong if it looks like another one twice, once in its word and once alone. If the reader is not sure, the app says so.

The words to copy in the homework end with such a photo too. There each word is on the page three times, and the app says which of the three looks wrong. It goes on without a photo as well.

It answers whether somebody could read the character, and not whether every stroke is there. In a test with drawn characters, two of three with a missing stroke could still be read. That is why the right character is always shown next to the written one.

The models are PP-OCRv6 small of [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR), under the Apache License 2.0. `reader/make-models.py` makes them smaller: only common characters, and half the precision. A job in the repository runs it. They are in `audio/`, because the iPhone app loads that folder last and only over Wi-Fi.

## Checking what you say

When a sentence of the homework is read out loud, it can be recorded, and the app says which syllables were right and what the others sounded like. The talk at the end of the homework and the answers in a conversation are checked too: the app finds each answer in the recording. An answer that was said in another way is not called wrong.

The recording stays on the phone. A small model in `public/audio/ear` hears it, with the same engine as the one for handwriting. It writes down sounds with their tones and not characters. The app lays the right line over the recording, and looks at each syllable whether another tone or another sound fits clearly better. Because the model expects the words it knows, it can miss a wrong tone. So a second, very small net looks only at how high the voice is. `src/ear.ts` runs them, and `src/lib/ear` has the parts that can be tested without a recording. How well it works, and how the net was made, is in `ear/README.md`.

The model comes from [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx), under the Apache License 2.0. `ear/make-models.py` gets it, and a job in the repository runs that.

## Change the content

The files are in `src/data`. Run `npm test` after an edit: it checks that the pinyin fits the characters.

- `units.json`: the weeks of the plan, with their words, talk and numbers. `phrases` are taught whole, `more` has other common words that the next week does not wait for, and `later` has the words that wait.
- `examples.json`: a sentence for each word, as characters, pinyin and English. It may only use words that were taught by then, which the tests check.
- `conversations.json`: for each turn what the other person `says`, what `you` should say, good `answers`, and what the other person says `then`. `who` is the voice.
- `dialogues.json`: each line is speaker, characters, pinyin and English, separated by `|`. The first answer to a question is the right one.
- `patterns.json`: sentences with gaps such as `{weekday}` for random numbers, times and dates. `or` lists other right orders.
- `lessons.json`: the sentence lessons. A sentence is written as `字/pinyin/role/English` with spaces between its words, `|` for a space inside a word, and `*` on the word that the lesson is about. `or` lists other right orders, and `also` what is right too but not shown. `from` on a card has the place of each word in the English sentence. In `chat`, `{茶 水}` stands for any of its words. How the next lesson is chosen is in `src/lib/lessons.ts`.
- `pictures.json`: the emoji on the card of a word.
- `alike.json`: words with the same English that are used differently, such as 能, 会 and 可以, and when each of them is right. A card shows this once another word of the group was met, and so does the answer after a mix-up. The English of such words says it in brackets, so that a question asks for only one of them. If the English of a word changes, the old text goes into `CORRECTED` in `src/lib/words.ts`, so that phones that have the word get the new one.
- `vocab.json`, `grammar.json`, `translations.json` and `sandhi.json`: the first lessons and the exercises. In a grammar item, `＿` marks the blank. An exercise with a `lesson` comes up more often in the week of that lesson.
- `homework.json`: homework from the tutor. `questions` has the ids of exercises, and dates or numbers such as `monthDay:3-8`. `copy` has words to copy by hand, `read` translations to read out loud, and `talk` questions to answer out loud, each with right answers. `{date}`, `{day}` and `{tomorrow}` are those of the day. `readAlso` names something to read that is not in the app. Only `talk` is always there.

New words reach phones that already use the app, and a word that was pasted in there before is not added again. A correction to an existing one also needs a line in `CORRECTED` in `src/lib/words.ts`, or you can edit the word on the Words screen.

What a tapped word means comes from the word lists. Words in sentences that are on no list, such as names, are in `EXTRA` in `src/lib/glossary.ts`, and a test finds those without a meaning. `teaches` in a sentence lesson has the small words that it explains.

The kinds of random questions are listed in `src/lib/drills.ts`, and how they are asked by ear in `src/lib/byEar.ts`. How numbers are said is in `src/lib/numerals.ts`, and times and dates are in `src/lib/timesAndDates.ts`. The steps of a day are in `src/lib/goals.ts`, and the plan behind them in `src/lib/plan.ts`.

Each step has a colour and a character, in `src/look.ts` and at the top of `src/styles.css`. The outlines in `glyphs.json` are drawn from the font [LXGW WenKai](https://github.com/lxgw/LxgwWenKai), and the letters are [Onest](https://fontsource.org/fonts/onest). Both are under the SIL Open Font License 1.1.

The strokes of the characters come from [Make Me a Hanzi](https://github.com/skishore/makemeahanzi), through the package [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data). They are under the Arphic Public License, which the build puts next to them as `strokes/LICENSE.txt`. The build has the 3,755 most common characters in a small file each, and a phone loads only the ones it shows. `src/characters.ts` draws them.
