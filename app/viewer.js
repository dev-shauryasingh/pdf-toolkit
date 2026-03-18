pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

let pdfDoc = null;
let currentPage = 1;
let isRendering = false;
let renderedPages = new Set();

const container = document.getElementById("pdf-render-container");
const viewer = document.getElementById("viewer-content");

const SCALE = 1.5;
const INITIAL_PAGES = 3;

// ==============================
// LOAD PDF
// ==============================
async function loadPDF(url) {
    const loadingTask = pdfjsLib.getDocument(url);
    pdfDoc = await loadingTask.promise;

    container.innerHTML = ""; // 🔥 reset viewer
    renderedPages.clear();
    currentPage = 1;

    await renderInitialPages();

    viewer.removeEventListener("scroll", handleScroll); // duplicate fix
    viewer.addEventListener("scroll", handleScroll);

    updatePageIndicator(); // initial update
}

// ==============================
// RENDER PAGE
// ==============================
async function renderPage(pageNum) {
    if (renderedPages.has(pageNum) || isRendering) return;

    isRendering = true;

    const page = await pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: SCALE });

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    canvas.width = viewport.width;
    canvas.height = viewport.height;

    container.appendChild(canvas);

    await page.render({
        canvasContext: ctx,
        viewport: viewport
    }).promise;

    renderedPages.add(pageNum);
    isRendering = false;
}

// ==============================
// INITIAL LOAD
// ==============================
async function renderInitialPages() {
    for (let i = 1; i <= INITIAL_PAGES && i <= pdfDoc.numPages; i++) {
        await renderPage(i);
    }
    currentPage = Math.min(INITIAL_PAGES, pdfDoc.numPages);
}

// ==============================
// SCROLL LOAD (LAZY)
// ==============================
function handleScroll() {
    const scrollBottom = viewer.scrollTop + viewer.clientHeight;
    const threshold = viewer.scrollHeight - 300;

    if (scrollBottom >= threshold) {
        loadMorePages();
    }
}

// ==============================
// LOAD MORE
// ==============================
async function loadMorePages() {
    if (!pdfDoc || isRendering) return;

    const nextPage = currentPage + 1;

    if (nextPage <= pdfDoc.numPages) {
        await renderPage(nextPage);
        currentPage = nextPage;

        updatePageIndicator();
    }
}

// ==============================
// PAGE INDICATOR
// ==============================
function updatePageIndicator() {
    const indicator = document.getElementById("viewer-page-indicator");
    if (indicator) {
        indicator.textContent = `${currentPage} of ${pdfDoc.numPages}`;
    }
}

// ==============================
// START
// ==============================
loadPDF("ebook.pdf");




// ==============================
// GO TO PAGE
// ==============================

const pageInput = document.getElementById("page-input");
const goBtn = document.getElementById("go-page");

if (goBtn && pageInput) {
    goBtn.addEventListener("click", async () => {
        const pageNum = parseInt(pageInput.value);

        if (!pdfDoc) return;

        if (pageNum >= 1 && pageNum <= pdfDoc.numPages) {
            container.innerHTML = "";
            renderedPages.clear();

            currentPage = pageNum - 1;

            await renderPage(pageNum);
            currentPage = pageNum;

            updatePageIndicator();
            viewer.scrollTop = 0;
        } else {
            alert("Invalid page number");
        }
    });
}