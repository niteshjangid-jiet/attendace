// --- Configuration ---
const SCHEDULE_HOUR = 9;
const SCHEDULE_MINUTE = 0;
// Load AI Models locally to bypass CDN/CORS issues
const MODELS_URL = './models';

let db = JSON.parse(localStorage.getItem('smart_attendance_db')) || { students: {} };
let currentUser = null;
let videoStream = null;
let chartInstance = null;
let faceDetectionInterval = null;
let html5QrCode = null;
let modelsLoaded = false;
let isMarking = false; // Flag to prevent multiple immediate triggers

// --- DOM Elements ---
const views = {
    login: document.getElementById('login-container'),
    dashboard: document.getElementById('dashboard-container')
};
const loginForm = document.getElementById('login-form');
const logoutBtn = document.getElementById('logout-btn');
const liveClock = document.getElementById('live-clock');

const videoEl = document.getElementById('webcam');
const canvasEl = document.getElementById('overlay');
const qrReaderEl = document.getElementById('qr-reader');
const qrCodeDisplay = document.getElementById('qrcode-display');
const scanStatus = document.getElementById('scan-status');

// Dashboard UI
const elName = document.getElementById('display-name');
const elRoll = document.getElementById('display-roll');
const elTotal = document.getElementById('stat-total');
const elOnTime = document.getElementById('stat-ontime');
const elLate = document.getElementById('stat-late');
const elPunctuality = document.getElementById('stat-punctuality');
const historyTableBody = document.querySelector('#history-table tbody');

// Interaction Buttons
const btnFace = document.getElementById('btn-face');
const btnQR = document.getElementById('btn-qr');

// --- Initialization & AI Loading ---
async function init() {
    updateClock();
    setInterval(updateClock, 1000);
    
    // Disable buttons until models load
    btnFace.disabled = true;
    btnQR.disabled = true;
    scanStatus.textContent = "Downloading AI Models (~5MB)...";

    try {
        await Promise.all([
            faceapi.nets.tinyFaceDetector.loadFromUri(MODELS_URL),
            faceapi.nets.faceLandmark68Net.loadFromUri(MODELS_URL),
            faceapi.nets.faceRecognitionNet.loadFromUri(MODELS_URL)
        ]);
        modelsLoaded = true;
        scanStatus.textContent = "AI Models Loaded. System Ready.";
        btnFace.disabled = false;
        btnQR.disabled = false;
    } catch (err) {
        console.error("Model loading error:", err);
        const errMsg = err.message ? err.message : String(err);
        scanStatus.textContent = "Failed to load AI Models: " + errMsg;
        showAlert("Failed to load Face AI models: " + errMsg, "error");
    }

    checkSession();
}

// --- Authentication System ---
loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const roll = document.getElementById('roll-input').value.trim();
    const name = document.getElementById('name-input').value.trim();
    
    if(!roll || !name) return;
    login(roll, name);
});

function login(roll, name) {
    if (!db.students[roll]) {
        db.students[roll] = { name: name, records: [] };
        saveDatabase();
    }
    
    currentUser = { roll, name: db.students[roll].name };
    sessionStorage.setItem('current_user', JSON.stringify(currentUser));
    
    navigateToView('dashboard');
    setupDashboard();
    generateUserQR();
    startWebcam();
    showAlert(`Welcome back, ${currentUser.name}!`, 'success');
}

logoutBtn.addEventListener('click', () => {
    sessionStorage.removeItem('current_user');
    currentUser = null;
    stopWebcam();
    navigateToView('login');
    showAlert('You have been logged out securely.', 'info');
});

function checkSession() {
    const sessionUser = sessionStorage.getItem('current_user');
    if (sessionUser) {
        currentUser = JSON.parse(sessionUser);
        navigateToView('dashboard');
        setupDashboard();
        generateUserQR();
        startWebcam();
    } else {
        navigateToView('login');
    }
}

function navigateToView(viewName) {
    Object.values(views).forEach(v => v.classList.remove('active'));
    views[viewName].classList.add('active');
}

// --- Dashboard Logic ---
function setupDashboard() {
    elName.textContent = currentUser.name;
    elRoll.textContent = `Roll Number: ${currentUser.roll}`;
    updateStatistics();
}

function generateUserQR() {
    qrCodeDisplay.innerHTML = "";
    if (currentUser) {
        const qrData = `${currentUser.roll}_${currentUser.name}`;
        new QRCode(qrCodeDisplay, {
            text: qrData,
            width: 150,
            height: 150,
            colorDark : "#1e293b",
            colorLight : "#ffffff",
            correctLevel : QRCode.CorrectLevel.H
        });
    }
}

function updateStatistics() {
    const records = db.students[currentUser.roll].records;
    
    const total = records.length;
    const onTime = records.filter(r => r.status === 'On Time').length;
    const late = total - onTime;
    const punctuality = total > 0 ? Math.round((onTime / total) * 100) : 0;

    animateValue(elTotal, parseInt(elTotal.textContent) || 0, total, 800);
    animateValue(elOnTime, parseInt(elOnTime.textContent) || 0, onTime, 800);
    animateValue(elLate, parseInt(elLate.textContent) || 0, late, 800);
    elPunctuality.textContent = `${punctuality}%`;

    renderHistoryTable(records);
    renderPunctualityChart(onTime, late);
}

