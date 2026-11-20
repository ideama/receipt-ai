// State Management
let fData = {
    incomes: [],
    expenses: [],
    subscriptions: []
};

// Colors for charts
const chartColors = {
    blue: '#3b82f6',
    green: '#10b981',
    red: '#ef4444',
    purple: '#8b5cf6',
    yellow: '#f59e0b',
    pink: '#ec4899',
    indigo: '#6366f1',
    teal: '#14b8a6',
};

// Chart instances
let barChartInst = null;
let pieChartInst = null;
let lineChartInst = null;

// Categories
const incomeCategories = ['Salary', 'Freelance', 'Investments', 'Side Hustle', 'Other'];
const expenseCategories = ['Housing', 'Food', 'Transport', 'Utilities', 'Entertainment', 'Shopping', 'Healthcare', 'Subscriptions', 'Other'];
const subCategories = ['Streaming', 'Software', 'Gym', 'Gaming', 'Other'];

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
    loadData();
    renderAll();
    
    // Set default dates
    document.getElementById('entryDate').valueAsDate = new Date();
    document.getElementById('entryLastUsed').valueAsDate = new Date();
});

function loadData() {
    const saved = localStorage.getItem('finTrackData');
    if (saved) {
        fData = JSON.parse(saved);
        // Ensure arrays exist
        fData.incomes = fData.incomes || [];
        fData.expenses = fData.expenses || [];
        fData.subscriptions = fData.subscriptions || [];
    }
}

function saveData() {
    localStorage.setItem('finTrackData', JSON.stringify(fData));
}

function renderAll() {
    updateSummary();
    renderTransactions();
    renderSubscriptions();
    renderCharts();
}

// ------------------- UI Rendering -------------------

function updateSummary() {
    const totalIncome = fData.incomes.reduce((sum, item) => sum + item.amount, 0);
    const totalExpenses = fData.expenses.reduce((sum, item) => sum + item.amount, 0);
    const netBalance = totalIncome - totalExpenses;

    document.getElementById('total-income').innerText = `$${totalIncome.toFixed(2)}`;
    document.getElementById('total-expenses').innerText = `$${totalExpenses.toFixed(2)}`;
    document.getElementById('net-balance').innerText = `$${netBalance.toFixed(2)}`;
}

function renderTransactions() {
    const list = document.getElementById('transactions-list');
    
    // Combine incomes and expenses, sort by date descending
    let allTrans = [
        ...fData.incomes.map(i => ({...i, type: 'income'})),
        ...fData.expenses.map(e => ({...e, type: 'expense'}))
    ];
    
    allTrans.sort((a, b) => new Date(b.date) - new Date(a.date));
    
    list.innerHTML = '';
    
    if (allTrans.length === 0) {
        list.innerHTML = `<p style="color:var(--text-muted);text-align:center;">No transactions yet.</p>`;
        return;
    }
    
    allTrans.slice(0, 10).forEach(ts => {
        const isIncome = ts.type === 'income';
        const sign = isIncome ? '+' : '-';
        const amtClass = isIncome ? 'amount-up' : 'amount-down';
        
        list.innerHTML += `
            <div class="list-item">
                <div class="item-info">
                    <span class="item-title">${ts.title}</span>
                    <span class="item-meta">${ts.date} • ${ts.category}</span>
                </div>
                <div style="display:flex; align-items:center; gap: 15px;">
                    <span class="item-amount ${amtClass}">${sign}$${ts.amount.toFixed(2)}</span>
                    <button class="action-icon delete" onclick="deleteEntry('${ts.type}', '${ts.id}')">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            </div>
        `;
    });
}

