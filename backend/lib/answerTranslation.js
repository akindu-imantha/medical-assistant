// A short reply can be mistaken for a yes/no answer. Only normalize a time
// when the entire reply is a recognized day and optional time of day.
const days = [
  { en: "Yesterday", si: "ඊයේ", singlish: "iye", variants: ["eeye", "iyee"] },
  { en: "Today", si: "අද", singlish: "ada" },
  { en: "Tomorrow", si: "හෙට", singlish: "heta" },
];
const periods = [
  { en: "morning", si: "උදේ", singlish: "ude", variants: ["udey", "udee", "උදෑසන"] },
  { en: "afternoon", si: "දවල්", singlish: "dawal", variants: ["daval"] },
  { en: "evening", si: "හවස", singlish: "hawasa", variants: ["havasa", "hawase"] },
  { en: "night", si: "රෑ", singlish: "rae", variants: ["ra", "re"] },
];

function matchesWord(word, entry) {
  return [entry.en.toLowerCase(), entry.si, entry.singlish.toLowerCase(), ...(entry.variants || [])].includes(word);
}

function translateTime(answer, language) {
  if (!["en", "si", "singlish"].includes(language)) return null;
  const words = answer.toLowerCase().trim().replace(/[.!]+$/, "").split(/\s+/);
  if (words.length > 2) return null;
  const day = days.find((item) => matchesWord(words[0], item));
  if (!day) return null;
  if (words.length === 1) return day[language];
  const period = periods.find((item) => matchesWord(words[1], item));
  if (!period) return null;
  if (language === "en" && day.en === "Today") return period.en === "night" ? "Tonight" : "This " + period.en;
  if (language === "en" && day.en === "Yesterday" && period.en === "night") return "Last night";
  return day[language] + " " + period[language];
}

const noFever = /(?:^|[.!?,;])\s*(?:(?:mata\s+)?una\s+(?:nehe|nahe|naha|n[ae]e|n[ae])|(?:මට\s+)?උණ(?:ක්)?\s+(?:නැහැ|නෑ|නැත|නොමැත)|no fever|i (?:do not|don['’]t) have (?:a )?fever)(?=$|[.!,;])/iu;
const tired = /\b(?:mahansi(?:yi|i|yai)?|tired|fatigued?)\b|මහන්සි|වෙහෙස/iu;
const glossary = {
  en: { tired: "tired", noFever: "No fever", days: "for # days" },
  si: { tired: "මහන්සියි", noFever: "උණ නැහැ", days: "දවස් #ක් තිස්සේ" },
  singlish: { tired: "mahansiyi", noFever: "una nehe", days: "dawas #k thisse" },
};

function meaningHints(answer, language) {
  const hints = [];
  const words = glossary[language] || glossary.en;
  const duration = answer.match(/\b(?:dawas|davas|dina)\s*(\d+)\s*k?\s+(?:idan|indala|thisse|tisse)\b/i);
  if (duration) hints.push("Duration in days (k is a suffix): " + words.days.replace("#", duration[1]));
  if (tired.test(answer)) hints.push("Use this word for tiredness, preserving any negation: " + words.tired);
  if (noFever.test(answer)) hints.push("Include this denial of fever exactly: " + words.noFever);
  return hints;
}

function checkLanguage(text, language) {
  if (!language || language === "auto" || !/\p{L}/u.test(text)) return;
  if (language === "si") {
    // Lab abbreviations, values and units may remain in Latin letters.
    if (!/\p{Script=Sinhala}/u.test(text) && !/^[A-Z\d\s/.,:%+-]+$/.test(text)) {
      throw new Error("Use Sinhala script for the requested Sinhala translation.");
    }
  } else if (/\p{L}/u.test(text.replace(/[\p{Script=Latin}µμ]/gu, ""))) {
    throw new Error("Use only Latin letters for the requested language.");
  }
}

function checkAnswer(source, translated, language) {
  checkLanguage(translated, language);
  const numbers = (value) => value.match(/\d+(?:[.,]\d+)*/g)?.sort().join("|") || "";
  if (numbers(source) !== numbers(translated)) {
    throw new Error("Preserve each number exactly, using the same digits.");
  }
  const fatigue = {
    en: /\b(tired\w*|fatigu\w*|exhaust\w*|weary)\b/i,
    si: /මහන්සි|වෙහෙස|තෙහෙට්ටු|විඩා/u,
    singlish: /\b(?:mahansi|mahansiy|wehes|vehes|thæhettu|thehettu|tired|fatigu)/i,
  };
  if (tired.test(source) && fatigue[language] && !fatigue[language].test(translated)) {
    throw new Error("Preserve tiredness using the word " + glossary[language].tired);
  }
  if (noFever.test(source)) {
    const denial = {
      en: /\b(?:no|without|den(?:y|ies|ied)|not|[a-z]+n['’]t)\s+(?:(?:have|had|any|a|having)\s+)*fever\b|\bfever\s+(?:is\s+)?absent\b/i,
      si: /උණ(?:ක්)?\s+(?:නැහැ|නැත|නැති|නෑ|නොමැත|නොතිබ|නොවීය)/u,
      singlish: /\b(?:una|fever)(?:k)?\s+(?:nehe|nahe|naha|n[ae]e?|nathi)\b/i,
    };
    if (denial[language] && !denial[language].test(translated)) {
      throw new Error("Preserve the explicit denial of fever: " + glossary[language].noFever);
    }
  }
}

module.exports = { translateTime, meaningHints, checkLanguage, checkAnswer };