function renderHistoryTable(records) {
    historyTableBody.innerHTML = '';
    const reversed = [...records].reverse();
    
    if (reversed.length === 0) {
        historyTableBody.innerHTML = '<tr><td colspan="3" style="text-align:center; color:#64748b;">No attendance records found yet.</td></tr>';
        return;
    }

    reversed.forEach(record => {
        const tr = document.createElement('tr');
        const statusClass = record.status === 'On Time' ? 'status-ontime' : 'status-late';
        tr.innerHTML = `
            <td><strong>${record.date}</strong></td>
            <td>${record.time} <small style="color:#64748b;">via ${record.method}</small></td>
            <td><span class="status-badge ${statusClass}">${record.status}</span></td>
        `;
        historyTableBody.appendChild(tr);
    });
}

function renderPunctualityChart(onTime, late) {
    const ctx = document.getElementById('punctualityChart').getContext('2d');
    
    if (chartInstance) chartInstance.destroy();

    const hasData = onTime > 0 || late > 0;
    const chartData = hasData ? [onTime, late] : [1];
    const chartColors = hasData ? ['#10b981', '#ef4444'] : ['#cbd5e1'];
    const chartLabels = hasData ? ['On Time', 'Late'] : ['No Data'];

    chartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: chartLabels,
            datasets: [{
                data: chartData,
                backgroundColor: chartColors,
                borderWidth: 0,
                hoverOffset: 4
            }]
        },
        options: {
            cutout: '75%',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom', labels: { padding: 20, font: { family: 'Inter', size: 12 } } },
                tooltip: { enabled: hasData }
            },
            animation: { animateScale: true, animateRotate: true }
        }
    });
}

// --- Webcam & Hardware Management ---
async function startWebcam() {
    videoEl.style.display = 'block';
    qrReaderEl.style.display = 'none';
    
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
            videoStream = stream;
            videoEl.srcObject = stream;
            
            // Match canvas size to video stream once loaded
            videoEl.onloadedmetadata = () => {
                const displaySize = { width: videoEl.videoWidth, height: videoEl.videoHeight };
                faceapi.matchDimensions(canvasEl, displaySize);
            };
            
            if(modelsLoaded) scanStatus.textContent = "Camera Active. Select a scan method.";
        } catch (error) {
            console.warn("Camera access denied or unavailable.", error);
            scanStatus.textContent = "Camera Offline. Please allow permissions.";
            showAlert("Camera access denied! Works only on localhost or HTTPS.", "error");
        }
    } else {
        showAlert("getUserMedia API not supported in this browser.", "error");
    }
}

async function stopWebcam() {
    if (videoStream) {
        videoStream.getTracks().forEach(track => track.stop());
        videoEl.srcObject = null;
    }
    if (faceDetectionInterval) {
        clearInterval(faceDetectionInterval);
        const ctx = canvasEl.getContext('2d');
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    }
    if (html5QrCode) {
        try { await html5QrCode.stop(); } catch (err) { }
    }
}

