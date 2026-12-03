# Genesis question review (1–9 in v0.4, 1–11 in v0.7)

Review of the pasted question list (330 question lines in six sections: easy, medium, hard, and three "extra" sections) against Genesis 1–9 in common English translations (ESV, NIV, KJV, NRSV).

**Result:** most answers are accurate. 18 items had an error or a misleading question and were corrected before being added. 238 questions were added to `src/data/questions.json` (ids `gen-e…`, `gen-m…`, `gen-h…`), each with its verse in a `source` field. The other 92 lines repeated another question in the list or a question already in the game, so they were merged rather than added twice.

An independent second check of all 238 added questions found no wrong answers or references. It flagged 3 choices that a well-read player could defend, and those were changed (listed at the end).

## Errors and misleading questions in the pasted list

| Section | Question (as pasted) | Problem | How it was added |
|---|---|---|---|
| medium | What did Noah do before leaving the ark? → "waited for God's instruction and removed the covering when told the earth was dry" | Wrong order. Noah removed the covering on his own (8:13). God's command to leave came afterwards (8:15–16). | "What did Noah do on the first day of the first month of his 601st year?" → Removed the covering of the ark |
| medium | When did the ark come to rest **relative to** the beginning of the Flood? → "seventh month, seventeenth day" | The answer is a calendar date, not a relative time. Relative to the start (2nd month, 17th day) it is five months later. | Asks for the date (8:4) |
| hard | What dates are given for the earth being dry and for Noah leaving the ark? → "dry by 1st day of 1st month … Noah left on 27th day of 2nd month" | Mixes two verses. 8:13 says the face of the ground was dry on the 1st of the 1st month; 8:14 says the earth was dried out on the 27th of the 2nd month. Genesis never gives the date Noah left. | "According to Genesis 8:14, on what date was the earth fully dried out?" |
| medium extra | What did God say would happen to every living creature **in the waters** during the Flood? | Genesis 7:21–23 says the creatures on dry land died. It says nothing about creatures in the water dying. | "Which creatures does Genesis say died in the Flood?" → Everything on dry land with the breath of life |
| medium extra | What did God say would be the **consequence** of eating blood? | 9:4 is a prohibition. No consequence is stated. | "What were people forbidden to eat after the Flood?" |
| hard extra | Which **two** creation days have a repeated "according to their kinds"? | The answer lists three days (3, 5 and 6). | Asks for "days three, five and six" |
| hard | What **three** construction details are given for the ark besides its dimensions? | The answer lists four: rooms, pitch, a window and a door. | "Which of these was NOT part of the ark's design?" → A sail |
| medium extra | What did Cain say to Abel before killing him, in some translations? → "some say Cain spoke to Abel, Hebrew wording uncertain" | Vague. The Hebrew reads "Cain said to Abel" with no words following. The Greek Septuagint (and the Samaritan and Syriac versions) supply "Let us go out to the field". | Hard: "In ancient translations such as the Septuagint, what did Cain say to Abel?" → "Let us go out to the field" |
| medium extra | What did Adam say he heard that made him afraid? → God's voice | 3:10: Adam was afraid **because he was naked**, not because of the voice. | "Why did the man say he hid?" → He was afraid because he was naked |
| medium | What did God cause to grow in Eden **besides** trees pleasing to the eye? → trees good for food | 2:9 describes the same trees as both pleasing to the eye and good for food. They are not two groups. | "How does Genesis 2 describe the trees God made grow in Eden?" |
| medium | What did God **establish** with Noah before the Flood? → His covenant | 6:18 is a promise ("I will establish"). The covenant is established after the Flood (9:9–17). | "What did God promise to establish with Noah?" |
| easy | What river flowed out of Eden to water the garden? | The river is not named, and the answer doesn't name one. | "What happened to the river that flowed out of Eden?" → It divided into four rivers |
| easy | Where were Adam and Eve sent after leaving the garden? → "Out of the Garden of Eden" | Circular: the answer repeats the question. | "When God sent the man out of Eden, what was he to do?" → Work the ground he was taken from (3:23) |
| medium extra | Who was Lamech's wife named Adah's son associated with? | Garbled wording. | "Which son of Adah was the father of those who live in tents and keep livestock?" → Jabal |
| medium extra | What did Cain's descendants develop? → city-building, livestock, music, metalworking | Cain built the city himself (4:17). Only the other three came from his descendants. | "Which three skills began with the sons of Lamech in Cain's line?" |
| medium extra | What did God create to rule the night? → "the lesser light, along with the stars" | 1:16 gives the rule of the night to the lesser light; the stars are mentioned separately. | Answer: The lesser light |
| medium extra | What did Noah do after the dove did not return the third time? → waited until the earth was dry | Imprecise. His next recorded act is removing the covering (8:13). | Merged into the 8:13 question above |
| medium | Who were the three sons of Noah named **in the covenant passage**? | The names come just after the covenant passage (9:8–17), in 9:18. | Merged into "How many sons did Noah have?" |

