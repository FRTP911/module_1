const express = require("express");
const multer = require("multer");
const winston = require("winston");
const natural = require("natural");
const mammoth = require("mammoth");
const pdfParse = require("pdf-parse");
const PDFDocument = require("@foliojs-fork/pdfkit");

const { Document, Packer, Paragraph, TextRun } = require("docx");

const fs = require("fs");

const config = require("./config.json");

const app = express();

const upload = multer({
  storage: multer.memoryStorage(),
});

// Створення папки логів
if (!fs.existsSync("logs")) {
  fs.mkdirSync("logs");
}

// Logger
const logger = winston.createLogger({
  format: winston.format.combine(
    winston.format.timestamp({
      format: "YYYY-MM-DD HH:mm:ss",
    }),

    winston.format.printf(
      ({ timestamp, level, message }) =>
        `${timestamp} [${level.toUpperCase()}]: ${message}`,
    ),
  ),

  transports: [
    new winston.transports.File({
      filename: "logs/app.log",
    }),

    new winston.transports.Console(),
  ],
});

app.use(express.static("public"));

// Очищення тексту
function cleanText(text) {
  const stopWords = [
    "завдання",
    "робота",
    "лабораторна",
    "реалізувати",
    "вимоги",
    "файл",
    "текст",
    "програма",
    "результат",
    "опис",
    "варіант",
    "виконання",
    "даних",
    "обробка",
    "створити",
    "наявність",
    "можливість",
    "користувача",
  ];

  return text
    .toLowerCase()
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !stopWords.includes(w))
    .join(" ");
}

// Отримання тексту
async function getText(file) {
  const ext = file.originalname.split(".").pop().toLowerCase();

  // DOCX
  if (ext === "docx") {
    const res = await mammoth.extractRawText({
      buffer: file.buffer,
    });

    return res.value || "";
  }

  // PDF
  if (ext === "pdf") {
    const data = await pdfParse(file.buffer);

    return data.text || "";
  }

  throw new Error("Підтримуються лише PDF та DOCX файли");
}

// Валідація тексту
function validateText(text, filename) {
  if (!text || text.trim().length === 0) {
    throw new Error(`Файл "${filename}" порожній`);
  }

  if (text.replace(/\s+/g, "").length < 20) {
    throw new Error(`Файл "${filename}" містить замало тексту`);
  }
}

// Пошук схожих речень
function findMatches(textA, textB) {
  const sentencesA = textA
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > config.min_sentence_length);

  const sentencesB = textB
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > config.min_sentence_length);

  let matches = [];

  sentencesA.forEach((s1) => {
    if (
      sentencesB.some(
        (s2) =>
          s1 === s2 ||
          natural.JaroWinklerDistance(s1, s2) > config.similarity_sensitivity,
      )
    ) {
      matches.push(s1);
    }
  });

  return [...new Set(matches)];
}

// Косинусна подібність
function cosineSim(vecA, vecB) {
  let dot = 0;

  let mA = 0;

  let mB = 0;

  const terms = new Set([...Object.keys(vecA), ...Object.keys(vecB)]);

  terms.forEach((t) => {
    const a = vecA[t] || 0;

    const b = vecB[t] || 0;

    dot += a * b;

    mA += a ** 2;

    mB += b ** 2;
  });

  return mA && mB ? dot / (Math.sqrt(mA) * Math.sqrt(mB)) : 0;
}

// API аналізу
app.post(
  "/api/compare",

  upload.fields([
    { name: "original", maxCount: 1 },
    { name: "source", maxCount: 1 },
  ]),

  async (req, res) => {
    const startTime = process.hrtime();

    try {
      if (!req.files?.original || !req.files?.source) {
        return res.status(400).json({
          error: "Завантажте обидва файли",
        });
      }

      const fileA = req.files.original[0];

      const fileB = req.files.source[0];

      const nameA = Buffer.from(fileA.originalname, "latin1").toString("utf8");

      const nameB = Buffer.from(fileB.originalname, "latin1").toString("utf8");

      let rawTextA = await getText(fileA);

      let rawTextB = await getText(fileB);

      validateText(rawTextA, nameA);

      validateText(rawTextB, nameB);

      const cleanedA = cleanText(rawTextA);

      const cleanedB = cleanText(rawTextB);

      const tfidf = new natural.TfIdf();

      tfidf.addDocument(cleanedA);

      tfidf.addDocument(cleanedB);

      const getVec = (i) => {
        const v = {};

        tfidf.listTerms(i).forEach((item) => {
          v[item.term] = item.tfidf;
        });

        return v;
      };

      let score = cosineSim(getVec(0), getVec(1)) * 100;

      if (score < config.threshold * 100) {
        score = 0;
      }

      const finalScore = score.toFixed(2);

      const matches = findMatches(rawTextA, rawTextB);

      const diff = process.hrtime(startTime);

      const duration = (diff[0] * 1000 + diff[1] / 1e6).toFixed(2);

      let report = `ЗВІТ ПРО ПЕРЕВІРКУ\n`;

      report += `----------------------------------\n`;

      report += `Дата: ${new Date().toLocaleString("uk-UA")}\n`;

      report += `Файл A: ${nameA}\n`;

      report += `Файл B: ${nameB}\n`;

      report += `Результат: ${finalScore}%\n`;

      report += `Час: ${duration} ms\n`;

      report += `----------------------------------\n\n`;

      if (matches.length > 0) {
        report += `Збіги:\n`;

        matches.forEach((m, i) => {
          report += `${i + 1}. "${m}"\n\n`;
        });
      } else {
        report += `Збігів не знайдено.\n`;
      }

      logger.info(`Аналіз: ${finalScore}%`);

      res.json({
        score: finalScore,
        report,
        duration,
        success: true,
      });
    } catch (err) {
      logger.error(err.message);

      res.status(400).json({
        error: err.message || "Помилка при обробці документів",
      });
    }
  },
);

// PDF звіт
app.get("/api/report/pdf", async (req, res) => {
  try {
    const text = req.query.data || "";

    const doc = new PDFDocument({
      margin: 40,
    });

    res.setHeader("Content-Type", "application/pdf");

    res.setHeader("Content-Disposition", "attachment; filename=report.pdf");

    doc.pipe(res);

    doc.font("./fonts/NotoSans-Regular.ttf").fontSize(14).text(text, {
      align: "left",
    });

    doc.end();
  } catch (err) {
    console.error(err);

    res.status(500).json({
      error: "Помилка створення PDF",
    });
  }
});

// DOCX звіт
app.get("/api/report/docx", async (req, res) => {
  try {
    const text = req.query.data || "";

    const doc = new Document({
      sections: [
        {
          properties: {},

          children: [
            new Paragraph({
              children: [new TextRun(text)],
            }),
          ],
        },
      ],
    });

    const buffer = await Packer.toBuffer(doc);

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );

    res.setHeader("Content-Disposition", "attachment; filename=report.docx");

    res.send(buffer);
  } catch (err) {
    res.status(500).json({
      error: "Помилка створення DOCX",
    });
  }
});

// Запуск сервера
app.listen(3000, () => {
  logger.info("Сервер запущено: http://localhost:3000");
});
