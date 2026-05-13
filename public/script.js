const fileA = document.getElementById('fileA');
const fileB = document.getElementById('fileB');

let currentReport = "";

// Зміна стилю при виборі файлу
function updateSlot(input, slotId, infoId) {

    const name = input.files[0]?.name || "Файл не обрано";

    document.getElementById(infoId).textContent = name;

    if (input.files[0]) {

        const slot = document.getElementById(slotId);

        slot.style.borderColor = "#10b981";

        slot.querySelector('.icon').style.color = "#10b981";
    }
}

// Валідація файлу
function validateFile(file) {

    if (!file) {
        return {
            valid: false,
            message: "Файл порожній. Завантажте файл"
        };
    }

    const allowed = ['pdf', 'docx'];

    const ext = file.name.split('.').pop().toLowerCase();

    if (!allowed.includes(ext)) {
        return {
            valid: false,
            message: "Дозволені лише PDF та DOCX"
        };
    }

    return { valid: true };
}

// Мінімальна перевірка тексту
function validateTextContent(text) {

    if (!text || text.trim().length === 0) {
        return {
            valid: false,
            message: "Файл порожній"
        };
    }

    if (text.trim().length < 5) {
        return {
            valid: false,
            message: "Замало тексту для аналізу"
        };
    }

    return { valid: true };
}

fileA.onchange = () => updateSlot(fileA, 'slotA', 'infoA');

fileB.onchange = () => updateSlot(fileB, 'slotB', 'infoB');

async function startProcess() {

    const status = document.getElementById('status');

    const resDiv = document.getElementById('result');

    const scoreVal = document.getElementById('scoreVal');

    const meter = document.getElementById('meterFill');

    // Перевірка файлів
    const vA = validateFile(fileA.files[0]);

    const vB = validateFile(fileB.files[0]);

    if (!vA.valid) {
        status.innerHTML = `<span class='error'>⚠️ ${vA.message}</span>`;
        return;
    }

    if (!vB.valid) {
        status.innerHTML = `<span class='error'>⚠️ ${vB.message}</span>`;
        return;
    }

    status.innerHTML =
        "<span class='success'>🔄 Аналізуємо документи...</span>";

    resDiv.classList.add('hidden');

    const fd = new FormData();

    fd.append('original', fileA.files[0]);

    fd.append('source', fileB.files[0]);

    try {

        const resp = await fetch(
            'http://localhost:3000/api/compare',
            {
                method: 'POST',
                body: fd
            }
        );

        const data = await resp.json();

        if (resp.ok) {

            status.innerHTML =
                `✅ Готово за ${data.duration} ms`;

            resDiv.classList.remove('hidden');

            currentReport = data.report;

            let start = 0;

            const end = parseFloat(data.score);

            const interval = setInterval(() => {

                start += (end / 100);

                if (start >= end) {

                    scoreVal.textContent = end.toFixed(2);

                    clearInterval(interval);

                } else {

                    scoreVal.textContent = start.toFixed(2);
                }

            }, 15);

            meter.style.width = data.score + "%";

            meter.style.background =
                end > 50 ? "#ef4444" : "#4f46e5";

            // PDF
            document.getElementById('downloadPdfBtn').onclick = () => {

                window.open(
                    `http://localhost:3000/api/report/pdf?data=${encodeURIComponent(currentReport)}`
                );
            };

            // DOCX
            document.getElementById('downloadDocxBtn').onclick = () => {

                window.open(
                    `http://localhost:3000/api/report/docx?data=${encodeURIComponent(currentReport)}`
                );
            };

        } else {

            throw new Error(data.error);
        }

    } catch (err) {

        status.innerHTML =
            `<span class='error'>❌ Помилка: ${err.message}</span>`;
    }
}