## Translation notes taken into account

- **Genesis 1:2**: some translations (e.g. NRSV) read "a wind from God" rather than "the Spirit of God", so "wind" is not used as a wrong answer.
- **Genesis 7:2**: ESV and NIV say "seven pairs" of clean animals; KJV says "by sevens". The question cites 7:2 and no option says "seven animals".
- **Noah's wife**: Genesis does not name her. Later Jewish tradition calls her Naamah, so Naamah is not offered as a wrong answer to that question.
- **Genesis 6:3**: "his days shall be 120 years" is read by some as a lifespan limit and by others as time left until the Flood. The question quotes the verse without choosing an interpretation.
- Genesis 4–5 has **two Enochs and two Lamechs** (one each in Cain's line and in Seth's). Questions say which one is meant.

## Not added again (already in the game)

Rain for 40 days, Mount Ararat, the raven sent first, the rainbow sign, gopher wood, the ark's 300-cubit length, Noah's age (600) at the Flood, and eight people aboard.

## Changes from the independent check

- `gen-e064` (Noah's wife): wrong answer "Naamah" replaced with "Rebekah" (see the translation notes above).
- `gen-m046`: prompt now says "Lamech, Cain's descendant", because there are two Lamechs.
- `gen-h035`: wrong answer "1st day of the 1st month of his 601st year" replaced, because 8:13 says the ground was dry on that date.

## 468 Genesis 1–11 questions (v0.7)

Added in v0.7: 117 easy, 234 medium and 117 hard (ids `g11-e001`–`g11-e117`, `g11-m001`–`g11-m234`, `g11-h001`–`g11-h117`). The full list is in `docs/genesis-1-11-questions.csv`.

**How they were made and checked.** Six writers each covered a part of Genesis 1–11 (1–2, 3–4, 5–6, 7–9, 10, 11) with the existing 259 questions in front of them. Six separate reviewers, who had not seen the writers' working, then checked every line against the ESV, NIV, KJV and NRSV for wrong answers, answers that depend on the translation, ambiguous wording and repeats. A script then checked the whole set for exact and near-identical prompts against the bank and each other.

**Result.** No answer was found to be factually wrong. Reviewers changed 39 questions: 29 duplicate, 6 translation, 4 ambiguous. All Genesis 5 and 11 ages and years were confirmed against the standard Hebrew (Masoretic) numbers, which ESV, NIV, KJV and NRSV all follow.

| Id | Problem | Before | After |
|---|---|---|---|
| `g11-e005` | Duplicate | In Genesis 1, what did God often see about what He had made? → That it was good | Which of these does Genesis 1 NOT describe God making? → A rainbow |
| `g11-e016` | Ambiguous | Which did God make first: the birds or the land animals? → The birds | In Genesis 1, which did God make first: the birds or the land animals? → The birds |
| `g11-e017` | Duplicate | Who brought the woman to the man? → The Lord God | How many animals does Genesis 2 say the man named? → It gives no number (it just says all of them) |
| `g11-m002` | Translation | How does God begin when He decides to make people in Genesis 1:26? → “Let us make man…” | How does God begin when He decides to make people in Genesis 1:26? → “Let us make man (mankind)…” |
| `g11-h011` | Translation | In what order does Genesis 2 list the four rivers? → Pishon, Gihon, Tigris, Euphrates | In what order does Genesis 2 list the four rivers? → Pishon (Pison), Gihon, Tigris (Hiddekel), Euphrates |
| `g11-m051` | Ambiguous | Which brother does Genesis 4 say brought his offering first? → Cain | Whose offering does Genesis 4 mention first? → Cain's |
| `g11-m065` | Duplicate | Who was the grandfather of Enosh [Enos]? → Adam | According to the serpent, who knew that the woman's eyes would be opened if she ate? → God |
| `g11-m066` | Duplicate | Which name in Cain's line is also the name of Noah's father? → Lamech | Which of these happens first in Genesis 4? → Cain builds a city |
| `g11-m067` | Duplicate | Which name in Cain's line is also the name of Methuselah's father? → Enoch | How many women are named in Genesis 4? → Four (Eve, Adah, Zillah and Naamah) |
| `g11-m079` | Translation | Who is the first person named in Genesis 4? → Adam | What did Lamech of Cain's line tell his wives Adah and Zillah to do? → Hear his voice (listen to his words) |
| `g11-e042` | Duplicate | What were the names of Noah's three sons? → Shem, Ham and Japheth | According to Genesis 6:17, what would happen to everything on the earth in the flood? → It would die (perish) |
| `g11-e045` | Duplicate | God told Noah that each pair of animals should be what? → A male and a female | Which of these men is in Seth's family line in Genesis 5? → Methuselah |
| `g11-e046` | Duplicate | Why were the animals to be brought into the ark? → To keep them alive | After Seth was born, did Adam have any more children? → Yes, other sons and daughters |
| `g11-m081` | Ambiguous | How old was Noah when Genesis 5 says he fathered his three sons? → 500 | Genesis 5:32 says Noah fathered Shem, Ham and Japheth after he reached what age? → 500 |
| `g11-m089` | Duplicate | Which group of creatures is NOT named in God's ark instructions in Genesis 6:20? → Fish | How many years did Adam live after Seth was born? → 800 |
| `g11-m102` | Duplicate | Genesis 6:20 says the birds and animals would come according to what? → Their kinds | According to Genesis 5, which man was Adam's great-grandson? → Kenan (Cainan) |
| `g11-m105` | Duplicate | The Lamech who fathered Noah came from the line of which son of Adam? → Seth | Whose own spoken words are quoted in Genesis 5? → Lamech (Noah's father) |
| `g11-m114` | Duplicate | Which two names appear in both Cain's line (Gen 4) and Seth's line (Gen 5)? → Enoch and Lamech | According to Genesis 6:2, which of the daughters of man did the sons of God take as wives? → Any they chose |
| `g11-h054` | Translation | What does Genesis 5:2 say God named male and female when He created them? → Man or Mankind (KJV: Adam) | What does Genesis 5:2 say God named male and female when He created them? → Man / Mankind / Humankind (KJV: Adam) |
| `g11-e064` | Duplicate | The animals that went into the ark were… → Male and female | When Noah made his burnt offerings, what did the Lord smell? → A pleasing aroma (KJV: "a sweet savour") |
| `g11-e072` | Duplicate | Who was the father of Shem, Ham and Japheth? → Noah | In Genesis 9:13, whose bow does God say He has set in the clouds? → His own: He calls it "my bow" (NIV "my rainbow") |
| `g11-e077` | Duplicate | God's rainbow sign was given for how long? → For all future generations | When does God say His bow will be seen? → When He brings clouds over the earth |
| `g11-m118` | Duplicate | Why were the animals and birds taken into the ark? → To keep their kinds alive on the earth | According to Genesis 8:19, how did the animals and birds come out of the ark? → In their groups: "by families" (ESV/NRSV), "after their kinds" (KJV) |
| `g11-m122` | Duplicate | Genesis 7:14 lists creatures that entered the ark. Which is NOT listed? → Fish | In the KJV, what word is used for the rainbow "sign" of the covenant in Genesis 9:12–17? → Token |
| `g11-m139` | Ambiguous | In Noah's words, Canaan would be a servant (slave) to which brothers? → Shem and Japheth | In Genesis 9:26–27, Noah said Canaan would be a servant (NIV/NRSV "slave") to whom? → Shem and Japheth |
| `g11-m143` | Duplicate | What happened just before Noah built his altar? → Everyone came out of the ark | Which of these is NOT named in Noah's words in Genesis 9:25–27? → Ham |
| `g11-h068` | Translation | In Genesis 9:12–17, how often does God speak of "the sign of the covenant"? → Three times | In Genesis 9:12–17 (ESV or NIV), in how many verses is the word "sign" used of the covenant? → Three |
| `g11-e081` | Duplicate | Did Sarai have any children in Genesis 11? → No, she was barren | Which of these men is named in Genesis 10 as a son of Shem? → Aram |
| `g11-e086` | Duplicate | Which son of Noah is named first in Genesis 10:1? → Shem | Which people group, famous for the giant Goliath, is named in Genesis 10? → The Philistines |
| `g11-m167` | Duplicate | Who was the father of Peleg? → Eber | Who was the father of Joktan? → Eber |
| `g11-m168` | Duplicate | Who was the father of Eber? → Shelah (Salah) | Which of these was a son of Aram? → Hul |
| `g11-m169` | Duplicate | Who was the father of Shelah (Salah)? → Arpachshad (Arphaxad) | Which of these was a son of Javan? → Kittim (the Kittites) |
| `g11-m177` | Translation | Which peoples spread out from Japheth's descendants, each with its own language? → The coastland (maritime) peoples | Which peoples spread out from Japheth's descendants, each with its own language? → The coastland (maritime) peoples, the 'isles of the Gentiles' |
| `g11-e112` | Duplicate | What does Genesis 11 say about Sarai? → She had no child | According to Genesis 11:31, who took Abram, Sarai and Lot out of Ur? → Terah |
| `g11-m209` | Duplicate | What made the people stop building the city? → The Lord dispersed them | In Genesis 11:10–26, which man was the oldest when his named son was born? → Shem (100) |
| `g11-m213` | Duplicate | Who was Arpachshad's son? → Shelah (Salah) | In 11:6, the Lord said the tower was only the beginning of what? → What the people would do |
| `g11-m214` | Duplicate | Who was Shelah's son? → Eber | Which of these men is NOT in Shem's family line in Genesis 11:10–26? → Joktan |
| `g11-m215` | Duplicate | Who was Eber's son? → Peleg | Genesis 11 ends with the death of whom? → Terah |
| `g11-h115` | Duplicate | How does the Lord speak of going down in 11:7? → "Let us go down" | How many years did Shelah live after Eber was born? → 403 |

### Translation notes for the new set

- **Names differ between translations** (Arpachshad/Arphaxad, Kenan/Cainan, Enosh/Enos, Pishon/Pison, Tigris/Hiddekel, Shelah/Salah, Mahalalel/Mahalaleel). Where it matters the answer gives both spellings.
- **Genesis 4:1** names Adam in ESV/NIV/KJV but NRSV says "the man", so no question depends on who is named first.
- **Genesis 9:12–17**: KJV says "token" where modern versions say "sign"; the counting question names ESV/NIV.
- **Genesis 9:25–27**: Canaan's brothers are Cush, Egypt and Put; Shem and Japheth are his uncles, so the question asks "to whom" Canaan would be a servant.
- **Genesis 11:26**: Terah "lived 70 years and fathered Abram, Nahor and Haran" — questions ask his age at that point, not which son was born first.