// --- Real Face Recognition (AI) ---
btnFace.addEventListener('click', async () => {
    if (!modelsLoaded) return showAlert("AI Models are still loading.", "warning");
    isMarking = false;
    
    // Switch UI & Stop QR
    if (html5QrCode) {
        try { await html5QrCode.stop(); } catch(e) {}
    }
    qrReaderEl.style.display = 'none';
    videoEl.style.display = 'block';
    
    // Ensure camera is on
    if (!videoEl.srcObject) await startWebcam();
    
    scanStatus.textContent = "Analyzing face... Please look at the camera.";
    
    // Ensure dimensions match
    const displaySize = { width: videoEl.videoWidth, height: videoEl.videoHeight };
    faceapi.matchDimensions(canvasEl, displaySize);
    
    if (faceDetectionInterval) clearInterval(faceDetectionInterval);
    
    faceDetectionInterval = setInterval(async () => {
        if (isMarking || !videoEl.srcObject) return;
        
        try {
            // Detect faces
            const detections = await faceapi.detectAllFaces(videoEl, new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks();
            
            const ctx = canvasEl.getContext('2d');
            ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
            
            if (detections.length > 0) {
                // Draw detection boxes on canvas
                const resizedDetections = faceapi.resizeResults(detections, displaySize);
                faceapi.draw.drawDetections(canvasEl, resizedDetections);
                
                if (detections.length === 1) {
                    const score = detections[0].detection.score;
                    if (score > 0.85) { // High confidence required
                        isMarking = true;
                        clearInterval(faceDetectionInterval);
                        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
                        processAttendance("Face Detection");
                    }
                } else {
                    scanStatus.textContent = "Multiple faces detected! Show only one face.";
                }
            } else {
                scanStatus.textContent = "Searching for face...";
            }
        } catch (e) {
            console.error("Face detection error:", e);
        }
    }, 200); // Poll every 200ms
});

// --- Real QR Code Scanning ---
btnQR.addEventListener('click', async () => {
    isMarking = false;
    if (faceDetectionInterval) clearInterval(faceDetectionInterval);
    
    // Clear face drawing canvas
    const ctx = canvasEl.getContext('2d');
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    
    // Stop normal webcam to free device for Html5Qrcode library
    if (videoStream) {
        videoStream.getTracks().forEach(track => track.stop());
        videoEl.srcObject = null;
    }
    
    videoEl.style.display = 'none';
    qrReaderEl.style.display = 'block';
    scanStatus.textContent = "Initializing QR Scanner...";
    
    if (!html5QrCode) {
        html5QrCode = new Html5Qrcode("qr-reader");
    }
    
    try {
        await html5QrCode.start(
            { facingMode: "user" },
            { fps: 10, qrbox: { width: 250, height: 250 } },
            (decodedText, decodedResult) => {
                if (isMarking) return;
                
                // Validate format (Roll_Name)
                const parts = decodedText.split('_');
                if (parts.length === 2 && parts[0] === currentUser.roll) {
                    isMarking = true;
                    html5QrCode.stop().then(() => {
                        qrReaderEl.style.display = 'none';
                        videoEl.style.display = 'block';
                        startWebcam(); // Restart standard webcam
                        processAttendance("QR Code");
                    }).catch(err => console.log(err));
                } else {
                    scanStatus.textContent = "Invalid ID! QR Code does not match your Roll Number.";
                }
            },
            (errorMessage) => { 
                // Ignore general scanning errors 
            }
        );
        scanStatus.textContent = "Show your QR Code to the camera.";
    } catch (err) {
        console.error("QR Code Error:", err);
        scanStatus.textContent = "Failed to access camera for QR.";
        showAlert("Camera error. Please ensure permissions are granted.", "error");
    }
});

// --- Core Attendance Logic ---
function processAttendance(method) {
    const now = new Date();
    const currentDate = now.toLocaleDateString('en-CA'); // YYYY-MM-DD format
    const currentTimeStr = now.toLocaleTimeString('en-US', { hour12: true });

    const records = db.students[currentUser.roll].records;
    
    // Check if already marked today
    const alreadyMarked = records.find(r => r.date === currentDate);
    if (alreadyMarked) {
        scanStatus.textContent = "System Ready";
        showAlert("Attendance is already marked for today. See you tomorrow!", "warning");
        return;
    }

    const scheduleTime = new Date(now);
    scheduleTime.setHours(SCHEDULE_HOUR, SCHEDULE_MINUTE, 0, 0);

    let status = "On Time";
    if (now > scheduleTime) {
        status = "Late";
    }

    records.push({
        date: currentDate,
        time: currentTimeStr,
        status: status,
        method: method
    });
    
    saveDatabase();
    updateStatistics();
    
    scanStatus.textContent = `Success: Marked ${status}`;
    showAlert(`Attendance successfully marked as ${status} via ${method}.`, status === 'On Time' ? 'success' : 'error');

    evaluatePunctuality();
}

function evaluatePunctuality() {
    const records = db.students[currentUser.roll].records;
    const total = records.length;
    const onTime = records.filter(r => r.status === 'On Time').length;
    const late = total - onTime;

    setTimeout(() => {
        if (late >= 3) {
            showAlert(`Alert: You have been late ${late} times. Try arriving before 9:00 AM!`, 'warning');
        } else if (total >= 5 && onTime === total) {
            showAlert(`Amazing! You have a perfect 100% On-Time streak! Keep it up! 🎉`, 'info');
        }
    }, 4500);
}

// --- Utilities ---
function saveDatabase() {
    localStorage.setItem('smart_attendance_db', JSON.stringify(db));
}

function updateClock() {
    const now = new Date();
    liveClock.textContent = now.toLocaleTimeString('en-US', { 
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true 
    });
}

function showAlert(message, type) {
    const container = document.getElementById('alert-container');
    const alert = document.createElement('div');
    alert.className = `alert ${type}`;
    
    let icon = '';
    if(type === 'success') icon = '<i class="fa-solid fa-circle-check"></i>';
    if(type === 'error') icon = '<i class="fa-solid fa-circle-xmark"></i>';
    if(type === 'warning') icon = '<i class="fa-solid fa-triangle-exclamation"></i>';
    if(type === 'info') icon = '<i class="fa-solid fa-award"></i>';

    alert.innerHTML = `${icon} <span>${message}</span>`;
    container.appendChild(alert);

    setTimeout(() => {
        alert.style.animation = 'fadeOut 0.4s ease forwards';
        setTimeout(() => alert.remove(), 400);
    }, 4000);
}

function animateValue(obj, start, end, duration) {
    let startTimestamp = null;
    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        obj.innerHTML = Math.floor(progress * (end - start) + start);
        if (progress < 1) window.requestAnimationFrame(step);
    };
    window.requestAnimationFrame(step);
}

// Boot up system
init();