function renderSubscriptions() {
    const list = document.getElementById('subscriptions-list');
    list.innerHTML = '';
    
    if (fData.subscriptions.length === 0) {
        list.innerHTML = `<p style="color:var(--text-muted);text-align:center;">No subscriptions added.</p>`;
        return;
    }
    
    const now = new Date();
    
    fData.subscriptions.forEach(sub => {
        const lastUsedDate = new Date(sub.lastUsed);
        const daysInactive = Math.floor((now - lastUsedDate) / (1000 * 60 * 60 * 24));
        const isInactive = daysInactive >= 30;
        
        list.innerHTML += `
            <div class="list-item ${isInactive ? 'flagged' : ''}">
                <div class="item-info">
                    <span class="item-title">${sub.title} ${isInactive ? '<i class="fa-solid fa-triangle-exclamation" style="color:var(--accent-red); margin-left:5px;" title="Inactive 30+ days"></i>' : ''}</span>
                    <span class="item-meta">${sub.frequency} • Last used: ${sub.lastUsed} (${daysInactive} days ago)</span>
                </div>
                <div style="display:flex; align-items:center; gap: 15px;">
                    <span class="item-amount">$${sub.amount.toFixed(2)}</span>
                    <button class="action-icon delete" onclick="deleteEntry('subscription', '${sub.id}')">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            </div>
        `;
    });
}

// ------------------- Charts -------------------

function renderCharts() {
    Chart.defaults.color = '#94a3b8';
    Chart.defaults.font.family = "'Outfit', sans-serif";
    
    renderPieChart();
    renderBarChart();
    renderLineChart();
}

function renderPieChart() {
    const ctx = document.getElementById('pieChart').getContext('2d');
    
    // Group expenses by category
    const catMap = {};
    fData.expenses.forEach(e => {
        catMap[e.category] = (catMap[e.category] || 0) + e.amount;
    });
    
    const labels = Object.keys(catMap);
    const data = Object.values(catMap);
    const bgColors = Object.values(chartColors).slice(0, labels.length);
    
    if (pieChartInst) pieChartInst.destroy();
    
    pieChartInst = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels.length ? labels : ['No Expenses'],
            datasets: [{
                data: data.length ? data : [1],
                backgroundColor: data.length ? bgColors : ['#1e293b'],
                borderWidth: 0,
                hoverOffset: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'right' }
            },
            cutout: '70%'
        }
    });
}

function renderBarChart() {
    const ctx = document.getElementById('barChart').getContext('2d');
    
    // Group by month YYYY-MM
    const monthlyData = {};
    
    fData.incomes.forEach(i => {
        const month = i.date.substring(0, 7);
        if (!monthlyData[month]) monthlyData[month] = { income: 0, expense: 0 };
        monthlyData[month].income += i.amount;
    });
    
    fData.expenses.forEach(e => {
        const month = e.date.substring(0, 7);
        if (!monthlyData[month]) monthlyData[month] = { income: 0, expense: 0 };
        monthlyData[month].expense += e.amount;
    });
    
    // Sort months
    const labels = Object.keys(monthlyData).sort();
    const incomeData = labels.map(m => monthlyData[m].income);
    const expenseData = labels.map(m => monthlyData[m].expense);
    
    // Format labels nicely
    const niceLabels = labels.map(m => {
        const d = new Date(m + '-01');
        return d.toLocaleDateString('default', { month: 'short', year: 'numeric' });
    });
    
    if (barChartInst) barChartInst.destroy();
    
    barChartInst = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: niceLabels.length ? niceLabels : [new Date().toLocaleDateString('default', { month: 'short' })],
            datasets: [
                {
                    label: 'Income',
                    data: incomeData.length ? incomeData : [0],
                    backgroundColor: 'rgba(16, 185, 129, 0.8)',
                    borderRadius: 4
                },
                {
                    label: 'Expenses',
                    data: expenseData.length ? expenseData : [0],
                    backgroundColor: 'rgba(239, 68, 68, 0.8)',
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.05)' } },
                x: { grid: { display: false } }
            }
        }
    });
}

