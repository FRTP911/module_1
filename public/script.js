const fileA = document.getElementById('fileA');
const fileB = document.getElementById('fileB');
let currentReport = "";

// Зміна стилю при виборі файлу
function updateSlot(input, slotId, infoId) {
    const name = input.files[0]?.name || "Файл не обрано";
    document.getElementById(infoId).textContent = name;
    if(input.files[0]) {
        const slot = document.getElementById(slotId);
        slot.style.borderColor = "#10b981";
        slot.querySelector('.icon').style.color = "#10b981";
    }
}

fileA.onchange = () => updateSlot(fileA, 'slotA', 'infoA');
fileB.onchange = () => updateSlot(fileB, 'slotB', 'infoB');

async function startProcess() {
    const status = document.getElementById('status');
    const resDiv = document.getElementById('result');
    const scoreVal = document.getElementById('scoreVal');
    const meter = document.getElementById('meterFill');

    if (!fileA.files[0] || !fileB.files[0]) {
        status.innerHTML = "<span class='error'>⚠️ Виберіть обидва файли!</span>";
        return;
    }

    status.innerHTML = "<span class='success'>🔄 Аналізуємо документи...</span>";
    resDiv.classList.add('hidden');

    const fd = new FormData();
    fd.append('original', fileA.files[0]);
    fd.append('source', fileB.files[0]);

    try {
        const resp = await fetch('/api/compare', { method: 'POST', body: fd });
        const data = await resp.json();

        if (resp.ok) {
            status.innerHTML = `✅ Готово за ${data.duration} ms`;
            resDiv.classList.remove('hidden');
            currentReport = data.report;
            
            // Анімація відсотків
            let start = 0;
            const end = parseFloat(data.score);
            const interval = setInterval(() => {
                start += (end / 100);
                if(start >= end) {
                    scoreVal.textContent = end.toFixed(2);
                    clearInterval(interval);
                } else {
                    scoreVal.textContent = start.toFixed(2);
                }
            }, 15);

            meter.style.width = data.score + "%";
            meter.style.background = end > 50 ? "#ef4444" : "#4f46e5";
            
            document.getElementById('downloadBtn').onclick = () => {
                const blob = new Blob([currentReport], { type: 'text/plain' });
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `report_${new Date().getTime()}.txt`;
                a.click();
            };
        } else {
            throw new Error(data.error);
        }
    } catch (err) {
        status.innerHTML = `<span class='error'>❌ Помилка: ${err.message}</span>`;
    }
}