function renderLineChart() {
    const ctx = document.getElementById('lineChart').getContext('2d');
    
    // Aggregate spending timeline (last 30 days)
    const dailyMap = {};
    fData.expenses.forEach(e => {
        dailyMap[e.date] = (dailyMap[e.date] || 0) + e.amount;
    });
    
    // Sort dates
    const datesAll = Object.keys(dailyMap).sort();
    let displayDates = datesAll;
    
    // If empty, put today
    if (displayDates.length === 0) {
        const today = new Date().toISOString().split('T')[0];
        dailyMap[today] = 0;
        displayDates = [today];
    }
    
    const amounts = displayDates.map(d => dailyMap[d]);
    
    if (lineChartInst) lineChartInst.destroy();
    
    // Gradient fill
    const gradient = ctx.createLinearGradient(0, 0, 0, 300);
    gradient.addColorStop(0, 'rgba(139, 92, 246, 0.5)'); // purple
    gradient.addColorStop(1, 'rgba(139, 92, 246, 0.0)');
    
    lineChartInst = new Chart(ctx, {
        type: 'line',
        data: {
            labels: displayDates,
            datasets: [{
                label: 'Daily Spending',
                data: amounts,
                borderColor: '#8b5cf6',
                backgroundColor: gradient,
                fill: true,
                tension: 0.4,
                borderWidth: 3,
                pointBackgroundColor: '#8b5cf6',
                pointBorderColor: '#fff',
                pointRadius: 4,
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.05)' } },
                x: { grid: { display: false } }
            },
            plugins: {
                legend: { display: false }
            }
        }
    });
}

// ------------------- Modals & Forms -------------------

function openModal(id) {
    document.getElementById(id).classList.add('active');
    // Default to income
    switchTab('income');
}

function closeModal(id) {
    document.getElementById(id).classList.remove('active');
    document.getElementById('entryForm').reset();
    document.getElementById('entryDate').valueAsDate = new Date();
    document.getElementById('entryLastUsed').valueAsDate = new Date();
}

function switchTab(type) {
    document.querySelectorAll('.tab').forEach(tab => tab.classList.remove('active'));
    document.querySelector(`.tab[onclick="switchTab('${type}')"]`).classList.add('active');
    document.getElementById('entryType').value = type;
    
    const catGroup = document.getElementById('categoryGroup');
    const freqGroup = document.getElementById('frequencyGroup');
    const lastUsedGroup = document.getElementById('lastUsedGroup');
    const select = document.getElementById('entryCategory');
    
    if (type === 'income') {
        catGroup.style.display = 'block';
        freqGroup.style.display = 'none';
        lastUsedGroup.style.display = 'none';
        
        select.innerHTML = incomeCategories.map(c => `<option value="${c}">${c}</option>`).join('');
    } else if (type === 'expense') {
        catGroup.style.display = 'block';
        freqGroup.style.display = 'none';
        lastUsedGroup.style.display = 'none';
        
        select.innerHTML = expenseCategories.map(c => `<option value="${c}">${c}</option>`).join('');
    } else if (type === 'subscription') {
        catGroup.style.display = 'block';
        freqGroup.style.display = 'block';
        lastUsedGroup.style.display = 'block';
        
        select.innerHTML = subCategories.map(c => `<option value="${c}">${c}</option>`).join('');
    }
}

function handleFormSubmit(e) {
    e.preventDefault();
    
    const type = document.getElementById('entryType').value;
    const title = document.getElementById('entryTitle').value;
    const amount = parseFloat(document.getElementById('entryAmount').value);
    const category = document.getElementById('entryCategory').value;
    const date = document.getElementById('entryDate').value;
    
    // Generate unique ID
    const id = Date.now().toString(36) + Math.random().toString(36).substr(2);
    
    if (type === 'income') {
        fData.incomes.push({ id, title, amount, category, date });
    } else if (type === 'expense') {
        fData.expenses.push({ id, title, amount, category, date });
    } else if (type === 'subscription') {
        const frequency = document.getElementById('entryFrequency').value;
        const lastUsed = document.getElementById('entryLastUsed').value;
        fData.subscriptions.push({ id, title, amount, category, date, frequency, lastUsed });
    }
    
    saveData();
    renderAll();
    closeModal('addTransactionModal');
}

function deleteEntry(type, id) {
    if(!confirm('Are you sure you want to delete this entry?')) return;
    
    if (type === 'income') {
        fData.incomes = fData.incomes.filter(i => i.id !== id);
    } else if (type === 'expense') {
        fData.expenses = fData.expenses.filter(e => e.id !== id);
    } else if (type === 'subscription') {
        fData.subscriptions = fData.subscriptions.filter(s => s.id !== id);
    }
    
    saveData();
    renderAll();
}
